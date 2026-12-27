import http from "node:http";
import fs from "node:fs";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { PRODUCT_VERSION } from "../version.mjs";
import { readJsonBody, sendJson, queryInteger } from "../server/http.mjs";
import { authenticate, expireJobs, transaction } from "./store.mjs";
import { anonymous, keysOnly, requireCondition, system } from "./policy.mjs";
import { jobService } from "./jobs.mjs";
import { managedRunner } from "./runner.mjs";
import { auditPage, verifyLedger, sha256 } from "./audit.mjs";

const assets = new Map([
  ["/", ["index.html", "text/html"]],
  ["/app.js", ["app.js", "text/javascript"]],
  ["/styles.css", ["styles.css", "text/css"]],
]);
function identity(req, sessions) {
  const auth = String(req.headers.authorization || "");
  const key = auth.startsWith("Bearer ") ? sha256(auth.slice(7)) : "";
  const session = sessions.get(key);
  requireCondition(
    session && session.expires > Date.now(),
    "SIGN_IN_REQUIRED",
    401,
  );
  return session;
}
function permit(actor, ...roles) {
  requireCondition(roles.includes(actor.role), "ROLE_DENIED", 403);
}
function page(db, url) {
  const stage = url.searchParams.get("stage") || "";
  const offset = queryInteger(url.searchParams.get("offset"), 0, 0, 10000000);
  const query = " FROM jobs WHERE (?='' OR stage=?)";
  const jobs = db
    .prepare(
      "SELECT id,project,author,stage,revision,updated,expires,proposed,started,error,json_extract(request,'$.input.title') AS title,json_extract(request,'$.input.mode') AS mode" +
        query +
        " ORDER BY proposed DESC,rowid DESC LIMIT 30 OFFSET ?",
    )
    .all(stage, stage, offset);
  const total = db.prepare("SELECT COUNT(*) AS n" + query).get(stage, stage).n;
  const counts = Object.fromEntries(
    db
      .prepare("SELECT stage,COUNT(*) AS n FROM jobs GROUP BY stage")
      .all()
      .map((row) => [row.stage, row.n]),
  );
  return {
    jobs,
    total,
    counts,
    offset,
    projects: db.prepare("SELECT * FROM projects ORDER BY title").all(),
  };
}

async function streamLedger(store, res, actor) {
  const { db, log, instance } = store;
  log(actor, "AUDIT_EXPORTED", "ledger", "requested");
  const receipt = verifyLedger(db, instance);
  res.writeHead(200, {
    "content-type": "application/x-ndjson",
    "content-disposition": 'attachment; filename="workbench-audit.ndjson"',
    "x-audit-head": receipt.hash,
    "x-audit-count": String(receipt.sequence),
  });
  let cursor = 0;
  while (cursor < receipt.sequence && !res.destroyed) {
    const rows = auditPage(
      db,
      cursor,
      Math.min(500, receipt.sequence - cursor),
    );
    requireCondition(rows.length, "AUDIT_INCOMPLETE", 503);
    cursor = rows.at(-1).sequence;
    if (!res.write(rows.map((row) => JSON.stringify(row) + "\n").join(""))) {
      await new Promise((resolve) => {
        const done = () => {
          res.off("close", done);
          res.off("drain", done);
          resolve();
        };
        res.once("drain", done);
        res.once("close", done);
      });
    }
  }
  res.end();
}

export function managedServer(store, runner = managedRunner()) {
  const { db, log, policy, instance, root } = store;
  const jobs = jobService(store, runner);
  jobs.recover();
  const sessions = new Map();
  let failures = 0,
    windowStart = Date.now(),
    checking = false,
    closing = false;
  const sweep = () => {
    for (const [key, session] of sessions)
      if (session.expires <= Date.now()) {
        sessions.delete(key);
        log(session.actor, "SESSION_EXPIRED", "service", "expired");
      }
    transaction(db, () => expireJobs(store));
  };
  const server = http.createServer(async (req, res) => {
    let actor = anonymous;
    res.setHeader("cache-control", "no-store");
    res.setHeader("x-content-type-options", "nosniff");
    res.setHeader("referrer-policy", "no-referrer");
    res.setHeader(
      "content-security-policy",
      "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' data:; frame-ancestors 'none'; form-action 'none'; base-uri 'none'",
    );
    try {
      const host = "127.0.0.1:" + req.socket.localPort;
      requireCondition(
        req.headers.host === host &&
          (!req.headers.origin || req.headers.origin === "http://" + host) &&
          !["cross-site", "same-site"].includes(req.headers["sec-fetch-site"]),
        "ORIGIN_DENIED",
        403,
      );
      requireCondition(!closing, "STOPPING", 503);
      requireCondition(req.url.length <= 2048, "URL_TOO_LONG", 414);
      const url = new URL(req.url, "http://" + host);
      const route = url.pathname;
      const get = req.method === "GET";
      const ok = (body, status = 200) =>
        sendJson(res, status, { ok: true, ...body });
      if (get && assets.has(route)) {
        const [name, type] = assets.get(route);
        const bytes = fs.readFileSync(
          new URL("./web/" + name, import.meta.url),
        );
        res.writeHead(200, { "content-type": type + "; charset=utf-8" });
        return res.end(bytes);
      }
      if (get && route === "/favicon.ico") {
        res.writeHead(204);
        return res.end();
      }
      if (get && route === "/healthz") return ok({ version: PRODUCT_VERSION });
      requireCondition(get || req.method === "POST", "METHOD_DENIED", 405);
      if (!get)
        requireCondition(
          req.headers["content-type"]?.split(";")[0] === "application/json",
          "JSON_REQUIRED",
          415,
        );
      if (!get && route === "/api/session") {
        if (Date.now() - windowStart > 60000) {
          windowStart = Date.now();
          failures = 0;
        }
        requireCondition(failures < 12, "LOGIN_THROTTLED", 429);
        const input = await readJsonBody(req, { maxBytes: 1024 });
        sweep();
        const principal = authenticate(store, input.id, input.key);
        if (!principal) {
          failures++;
          requireCondition(false, "INVALID_LOGIN", 401);
        }
        actor = principal;
        for (const old of sessions.values())
          log(old.actor, "SESSION_REPLACED", "service", "closed");
        sessions.clear();
        const token = randomBytes(32).toString("base64url");
        const key = sha256(token);
        const expires = Date.now() + policy.sessionMinutes * 60000;
        log(actor, "SESSION_OPENED", "service", "ok");
        sessions.set(key, { actor, key, expires });
        return ok({
          actor,
          token,
          expires,
          version: PRODUCT_VERSION,
          instance,
        });
      }
      const session = identity(req, sessions);
      actor = session.actor;
      if (!get && route === "/api/logout") {
        sessions.delete(session.key);
        log(actor, "SESSION_CLOSED", "service", "ok");
        return ok({});
      }
      if (get && route === "/api/policy") {
        const { workspaceId, ...safe } = policy;
        const today = db
          .prepare("SELECT count(*) AS n FROM jobs WHERE started>=?")
          .get(new Date().toISOString().slice(0, 10)).n;
        return ok({
          policy: safe,
          bound: Boolean(workspaceId),
          demo: runner.demo === true,
          today,
          actor,
          version: PRODUCT_VERSION,
          instance,
          expires: session.expires,
        });
      }
      if (get && route === "/api/audit") {
        permit(actor, "auditor", "reviewer");
        const before = queryInteger(
          url.searchParams.get("before"),
          Number.MAX_SAFE_INTEGER,
          1,
          Number.MAX_SAFE_INTEGER,
        );
        const filter = url.searchParams.get("filter") || "";
        requireCondition(filter.length <= 80, "FILTER_INVALID");
        const entries = db
          .prepare(
            "SELECT payload FROM audit WHERE sequence<? AND instr(lower(payload),lower(?))>0 ORDER BY sequence DESC LIMIT 51",
          )
          .all(before, filter);
        const head = db
          .prepare(
            "SELECT sequence,hash FROM audit ORDER BY sequence DESC LIMIT 1",
          )
          .get();
        return ok({
          events: entries.slice(0, 50).map((row) => JSON.parse(row.payload)),
          more: entries.length > 50,
          head,
        });
      }
      if (get && route === "/api/audit/export") {
        permit(actor, "auditor");
        return await streamLedger(store, res, actor);
      }
      if (!get && route === "/api/audit/verify") {
        permit(actor, "auditor", "reviewer");
        return ok({ receipt: verifyLedger(db, instance) });
      }
      permit(actor, "operator", "reviewer");
      sweep();
      if (get && route === "/api/jobs") return ok(page(db, url));
      const match = route.match(
        /^\/api\/jobs\/([a-f0-9-]{36})(?:\/(decision|start|cancel|patch))?$/,
      );
      if (get && match && match[2] === "patch") {
        permit(actor, "operator");
        const patch = jobs.exportPatch(actor, match[1]);
        res.writeHead(200, {
          "content-type": "application/octet-stream",
          "content-disposition": 'attachment; filename="workbench.patch"',
        });
        return res.end(patch);
      }
      if (get && match && !match[2]) {
        const job = db.prepare("SELECT * FROM jobs WHERE id=?").get(match[1]);
        requireCondition(job, "JOB_NOT_FOUND", 404);
        delete job.requestKey;
        const decisions = db
          .prepare("SELECT * FROM decisions WHERE job=? ORDER BY revision")
          .all(job.id);
        log(actor, "JOB_READ", job.id, "ok");
        const output = JSON.parse(job.output);
        if (output) {
          output.hasPatch = Boolean(output.patch);
          if (actor.role !== "reviewer") delete output.patch;
        }
        return ok({
          job: {
            ...job,
            request: JSON.parse(job.request),
            output,
            usage: JSON.parse(job.usage),
            decisions,
          },
        });
      }
      requireCondition(!get, "NOT_FOUND", 404);
      const input = await readJsonBody(req, { maxBytes: 100000 });
      requireCondition(
        !closing && identity(req, sessions) === session,
        "SIGN_IN_REQUIRED",
        401,
      );
      sweep();
      if (match && match[2] === "decision") {
        permit(actor, "reviewer");
        return ok(jobs.decide(actor, match[1], input));
      }
      permit(actor, "operator");
      if (route === "/api/check") {
        keysOnly(input, []);
        requireCondition(!checking, "PROBE_PENDING", 409);
        checking = true;
        try {
          const result = await runner.check(root);
          log(actor, "CLI_CHECKED", "service", "ok");
          return ok(result);
        } finally {
          checking = false;
        }
      }
      if (route === "/api/projects")
        return ok(jobs.register(actor, input), 201);
      if (route === "/api/jobs")
        return ok(
          jobs.propose(actor, input, req.headers["idempotency-key"]),
          201,
        );
      if (match && match[2] === "start")
        return ok(jobs.start(actor, match[1], input), 202);
      if (match && match[2] === "cancel")
        return ok(jobs.cancel(actor, match[1], input));
      return sendJson(res, 404, { ok: false, code: "NOT_FOUND" });
    } catch (error) {
      if (res.headersSent) {
        res.destroy();
        return;
      }
      const code =
        error.publicCode ||
        (error instanceof SyntaxError ||
        error.message === "REQUEST_BODY_OBJECT_REQUIRED"
          ? "JSON_INVALID"
          : error.message === "REQUEST_BODY_TOO_LARGE"
            ? "BODY_TOO_LARGE"
            : "SERVICE_ERROR");
      const status =
        error.status ||
        (code === "JSON_INVALID" ? 400 : code === "BODY_TOO_LARGE" ? 413 : 503);
      try {
        if (!["LOGIN_THROTTLED", "SIGN_IN_REQUIRED"].includes(code))
          log(actor, "REQUEST_DENIED", "service", code);
      } catch {
        return sendJson(res, 503, { ok: false, code: "AUDIT_UNAVAILABLE" });
      }
      return sendJson(res, status, { ok: false, code });
    }
  });
  server.requestTimeout = 15000;
  server.headersTimeout = 10000;
  server.maxConnections = 80;
  return {
    async listen(port = 0) {
      server.listen(port, "127.0.0.1");
      await once(server, "listening");
      log(system, "SERVICE_STARTED", "service", "ok");
      return "http://127.0.0.1:" + server.address().port;
    },
    async close() {
      closing = true;
      sessions.clear();
      const closed = new Promise((resolve) => server.close(resolve));
      server.closeIdleConnections();
      await jobs.close();
      await closed;
      log(system, "SERVICE_STOPPED", "service", "ok");
    },
  };
}
