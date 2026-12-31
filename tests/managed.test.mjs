import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { writeFile, readFile, appendFile, readdir } from "node:fs/promises";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fixture, samplePolicy } from "./managed-fixture.mjs";
import {
  verifyExport,
  verifyLedger,
  verifyAnchor,
  sha256,
} from "../managed/audit.mjs";
import { verifyDatabase } from "../managed/evidence.mjs";
import {
  openStore,
  issue,
  revoke,
  authenticate,
  applyPolicy,
  acquire,
  retention,
} from "../managed/store.mjs";
import { backup, restore, checkBackup } from "../managed/backup.mjs";
import { runnerEnvironment } from "../managed/runner.mjs";
import { validatePolicy } from "../managed/policy.mjs";

async function setup(t, options) {
  const f = await fixture(options);
  t.after(f.close);
  const { login, request } = f;
  const op = "operator",
    rev = "reviewer",
    aud = "auditor";
  const project = await request("/api/projects", op, {
    title: "Internal project",
    folder: "example",
  });
  assert.equal(project.status, 201);
  const input = {
    project: project.id,
    title: "Private plan",
    prompt: "Review confidential roadmap",
    mode: "read-only",
    model: "auto",
    minutes: 10,
  };
  const propose = (body = input, key = "first-key") =>
    request("/api/jobs", op, body, { "idempotency-key": key });
  const decide = (id, revision = 1, decision = "approve") =>
    request("/api/jobs/" + id + "/decision", rev, {
      revision,
      decision,
      reason: "Reviewed programme scope",
    });
  const start = (id) =>
    request("/api/jobs/" + id + "/start", op, { revision: 2 });
  return { ...f, op, rev, aud, input, propose, decide, start };
}

test("background reads never renew idle sessions, and activity cannot extend the absolute deadline", async (t) => {
  let now = Date.now();
  const f = await fixture({
    clock: () => now,
    policy: { ...samplePolicy, sessionMinutes: 7 },
  });
  t.after(f.close);
  const first = await f.login("operator");
  now += 4 * 60000;
  assert.equal((await f.request("/api/policy", first)).status, 200);
  assert.equal((await f.request("/api/jobs", first)).status, 200);
  now += 60000;
  assert.equal(
    (await f.request("/api/session/activity", first, {})).status,
    401,
  );
  const next = await f.login("operator");
  now += 4 * 60000;
  assert.equal(
    (await f.request("/api/session/activity", next, {})).status,
    200,
  );
  now += 2 * 60000;
  assert.equal((await f.request("/api/jobs", next)).status, 200);
  now += 60000;
  assert.equal((await f.request("/api/jobs", next)).status, 401);
  assert.equal(
    (await f.request("/api/audit?filter=SESSION_EXPIRED", "auditor")).events
      .length,
    2,
  );
});

test("combined filters narrow counts and audit pages without indexing task bodies", async (t) => {
  const f = await setup(t);
  const first = await f.propose();
  await f.propose({ ...f.input, title: "年度计划" }, "second-key");
  await f.decide(first.id);
  const jobs = (filter) =>
    f.request("/api/jobs?" + new URLSearchParams(filter), f.rev);
  const filtered = await jobs({
    q: "alex",
    project: f.input.project,
    stage: "approved",
    offset: 300,
  });
  assert.deepEqual(filtered.counts, { pending: 1, approved: 1 });
  assert.equal(filtered.jobs[0].id, first.id);
  assert.equal(filtered.offset, 0);
  assert.equal((await jobs({ q: "计划" })).total, 1);
  assert.equal((await jobs({ q: "PRIVATE" })).total, 1);
  assert.equal((await jobs({ q: first.id.slice(0, 12) })).total, 1);
  assert.equal((await jobs({ q: "confidential" })).total, 0);
  assert.equal((await jobs({ project: "unregistered" })).total, 0);
  assert.equal((await jobs({ q: "x".repeat(121) })).code, "FILTER_INVALID");
  const audit = (filter) =>
    f.request("/api/audit?" + new URLSearchParams(filter), f.aud);
  const reviewed = await audit({ filter: "审批任务" });
  assert.equal(reviewed.events.length, 1);
  const day = reviewed.events[0].time.slice(0, 10);
  assert.deepEqual(
    (
      await audit({
        action: "REQUEST_REVIEWED",
        from: day,
        to: day,
        filter: "River",
      })
    ).events,
    reviewed.events,
  );
  assert.deepEqual(
    (await audit({ filter: "request reviewed" })).events,
    reviewed.events,
  );
  assert.deepEqual(
    (
      await audit({
        action: "REQUEST_REVIEWED",
        before: reviewed.events[0].sequence,
      })
    ).events,
    [],
  );
  assert.equal((await audit({ from: "2025-02-29" })).code, "FILTER_INVALID");
  assert.equal(
    (await audit({ to: "2020-01-01", from: day })).code,
    "FILTER_INVALID",
  );
});

test("managed API authenticates roles, separates duties and exports a verifiable minimized audit trail", async (t) => {
  const {
    request,
    url,
    login,
    op,
    rev,
    aud,
    propose,
    decide,
    start,
    backups,
    input,
    store,
    accounts,
    folder,
  } = await setup(t, { policy: { ...samplePolicy, allowEdits: true } });
  assert.equal((await request("/api/jobs")).status, 401);
  assert.equal((await request("/api/jobs", aud)).status, 403);
  assert.equal((await request("/api/audit/export", rev)).status, 403);
  assert.equal((await request("/api/audit/report", rev)).status, 403);
  assert.equal((await request("/api/audit/report", op)).status, 403);
  assert.equal((await request("/api/audit", op)).status, 403);
  assert.equal((await request("/api/check", rev, {})).status, 403);
  assert.equal(
    (await request("/api/projects", rev, { folder: "example" })).status,
    403,
  );
  assert.equal(
    (
      await request("/api/jobs", op, undefined, {
        origin: "https://example.org",
      })
    ).status,
    403,
  );
  assert.equal(
    (
      await request("/api/session", null, {
        ...accounts.operator,
        key: "invalid",
      })
    ).status,
    401,
  );
  const requestBody = { ...input, mode: "workspace-write" };
  const { id } = await propose(requestBody);
  assert.ok(id);
  assert.equal((await propose(requestBody)).id, id);
  assert.equal((await propose(input)).status, 409);
  const route = "/api/jobs/" + id;
  assert.equal(
    (
      await request(route + "/decision", op, {
        revision: 1,
        decision: "approve",
        reason: "self",
      })
    ).status,
    403,
  );
  assert.equal(
    (
      await request(route + "/decision", rev, {
        revision: 1,
        decision: "approve",
        reason: "",
        approver: "other",
      })
    ).status,
    400,
  );
  assert.equal(
    (
      await request(route + "/decision", rev, {
        revision: 1,
        decision: "approve",
        reason: "",
      })
    ).code,
    "REASON_REQUIRED",
  );
  assert.equal((await start(id)).status, 409);
  assert.equal((await decide(id)).stage, "approved");
  assert.equal((await decide(id)).status, 409);
  assert.equal(
    (await request(route + "/start", rev, { revision: 2 })).status,
    403,
  );
  assert.equal((await request("/api/policy", op)).actor.id, "alex");
  const starts = await Promise.all([start(id), start(id)]);
  assert.deepEqual(starts.map((s) => s.status).sort(), [202, 409]);
  let job;
  for (let i = 0; i < 50; i++) {
    job = (await request(route, rev)).job;
    if (job.stage === "review") break;
    await delay(30);
  }
  assert.equal(job.stage, "review", job.error || job.stage);
  assert.equal(job.output.changes.total, 1);
  assert.equal(job.output.changes.files[0].file, "review.md");
  assert.equal(job.decisions[0].reviewer, "river");
  assert.match(job.output.patch, /Synthetic review result/);
  await assert.rejects(readFile(path.join(folder, "review.md")), /ENOENT/);
  assert.equal((await request(route + "/patch", op)).status, 403);
  assert.equal((await request(route, op)).job.output.patch, undefined);
  assert.equal((await decide(id, job.revision)).stage, "accepted");
  const accepted = await login("operator");
  const patch = await fetch(url + route + "/patch", {
    headers: { authorization: "Bearer " + accepted },
  });
  assert.equal(patch.status, 200);
  const check = spawnSync("git", ["apply", "--check", "-"], {
    input: await patch.text(),
    cwd: folder,
    encoding: "utf8",
    windowsHide: true,
  });
  assert.equal(check.status, 0, check.stderr);
  const audit = await request("/api/audit?filter=REQUEST_REVIEWED", aud);
  assert.equal(audit.events.length, 1);
  assert.equal(audit.events[0].actor, "river");
  const priorSession = await login("operator");
  const auditorSession = await login("auditor");
  assert.equal((await request("/api/jobs", priorSession)).status, 401);
  const res = await fetch(url + "/api/audit/export", {
    headers: { authorization: "Bearer " + auditorSession },
  });
  const data = await res.text();
  assert.equal(res.status, 200);
  assert.doesNotMatch(
    data,
    /Private plan|Reviewed programme scope|confidential|example|review\.md|Synthetic|workspace-write/,
  );
  assert.ok(
    !data.includes(auditorSession) && !data.includes(accounts.operator.key),
  );
  const file = path.join(backups, "events.ndjson");
  const head = res.headers.get("x-audit-head");
  await writeFile(file, data);
  const receipt = {
    instance: store.instance,
    sequence: Number(res.headers.get("x-audit-count")),
    hash: head,
    fileSha256: res.headers.get("x-audit-sha256"),
  };
  assert.equal(receipt.fileSha256, sha256(data));
  assert.equal((await verifyExport(file, receipt)).hash, head);
  const receiptFile = path.join(backups, "events.receipt.json");
  await writeFile(receiptFile, JSON.stringify(receipt));
  const cli = (...args) =>
    spawnSync(
      process.execPath,
      [
        "--experimental-sqlite",
        "managed/cli.mjs",
        "verify-audit",
        "--file",
        file,
        ...args,
      ],
      { encoding: "utf8" },
    );
  const verified = cli("--receipt", receiptFile);
  const stats = await request("/api/audit/report", auditorSession);
  assert.equal(stats.report.outcomes.accepted, 1);
  assert.equal(stats.report.acceptancePercent, 100);
  assert.doesNotMatch(
    JSON.stringify(stats.report),
    /alex|river|sky|Private plan|Reviewed programme|confidential/,
  );
  const offline = spawnSync(
    process.execPath,
    [
      "--experimental-sqlite",
      "managed/cli.mjs",
      "report",
      "--file",
      file,
      "--receipt",
      receiptFile,
    ],
    { encoding: "utf8", windowsHide: true },
  );
  assert.equal(offline.status, 0, offline.stdout);
  assert.deepEqual(JSON.parse(offline.stdout).result, stats.report);
  assert.equal(verified.status, 0, verified.stdout);
  assert.equal(cli("--sha256", head, "--receipt", receiptFile).status, 1);
  for (const edit of [
    { sequence: 1 },
    { instance: "other" },
    { fileSha256: "0".repeat(64) },
  ])
    await assert.rejects(
      verifyExport(file, { ...receipt, ...edit }),
      /RECEIPT_MISMATCH/,
    );
  await writeFile(file, data.trimEnd());
  await assert.rejects(verifyExport(file, receipt), /RECEIPT_MISMATCH/);
  assert.equal(
    (await verifyExport(file, head)).sequence,
    Number(res.headers.get("x-audit-count")),
  );
  await writeFile(file, data.trim().split("\n").slice(0, -1).join("\n"));
  await assert.rejects(verifyExport(file, head), /RECEIPT_MISMATCH/);
  await writeFile(file, data.replace("SESSION_OPENED", "SESSION_REMOVED"));
  await assert.rejects(verifyExport(file, head), /CHAIN_INVALID/);
  assert.throws(
    () => store.db.exec("DELETE FROM audit WHERE sequence=1"),
    /APPEND_ONLY/,
  );
  assert.equal((await request("/api/logout", op, {})).status, 200);
  assert.equal((await request("/api/jobs", op)).status, 401);
});

test("policy denies edits, changes to approved inputs, workspace escape and expired approvals", async (t) => {
  const { request, op, folder, store, input, propose, decide, start } =
    await setup(t);
  for (const [extra, code] of [
    [{ mode: "workspace-write" }, "EDIT_POLICY_DENIED"],
    [{ minutes: 31 }, "RUNTIME_POLICY_DENIED"],
    [{ model: "unexpected" }, "MODEL_POLICY_DENIED"],
    [{ adapter: "mock" }, "FIELD_INVALID"],
    [{ prompt: "token=" + "fake".repeat(10) }, "SECRET_DETECTED"],
  ])
    assert.equal((await propose({ ...input, ...extra })).code, code);
  assert.equal(
    (
      await request("/api/projects", op, {
        folder: "../outside",
        title: "Outside",
      })
    ).status,
    400,
  );
  const { id } = await propose();
  await decide(id);
  await appendFile(path.join(folder, "main.js"), "changed");
  assert.equal((await start(id)).code, "APPROVED_INPUT_CHANGED");
  store.db
    .prepare("UPDATE jobs SET expires=? WHERE id=?")
    .run("2000-01-01", id);
  assert.equal((await start(id)).status, 409);
  assert.equal((await request("/api/jobs/" + id, op)).job.stage, "expired");
  await writeFile(path.join(folder, ".env"), "private");
  assert.equal(
    (await propose(input, "second-key")).code,
    "SNAPSHOT_PRIVATE_OR_LINK",
  );
});

test("a valid chain alone cannot authorize inconsistent task records", async (t) => {
  const f = await setup(t);
  const { id } = await f.propose();
  await f.decide(id);
  const { db, instance } = f.store;
  const before = db
    .prepare("SELECT expires FROM jobs WHERE id=?")
    .get(id).expires;
  db.prepare("UPDATE jobs SET expires=? WHERE id=?").run(
    "2099-01-01T00:00:00Z",
    id,
  );
  assert.equal((await f.start(id)).code, "JOB_EVIDENCE_MISMATCH");
  db.prepare("UPDATE jobs SET expires=? WHERE id=?").run(before, id);
  db.exec("UPDATE principals SET role='auditor' WHERE id='river'");
  assert.throws(() => verifyDatabase(db), /IDENTITY_EVIDENCE_MISMATCH/);
  db.exec("UPDATE principals SET role='reviewer' WHERE id='river'");
  const change = db.prepare("UPDATE decisions SET reason=? WHERE job=?");
  change.run("changed after review", id);
  assert.ok(verifyLedger(db, instance).sequence > 0);
  assert.throws(() => verifyDatabase(db), /JOB_EVIDENCE_MISMATCH/);
  assert.equal((await f.start(id)).code, "JOB_EVIDENCE_MISMATCH");
  assert.equal(
    (await f.request("/api/audit/verify", f.aud, {})).code,
    "JOB_EVIDENCE_MISMATCH",
  );
  const destination = path.join(f.backups, "invalid.sqlite");
  assert.throws(() => backup(f.store, destination), /JOB_EVIDENCE_MISMATCH/);
  assert.deepEqual(await readdir(f.backups), []);
  change.run("Reviewed programme scope", id);
  assert.ok(verifyDatabase(db).receipt.sequence);
  db.prepare(
    "UPDATE jobs SET request=json_set(request,'$.input.prompt','changed') WHERE id=?",
  ).run(id);
  await f.stop();
  assert.throws(() => openStore(f.home), /JOB_EVIDENCE_MISMATCH/);
});

test("offline administration rotates credentials, rejects stale backups and does not restore old grants", async (t) => {
  const f = await setup(t);
  const { id } = await f.propose();
  await f.decide(id);
  await f.stop();
  const release = acquire(f.home);
  assert.throws(() => acquire(f.home), /MANAGED_LOCK_EXISTS/);
  const store = openStore(f.home);
  const file = path.join(f.backups, "backup.sqlite");
  try {
    assert.throws(
      () => issue(store, "another", "operator", path.join(f.keys, "other")),
      /OPERATOR_EXISTS/,
    );
    assert.throws(
      () => issue(store, "alex", "reviewer", path.join(f.keys, "new")),
      /ROLE_CHANGE_FORBIDDEN/,
    );
    issue(store, "alex", "operator", path.join(f.keys, "new"));
    assert.equal(authenticate(store, "alex", f.accounts.operator.key), null);
    const fresh = (await readFile(path.join(f.keys, "new"), "utf8")).trim();
    assert.equal(authenticate(store, "alex", fresh).id, "alex");
    const receipt = backup(store, file);
    const latest = verifyLedger(store.db, store.instance);
    assert.ok(latest.sequence > receipt.receipt.sequence);
    assert.throws(
      () => restore(file, receipt.sha256, f.home),
      /EMPTY_DATA_FOLDER/,
    );
    const result = restore(file, receipt.sha256, f.restoreDir);
    assert.equal(result.keysRevoked, true);
    const recovered = openStore(f.restoreDir);
    try {
      assert.equal(
        verifyAnchor(
          recovered.db,
          receipt.receipt.sequence,
          receipt.receipt.hash,
        ).hash,
        receipt.receipt.hash,
      );
      assert.throws(
        () => verifyAnchor(recovered.db, latest.sequence, latest.hash),
        /ANCHOR_MISMATCH/,
      );
      assert.equal(
        authenticate(recovered, "river", f.accounts.reviewer.key),
        null,
      );
      assert.equal(
        recovered.db.prepare("SELECT stage FROM jobs").get().stage,
        "expired",
      );
      assert.ok(
        verifyLedger(recovered.db, recovered.instance).sequence >
          receipt.receipt.sequence,
      );
    } finally {
      recovered.db.close();
    }
    await appendFile(file, "changed");
    assert.throws(() => checkBackup(file, receipt.sha256), /CHECKSUM_INVALID/);
    assert.equal(
      applyPolicy(store, { ...samplePolicy, maxMinutes: 15 }).invalidated,
      1,
    );
    revoke(store, "alex");
    assert.equal(authenticate(store, "alex", fresh), null);
  } finally {
    store.db.close();
    release();
  }
  const changed = openStore(f.home);
  assert.equal(changed.policy.maxMinutes, 15);
  changed.db.close();
});

test("retention requires a matching preview and preserves the audit ledger and active requests", async (t) => {
  const f = await setup(t);
  const { id } = await f.propose();
  await f.decide(id, 1, "reject");
  const open = await f.propose(f.input, "pending-key");
  f.store.db.exec("UPDATE jobs SET updated='2020-01-01'");
  await f.stop();
  const store = openStore(f.home);
  try {
    const preview = retention(store, 30);
    assert.equal(preview.count, 1);
    assert.throws(() => retention(store, 30, "wrong"), /PREVIEW_CHANGED/);
    assert.equal(retention(store, 30, preview.receipt).count, 1);
    assert.equal(retention(store, 30).count, 0);
    const read = store.db.prepare("SELECT request FROM jobs WHERE id=?");
    assert.doesNotMatch(read.get(id).request, /Private plan/);
    assert.match(read.get(open.id).request, /Private plan/);
    assert.equal(
      store.db.prepare("SELECT reason FROM decisions").get().reason,
      "[archived]",
    );
    assert.ok(verifyLedger(store.db, store.instance).sequence > 1);
    assert.ok(verifyDatabase(store.db).receipt.sequence);
  } finally {
    store.db.close();
  }
});

test("revoking a reviewer invalidates unused approvals and preserves evidence", async (t) => {
  const f = await setup(t);
  const { id } = await f.propose();
  await f.decide(id);
  await f.stop();
  const store = openStore(f.home);
  try {
    revoke(store, "river");
    assert.equal(
      store.db.prepare("SELECT stage FROM jobs").get().stage,
      "expired",
    );
    assert.equal(
      store.db.prepare("SELECT reviewer FROM decisions").get().reviewer,
      "river",
    );
  } finally {
    store.db.close();
  }
});

test("cancellation and daily quotas apply independently of browser sessions", async (t) => {
  const f = await setup(t, {
    policy: { ...samplePolicy, dailyRuns: 1 },
    runner: {
      async run(job, cwd, policy, signal, onStart) {
        onStart();
        await delay(30000, null, { signal });
      },
    },
  });
  const { id } = await f.propose();
  await f.decide(id);
  assert.equal((await f.start(id)).stage, "running");
  const second = await f.propose(f.input, "second-key");
  await f.decide(second.id);
  assert.equal((await f.start(second.id)).code, "EXECUTION_BUSY");
  const stop = await f.request("/api/jobs/" + id + "/cancel", f.op, {
    revision: 3,
  });
  assert.equal(stop.stage, "stopping");
  await delay(50);
  assert.equal((await f.start(second.id)).code, "DAILY_LIMIT");
  assert.equal(
    (await f.request("/api/jobs/" + id, f.op)).job.stage,
    "cancelled",
  );
});

test("unbound deployment permits local review but will not start a real task", async (t) => {
  const f = await setup(t, { policy: { ...samplePolicy, workspaceId: "" } });
  const { id } = await f.propose();
  assert.equal((await f.decide(id)).stage, "approved");
  assert.equal((await f.start(id)).code, "WORKSPACE_BINDING_REQUIRED");
  assert.throws(
    () => validatePolicy({ ...samplePolicy, allowEdits: "false" }),
    /POLICY_INVALID/,
  );
  assert.throws(
    () => validatePolicy({ ...samplePolicy, typo: true }),
    /FIELD_INVALID/,
  );
  assert.deepEqual(
    runnerEnvironment({
      PATH: "bin",
      OPENAI_API_KEY: "fixture",
      CODEX_API_KEY: "fixture",
      GITHUB_TOKEN: "fixture",
      NODE_OPTIONS: "fixture",
      OPENAI_BASE_URL: "fixture",
    }),
    { PATH: "bin" },
  );
});
