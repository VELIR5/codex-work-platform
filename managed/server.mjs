import http from "node:http";
import fs from "node:fs";
import { randomBytes, createHash } from "node:crypto";
import { once } from "node:events";
import { PRODUCT_VERSION } from "../version.mjs";
import { readJsonBody, sendJson, queryInteger } from "../server/http.mjs";
import { authenticate, expireJobs, transaction } from "./store.mjs";
import { anonymous, keysOnly, requireCondition, system } from "./policy.mjs";
import { jobService, startsToday } from "./jobs.mjs";
import { managedRunner } from "./runner.mjs";
import { auditPage, sha256 } from "./audit.mjs";
import { verifyDatabase } from "./evidence.mjs";
import { auditNames } from "./web/audit-labels.mjs";
import { checkDates, pilotReport } from "./report.mjs";

const assets = new Map([
  ["/", ["index.html", "text/html"]],
  ["/app.js", ["app.js", "text/javascript"]],
  ["/audit-labels.mjs", ["audit-labels.mjs", "text/javascript"]],
  ["/styles.css", ["styles.css", "text/css"]],
]);
const idleMs = 5 * 60_000;
function identity(req, sessions, now) {
  const auth = String(req.headers.authorization || "");
  const key = auth.startsWith("Bearer ") ? sha256(auth.slice(7)) : "";
  const session = sessions.get(key);
  requireCondition(
    session && session.expires > now && session.idleUntil > now,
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
  const project = url.searchParams.get("project") || "";
  const search = (url.searchParams.get("q") || "").trim();
  requireCondition(
    project.length <= 36 && search.length <= 120 && stage.length <= 32,
    "FILTER_INVALID",
  );
  const requested = queryInteger(
    url.searchParams.get("offset"),
    0,
    0,
    10000000,
  );
  const criteria = [];
  const args = [];
  if (project) {
    criteria.push("project=?");
    args.push(project);
  }
  if (search) {
    criteria.push(
      "(instr(lower(json_extract(request,'$.input.title')),lower(?)) > 0 OR instr(lower(author),lower(?)) > 0 OR instr(id,lower(?)) > 0)",
    );
    args.push(search, search, search);
  }
  const base =
    " FROM jobs" + (criteria.length ? " WHERE " + criteria.join(" AND ") : "");
  const counts = Object.fromEntries(
    db
      .prepare("SELECT stage,COUNT(*) AS n" + base + " GROUP BY stage")
      .all(...args)
      .map((row) => [row.stage, row.n]),
  );
  const total = stage
    ? Object.hasOwn(counts, stage)
      ? counts[stage]
      : 0
    : Object.values(counts).reduce((sum, n) => sum + n, 0);
  const offset = Math.min(
    requested,
    Math.max(0, Math.floor((total - 1) / 30) * 30),
  );
  if (stage) {
    criteria.push("stage=?");
    args.push(stage);
  }
  const query =
    " FROM jobs" + (criteria.length ? " WHERE " + criteria.join(" AND ") : "");
  const jobs = db
    .prepare(
      "SELECT id,project,author,stage,revision,updated,expires,proposed,started,error,json_extract(request,'$.input.title') AS title,json_extract(request,'$.input.mode') AS mode" +
        query +
        " ORDER BY proposed DESC,rowid DESC LIMIT 30 OFFSET ?",
    )
    .all(...args, offset);
  return {
    jobs,
    total,
    counts,
    offset,
    projects: db.prepare("SELECT * FROM projects ORDER BY title").all(),
  };
}

function auditEntries(db, url) {
  const param = (name) => (url.searchParams.get(name) || "").trim();
  const before = queryInteger(
    param("before"),
    Number.MAX_SAFE_INTEGER,
    1,
    Number.MAX_SAFE_INTEGER,
  );
  const filter = param("filter"),
    action = param("action"),
    from = param("from"),
    to = param("to");
  checkDates(from, to);
  requireCondition(
    filter.length <= 80 && action.length <= 64,
    "FILTER_INVALID",
  );
  const criteria = ["sequence<?"],
    args = [before];
  if (action) {
    criteria.push("json_extract(payload,'$.action')=?");
    args.push(action);
  }
  if (from) {
    criteria.push("json_extract(payload,'$.time')>=?");
    args.push(from);
  }
  if (to) {
    criteria.push("json_extract(payload,'$.time')<=?");
    args.push(to + "T23:59:59.999Z");
  }
  if (filter) {
    const names = Object.keys(auditNames).filter(
      (key) =>
        auditNames[key].includes(filter) ||
        key.replaceAll("_", " ").toLowerCase().includes(filter.toLowerCase()),
    );
    const matches = ["instr(lower(payload),lower(?))>0"];
    args.push(filter);
    if (names.length) {
      matches.push(
        "json_extract(payload,'$.action') IN (" +
          names.map(() => "?").join(",") +
          ")",
      );
      args.push(...names);
    }
    criteria.push("(" + matches.join(" OR ") + ")");
  }
  const entries = db
    .prepare(
      "SELECT payload FROM audit WHERE " +
        criteria.join(" AND ") +
        " ORDER BY sequence DESC LIMIT 51",
    )
    .all(...args);
  const head = db
    .prepare("SELECT sequence,hash FROM audit ORDER BY sequence DESC LIMIT 1")
    .get();
  return {
    events: entries.slice(0, 50).map((record) => JSON.parse(record.payload)),
    more: entries.length > 50,
    head,
  };
}

async function streamLedger(store, res, actor, authorized) {
  const { db, log } = store;
  log(actor, "AUDIT_EXPORTED", "ledger", "requested");
  const hash = createHash("sha256");
  const { receipt } = verifyDatabase(db, (row) =>
    hash.update(JSON.stringify(row) + "\n"),
  );
  res.writeHead(200, {
    "content-type": "application/x-ndjson",
    "content-disposition": 'attachment; filename="workbench-audit.ndjson"',
    "x-audit-head": receipt.hash,
    "x-audit-count": String(receipt.sequence),
    "x-audit-sha256": hash.digest("hex"),
  });
  let cursor = 0;
  while (cursor < receipt.sequence && !res.destroyed) {
    if (!authorized()) return res.destroy();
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

export function managedServer(
  store,
  runner = managedRunner(),
  clock = Date.now,
) {
  const { db, log, policy, instance, root } = store;
  const jobs = jobService(store, runner);
  jobs.recover();
  const sessions = new Map();
  let failures = 0,
    windowStart = clock(),
    checking = false,
    closing = false;
  const sweepSession = () => {
    for (const [key, session] of sessions)
      if (Math.min(session.expires, session.idleUntil) <= clock()) {
        sessions.delete(key);
        log(session.actor, "SESSION_EXPIRED", "service", "expired");
      }
  };
  const currentSession = (req) => {
    sweepSession();
    return identity(req, sessions, clock());
  };
  const sweepJobs = () => transaction(db, () => expireJobs(store));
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
        const input = await readJsonBody(req, { maxBytes: 1024 });
        requireCondition(!closing, "STOPPING", 503);
        if (clock() - windowStart >= 60000) {
          windowStart = clock();
          failures = 0;
        }
        requireCondition(failures < 12, "LOGIN_THROTTLED", 429);
        sweepSession();
        keysOnly(input, ["id", "key"]);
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
        const expires = clock() + policy.sessionMinutes * 60000;
        log(actor, "SESSION_OPENED", "service", "ok");
        sessions.set(key, { actor, key, expires, idleUntil: clock() + idleMs });
        return ok({
          actor,
          token,
          idleMs,
          expires,
          version: PRODUCT_VERSION,
          instance,
        });
      }
      const session = currentSession(req);
      actor = session.actor;
      if (!get && route === "/api/session/activity") {
        keysOnly(await readJsonBody(req, { maxBytes: 128 }), []);
        requireCondition(
          currentSession(req) === session,
          "SIGN_IN_REQUIRED",
          401,
        );
        session.idleUntil = clock() + idleMs;
        return ok({ idleUntil: Math.min(session.expires, session.idleUntil) });
      }
      if (!get && route === "/api/logout") {
        sessions.delete(session.key);
        log(actor, "SESSION_CLOSED", "service", "ok");
        return ok({});
      }
      if (get && route === "/api/policy") {
        const { workspaceId, ...safe } = policy;
        const today = startsToday(db);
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
        sweepJobs();
        return ok(auditEntries(db, url));
      }
      if (get && route === "/api/audit/export") {
        permit(actor, "auditor");
        sweepJobs();
        return await streamLedger(
          store,
          res,
          actor,
          () =>
            sessions.get(session.key) === session &&
            clock() < Math.min(session.expires, session.idleUntil),
        );
      }
      if (get && route === "/api/audit/report") {
        permit(actor, "auditor");
        sweepJobs();
        const report = pilotReport(
          url.searchParams.get("from") || "",
          url.searchParams.get("to") || "",
        );
        const { receipt } = verifyDatabase(db, report.visit);
        requireCondition(
          currentSession(req) === session,
          "SIGN_IN_REQUIRED",
          401,
        );
        return ok({ report: report.summary(receipt) });
      }
      if (!get && route === "/api/audit/verify") {
        permit(actor, "auditor", "reviewer");
        return ok({ receipt: verifyDatabase(db).receipt });
      }
      permit(actor, "operator", "reviewer");
      if (get) sweepJobs();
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
        !closing && currentSession(req) === session,
        "SIGN_IN_REQUIRED",
        401,
      );
      sweepJobs();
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
          requireCondition(
            !closing && currentSession(req) === session,
            "SIGN_IN_REQUIRED",
            401,
          );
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
        (["AUDIT_CHAIN_INVALID", "AUDIT_INSTANCE_MISMATCH"].includes(
          error.message,
        )
          ? "AUDIT_CHAIN_INVALID"
          : error instanceof SyntaxError ||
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
      try {
        log(system, "SERVICE_STARTED", "service", "ok");
      } catch (error) {
        server.close();
        throw error;
      }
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
