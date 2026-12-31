import { sha256, verifyLedger, readEvidenceRow } from "./audit.mjs";
import { validatePolicy, requireCondition } from "./policy.mjs";

export function fingerprint(request, folder, policy, tree) {
  return sha256(JSON.stringify({ request, folder, policy, tree }));
}

function check(condition) {
  requireCondition(condition, "JOB_EVIDENCE_MISMATCH", 409);
}
function evidenceMatches(row, actor, role, decision, evidence) {
  check(
    row &&
      row.actor === actor &&
      row.role === role &&
      row.decision === decision &&
      row.evidence === sha256(JSON.stringify(evidence)),
  );
}

// Reconcile job data with v1.2.0 ledger entries without rehashing historical rows.
function checkJob(job, folder, decisions, events, policy, lastRestore) {
  const { input, tree, removed } = JSON.parse(job.request);
  const requested = events.get("JOB_REQUESTED");
  check(requested?.policy === job.policy);
  const expired =
    events.has("APPROVAL_REVOKED") ||
    events.has("APPROVAL_EXPIRED") ||
    events.has("POLICY_INVALIDATED") ||
    (requested.sequence < lastRestore &&
      !job.started &&
      job.stage === "expired");
  check(expired === (job.stage === "expired"));
  check(
    events.has("JOB_WITHDRAWN") === (job.stage === "cancelled" && !job.started),
  );
  check(events.has("EXECUTION_INTERRUPTED") === (job.stage === "interrupted"));
  const revision =
    1 +
    decisions.length +
    Number(Boolean(job.started)) +
    Number(expired) +
    Number(Boolean(removed)) +
    Number(
      events.has("EXECUTION_FINISHED") ||
        events.has("EXECUTION_INTERRUPTED") ||
        events.has("JOB_WITHDRAWN"),
    );
  check(job.revision === revision);
  if (["pending", "approved"].includes(job.stage)) {
    const grant =
      job.stage === "pending" ? requested : events.get("REQUEST_REVIEWED");
    check(
      grant &&
        grant.sequence > lastRestore &&
        policy.hash === job.policy &&
        typeof job.expires === "string" &&
        Date.parse(job.expires) <=
          Date.parse(grant.time) + policy.approvalMinutes * 60000,
    );
  } else check(job.expires === null);
  evidenceMatches(requested, job.author, "operator", "pending", {
    fingerprint: job.fingerprint,
    project: job.project,
  });
  check(Boolean(removed) === events.has("CONTENT_ARCHIVED"));
  if (removed) {
    check(
      !job.output &&
        !job.usage &&
        input.title === "[archived]" &&
        !input.prompt &&
        !["pending", "approved", "running", "review"].includes(job.stage),
    );
  } else
    check(
      input.project === job.project &&
        fingerprint(input, folder, job.policy, tree) === job.fingerprint,
    );
  const reviews = new Map();
  for (const decision of decisions) {
    const initial = decision.step === "pending";
    check(initial || decision.step === "review");
    check(decision.revision === (initial ? 1 : 4));
    check(
      ["approve", "reject"].includes(decision.decision) &&
        decision.reviewer !== job.author &&
        !reviews.has(decision.step),
    );
    const accepted = decision.decision === "approve";
    const outcome = initial
      ? accepted
        ? "approved"
        : "rejected"
      : accepted
        ? "accepted"
        : "returned";
    const row = events.get(initial ? "REQUEST_REVIEWED" : "RESULT_REVIEWED");
    if (removed)
      check(
        row?.actor === decision.reviewer &&
          row.role === "reviewer" &&
          row.decision === outcome &&
          decision.reason === "[archived]",
      );
    else
      evidenceMatches(row, decision.reviewer, "reviewer", outcome, {
        fingerprint: job.fingerprint,
        result: initial ? null : job.resultHash,
        reason: decision.reason,
        revision: decision.revision,
      });
    reviews.set(decision.step, outcome);
  }
  check(reviews.has("pending") === events.has("REQUEST_REVIEWED"));
  check(reviews.has("review") === events.has("RESULT_REVIEWED"));
  if (job.started) {
    check(reviews.get("pending") === "approved");
    evidenceMatches(
      events.get("EXECUTION_STARTED"),
      job.author,
      "operator",
      "running",
      { fingerprint: job.fingerprint },
    );
  } else check(!events.has("EXECUTION_STARTED"));
  if (removed && job.resultHash) {
    const last = events.get("EXECUTION_FINISHED");
    check(
      job.started &&
        last &&
        job.stage === (reviews.get("review") ?? last.decision),
    );
  } else if (job.output !== null) {
    check(job.started && sha256(job.output) === job.resultHash);
    const stage =
      job.error === "CANCELLED" ? "cancelled" : job.error ? "failed" : "review";
    evidenceMatches(
      events.get("EXECUTION_FINISHED"),
      "system",
      "system",
      stage,
      {
        resultHash: job.resultHash,
        error: job.error,
        usage: JSON.parse(job.usage),
      },
    );
    check(job.stage === (reviews.get("review") ?? stage));
  } else {
    check(
      !events.has("EXECUTION_FINISHED") &&
        !job.resultHash &&
        !reviews.has("review"),
    );
    if (job.started)
      check(
        job.stage ===
          (events.has("EXECUTION_INTERRUPTED") ? "interrupted" : "running"),
      );
    else if (job.stage === "cancelled") check(events.has("JOB_WITHDRAWN"));
    else if (job.stage === "expired")
      check(reviews.get("pending") !== "rejected");
    else check(job.stage === (reviews.get("pending") ?? "pending"));
  }
}

const boundEvents = new Set([
  "JOB_REQUESTED",
  "REQUEST_REVIEWED",
  "RESULT_REVIEWED",
  "EXECUTION_STARTED",
  "EXECUTION_FINISHED",
  "EXECUTION_INTERRUPTED",
  "JOB_WITHDRAWN",
  "CONTENT_ARCHIVED",
  "APPROVAL_REVOKED",
  "APPROVAL_EXPIRED",
  "POLICY_INVALIDATED",
]);
export function verifyEvidence(db, instance, policy, onlyJob = null, visit) {
  const byJob = new Map();
  const principals = new Map();
  let lastRestore = 0;
  const track = (row) => {
    if (row.action === "BACKUP_RESTORED") lastRestore = row.sequence;
    if (["PRINCIPAL_ADDED", "KEY_ROTATED"].includes(row.action)) {
      principals.set(row.resource, {
        role: row.decision,
        issued: row.sequence,
      });
    } else if (row.action === "KEY_REVOKED") {
      requireCondition(
        principals.has(row.resource),
        "IDENTITY_EVIDENCE_MISMATCH",
        409,
      );
      principals.get(row.resource).issued = 0;
    }
    if (!boundEvents.has(row.action)) return;
    if (!byJob.has(row.resource)) byJob.set(row.resource, new Map());
    const entries = byJob.get(row.resource);
    check(!entries.has(row.action));
    entries.set(row.action, row);
  };
  let receipt;
  if (onlyJob) {
    const entries = db
      .prepare(
        "SELECT sequence,hash,payload FROM audit WHERE json_extract(payload,'$.resource')=? ORDER BY sequence",
      )
      .iterate(onlyJob);
    for (const record of entries) track(readEvidenceRow(record, instance));
    check(byJob.has(onlyJob));
  } else {
    let lastPolicy;
    receipt = verifyLedger(db, instance, (row) => {
      lastPolicy = row.policy;
      track(row);
      visit?.(row);
    });
    requireCondition(lastPolicy === policy.hash, "POLICY_HASH_INVALID");
    const identities = db
      .prepare("SELECT id,role,digest FROM principals")
      .iterate();
    for (const { id, role, digest } of identities) {
      const principal = principals.get(id);
      requireCondition(
        principal?.role === role &&
          (principal.issued > lastRestore
            ? /^[a-f0-9]{64}$/.test(digest)
            : digest === null),
        "IDENTITY_EVIDENCE_MISMATCH",
        409,
      );
      principals.delete(id);
    }
    requireCondition(principals.size === 0, "IDENTITY_EVIDENCE_MISMATCH", 409);
    check(
      !db
        .prepare(
          "SELECT 1 FROM decisions d LEFT JOIN jobs j ON j.id=d.job WHERE j.id IS NULL LIMIT 1",
        )
        .get(),
    );
  }
  const decisions = db.prepare(
    "SELECT * FROM decisions WHERE job=? ORDER BY revision",
  );
  const sql =
    "SELECT j.*,p.folder FROM jobs j LEFT JOIN projects p ON j.project=p.id";
  const jobs = onlyJob
    ? db.prepare(sql + " WHERE j.id=?").iterate(onlyJob)
    : db.prepare(sql).iterate();
  for (const job of jobs) {
    const entries = byJob.get(job.id);
    check(entries && job.folder);
    checkJob(
      job,
      job.folder,
      decisions.all(job.id),
      entries,
      policy,
      lastRestore,
    );
    byJob.delete(job.id);
  }
  check(!byJob.size);
  return receipt;
}

export function verifyDatabase(db, visit) {
  const meta = db
    .prepare("SELECT instance,root,policy FROM meta WHERE id=1")
    .get();
  const policy = validatePolicy(JSON.parse(meta.policy));
  return {
    instance: meta.instance,
    root: meta.root,
    policy,
    receipt: verifyEvidence(db, meta.instance, policy, null, visit),
  };
}
