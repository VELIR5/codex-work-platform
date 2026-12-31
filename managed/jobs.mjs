import { randomUUID } from "node:crypto";
import { redactSecrets } from "../codex-adapter.mjs";
import {
  system,
  keysOnly,
  requireCondition,
  text,
  validateJob,
  projectDirectory,
} from "./policy.mjs";
import { transaction, expireJobs } from "./store.mjs";
import { sha256 } from "./audit.mjs";
import { fingerprint, verifyEvidence } from "./evidence.mjs";
import { snapshot } from "./snapshot.mjs";
import { isolatedCopy } from "./workspace.mjs";
const now = () => new Date().toISOString();
const expires = (minutes) =>
  new Date(Date.now() + minutes * 60000).toISOString();

export function jobService(store, runner) {
  const { db, root, policy, log } = store;
  let active = null;
  const get = (id) => {
    const job = db.prepare("SELECT * FROM jobs WHERE id=?").get(id);
    requireCondition(job, "JOB_NOT_FOUND", 404);
    return job;
  };
  const folder = (project) => {
    const record = db
      .prepare("SELECT folder FROM projects WHERE id=?")
      .get(project);
    requireCondition(record, "PROJECT_NOT_FOUND", 404);
    return record.folder;
  };
  function register(actor, input) {
    keysOnly(input, ["title", "folder"]);
    const id = randomUUID();
    const title = text(input.title, 120, "TITLE_REQUIRED");
    const relative = text(input.folder, 500, "PROJECT_FOLDER_REQUIRED");
    const cwd = projectDirectory(root, relative);
    requireCondition(
      !db.prepare("SELECT id FROM projects WHERE folder=?").get(relative),
      "PROJECT_EXISTS",
      409,
    );
    const tree = snapshot(cwd);
    return transaction(db, () => {
      db.prepare("INSERT INTO projects VALUES(?,?,?,?)").run(
        id,
        title,
        relative,
        now(),
      );
      log(actor, "PROJECT_REGISTERED", id, "created", {
        title,
        relative,
        tree: tree.hash,
      });
      return { id, files: tree.files.size };
    });
  }

  function propose(actor, input, key) {
    requireCondition(
      typeof key === "string" && /^[a-zA-Z0-9-]{8,80}$/.test(key),
      "IDEMPOTENCY_KEY_REQUIRED",
    );
    const request = validateJob(input, policy);
    requireCondition(
      redactSecrets(request.prompt) === request.prompt &&
        redactSecrets(request.title) === request.title,
      "SECRET_DETECTED",
    );
    const encoded = JSON.stringify(request);
    const previous = db
      .prepare("SELECT * FROM jobs WHERE author=? AND requestKey=?")
      .get(actor.id, key);
    if (previous) {
      requireCondition(
        JSON.parse(previous.request).input &&
          JSON.stringify(JSON.parse(previous.request).input) === encoded,
        "REQUEST_CONFLICT",
        409,
      );
      return { id: previous.id, stage: previous.stage, replayed: true };
    }
    const relative = folder(request.project);
    const tree = snapshot(projectDirectory(root, relative));
    const evidence = fingerprint(request, relative, policy.hash, tree.hash);
    const id = randomUUID();
    const when = now();
    return transaction(db, () => {
      db.prepare(
        "INSERT INTO jobs(id,project,author,request,fingerprint,policy,stage,revision,proposed,updated,expires,requestKey) VALUES(?,?,?,?,?,?,'pending',1,?,?,?,?)",
      ).run(
        id,
        request.project,
        actor.id,
        JSON.stringify({
          input: request,
          tree: tree.hash,
          files: tree.files.size,
        }),
        evidence,
        policy.hash,
        when,
        when,
        expires(policy.approvalMinutes),
        key,
      );
      log(actor, "JOB_REQUESTED", id, "pending", {
        fingerprint: evidence,
        project: request.project,
      });
      return { id, stage: "pending" };
    });
  }
  function decide(actor, id, input) {
    keysOnly(input, ["revision", "decision", "reason"]);
    requireCondition(
      ["approve", "reject"].includes(input.decision),
      "DECISION_INVALID",
    );
    const reason = text(input.reason, 1000, "REASON_REQUIRED");
    requireCondition(redactSecrets(reason) === reason, "SECRET_DETECTED");
    const job = get(id);
    requireCondition(job.author !== actor.id, "SELF_REVIEW_DENIED", 403);
    requireCondition(
      job.revision === input.revision &&
        ["pending", "review"].includes(job.stage),
      "DECISION_STALE",
      409,
    );
    const approved = input.decision === "approve";
    verifyEvidence(db, store.instance, policy, id);
    if (job.stage === "review" && approved) {
      requireCondition(
        job.resultHash === sha256(job.output),
        "RESULT_INVALID",
        409,
      );
      requireCondition(
        !JSON.parse(job.output).truncated,
        "RESULT_TRUNCATED",
        409,
      );
    }
    const stage =
      job.stage === "pending"
        ? approved
          ? "approved"
          : "rejected"
        : approved
          ? "accepted"
          : "returned";
    const when = now();
    return transaction(db, () => {
      db.prepare("INSERT INTO decisions VALUES(?,?,?,?,?,?,?)").run(
        id,
        job.revision,
        actor.id,
        job.stage,
        input.decision,
        reason,
        when,
      );
      db.prepare(
        "UPDATE jobs SET stage=?,updated=?,revision=revision+1,expires=? WHERE id=?",
      ).run(
        stage,
        when,
        stage === "approved" ? expires(policy.approvalMinutes) : null,
        id,
      );
      log(
        actor,
        job.stage === "pending" ? "REQUEST_REVIEWED" : "RESULT_REVIEWED",
        id,
        stage,
        {
          fingerprint: job.fingerprint,
          result: job.resultHash,
          reason,
          revision: job.revision,
        },
      );
      return { id, stage };
    });
  }
  function cancel(actor, id, input) {
    keysOnly(input, ["revision"]);
    const job = get(id);
    requireCondition(job.author === actor.id, "OWNER_REQUIRED", 403);
    requireCondition(
      job.revision === input.revision &&
        ["pending", "approved", "running"].includes(job.stage),
      "CANCEL_STALE",
      409,
    );
    if (job.stage === "running") {
      requireCondition(active?.id === id, "RUN_NOT_ACTIVE", 409);
      log(actor, "STOP_REQUESTED", id, "stopping");
      active.controller.abort();
      return { id, stage: "stopping" };
    }
    return transaction(db, () => {
      db.prepare(
        "UPDATE jobs SET stage='cancelled',revision=revision+1,expires=NULL,updated=? WHERE id=?",
      ).run(now(), id);
      log(actor, "JOB_WITHDRAWN", id, "cancelled");
      return { id, stage: "cancelled" };
    });
  }
  function validateTree(job, request) {
    const relative = folder(job.project);
    const cwd = projectDirectory(root, relative);
    const tree = snapshot(cwd);
    requireCondition(
      job.policy === policy.hash &&
        job.fingerprint ===
          fingerprint(request, relative, policy.hash, tree.hash),
      "APPROVED_INPUT_CHANGED",
      409,
    );
    return { cwd, tree };
  }
  function start(actor, id, input) {
    keysOnly(input, ["revision"]);
    const job = get(id);
    requireCondition(job.author === actor.id, "OWNER_REQUIRED", 403);
    requireCondition(
      job.stage === "approved" && input.revision === job.revision,
      "START_STALE",
      409,
    );
    requireCondition(!active, "EXECUTION_BUSY", 409);
    verifyEvidence(db, store.instance, policy, id);
    requireCondition(policy.workspaceId, "WORKSPACE_BINDING_REQUIRED", 403);
    const request = validateJob(JSON.parse(job.request).input, policy);
    const approval = db
      .prepare(
        "SELECT reviewer FROM decisions JOIN principals ON principals.id=decisions.reviewer WHERE job=? AND step='pending' AND decision='approve' AND principals.role='reviewer' AND principals.digest IS NOT NULL",
      )
      .get(id);
    requireCondition(
      approval && approval.reviewer !== actor.id,
      "SEPARATE_APPROVAL_REQUIRED",
      403,
    );
    const { cwd, tree } = validateTree(job, request);
    const when = now();
    const count = startsToday(db, when);
    requireCondition(count < policy.dailyRuns, "DAILY_LIMIT", 429);
    requireCondition(job.expires > when, "APPROVAL_EXPIRED", 409);
    transaction(db, () => {
      db.prepare(
        "UPDATE jobs SET stage='running',updated=?,started=?,revision=revision+1,expires=NULL WHERE id=?",
      ).run(when, when, id);
      log(actor, "EXECUTION_STARTED", id, "running", {
        fingerprint: job.fingerprint,
      });
    });
    const controller = new AbortController();
    const done = execute(job, request, cwd, tree, controller.signal)
      .catch(() => {
        // Stop serving on an unrecordable outcome. Startup recovery will mark the job interrupted.
        process.exitCode = 1;
        process.emit("SIGTERM");
      })
      .finally(() => {
        active = null;
      });
    active = { id, controller, done };
    return { id, stage: "running" };
  }
  async function execute(job, request, cwd, before, signal) {
    let error = null,
      result = null,
      diff = null,
      patch = null,
      copy;
    try {
      copy = isolatedCopy(cwd, before);
      result = await runner.run(request, copy.working, policy, signal, () => {
        requireCondition(job.expires > now(), "APPROVAL_EXPIRED", 409);
        validateTree(job, request);
        requireCondition(
          snapshot(copy.working).hash === before.hash,
          "APPROVED_INPUT_CHANGED",
          409,
        );
      });
      validateTree(job, request);
      ({ diff, patch } = copy.finish());
      if (request.mode === "read-only" && diff.total)
        error = "WORKSPACE_CHANGED";
    } catch (cause) {
      error = cause.publicCode || "EXECUTION_FAILED";
    } finally {
      try {
        copy?.dispose();
      } catch {
        error = "COPY_CLEANUP_FAILED";
      }
    }
    if (signal.aborted) error = "CANCELLED";
    const output = JSON.stringify({
      answer: result?.answer ?? "",
      truncated: result?.truncated === true,
      changes: diff,
      patch: error ? null : patch,
    });
    const resultHash = sha256(output);
    const stage = signal.aborted ? "cancelled" : error ? "failed" : "review";
    transaction(db, () => {
      db.prepare(
        "UPDATE jobs SET stage=?,updated=?,output=?,error=?,usage=?,resultHash=?,revision=revision+1 WHERE id=?",
      ).run(
        stage,
        now(),
        output,
        error,
        JSON.stringify(result?.usage ?? null),
        resultHash,
        job.id,
      );
      log(system, "EXECUTION_FINISHED", job.id, stage, {
        resultHash,
        error,
        usage: result?.usage ?? null,
      });
    });
  }
  function recover() {
    return transaction(db, () => {
      expireJobs(store);
      for (const { id } of db
        .prepare("SELECT id FROM jobs WHERE stage='running'")
        .all()) {
        db.prepare(
          "UPDATE jobs SET stage='interrupted',revision=revision+1,error='CHECK_WORKSPACE',updated=? WHERE id=?",
        ).run(now(), id);
        log(system, "EXECUTION_INTERRUPTED", id, "interrupted");
      }
    });
  }
  function exportPatch(actor, id) {
    const job = get(id);
    requireCondition(
      actor.id === job.author && job.stage === "accepted",
      "ACCEPTANCE_REQUIRED",
      403,
    );
    requireCondition(job.output, "PATCH_NOT_FOUND", 404);
    verifyEvidence(db, store.instance, policy, id);
    requireCondition(
      job.resultHash === sha256(job.output),
      "RESULT_INVALID",
      409,
    );
    const { patch } = JSON.parse(job.output);
    requireCondition(patch, "PATCH_NOT_FOUND", 404);
    log(actor, "PATCH_EXPORTED", id, "accepted", { hash: sha256(patch) });
    return patch;
  }
  return {
    register,
    propose,
    decide,
    cancel,
    start,
    recover,
    exportPatch,
    async close() {
      if (active) {
        active.controller.abort();
        await active.done;
      }
    },
  };
}

export function startsToday(db, when = now()) {
  return db
    .prepare(
      "SELECT COUNT(*) AS n FROM audit WHERE json_extract(payload,'$.action')='EXECUTION_STARTED' AND json_extract(payload,'$.time')>=? AND json_extract(payload,'$.time')<=?",
    )
    .get(when.slice(0, 10), when.slice(0, 10) + "T23:59:59.999Z").n;
}
