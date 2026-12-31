import { DatabaseSync } from "node:sqlite";
import { randomUUID, randomBytes, timingSafeEqual } from "node:crypto";
import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { audit, sha256 } from "./audit.mjs";
import { verifyDatabase } from "./evidence.mjs";
import {
  admin,
  system,
  directory,
  separate,
  roles,
  identifier,
  validatePolicy,
  requireCondition,
} from "./policy.mjs";

export const packageRoot = fileURLToPath(new URL("../", import.meta.url));
export const schemaVersion = 1;
const schema = `
CREATE TABLE meta (id INTEGER PRIMARY KEY CHECK(id=1), instance TEXT NOT NULL, root TEXT NOT NULL, policy TEXT NOT NULL);
CREATE TABLE principals (id TEXT PRIMARY KEY,role TEXT NOT NULL,digest TEXT UNIQUE,changed TEXT NOT NULL);
CREATE UNIQUE INDEX active_operator ON principals(role) WHERE role='operator' AND digest IS NOT NULL;
CREATE TABLE projects (id TEXT PRIMARY KEY, title TEXT NOT NULL, folder TEXT UNIQUE NOT NULL, created TEXT NOT NULL);
CREATE TABLE jobs (id TEXT PRIMARY KEY, project TEXT NOT NULL REFERENCES projects(id), author TEXT NOT NULL REFERENCES principals(id),
  request TEXT NOT NULL, fingerprint TEXT NOT NULL, policy TEXT NOT NULL, stage TEXT NOT NULL, revision INTEGER NOT NULL,
  proposed TEXT NOT NULL, updated TEXT NOT NULL, expires TEXT, started TEXT, output TEXT, error TEXT, usage TEXT, resultHash TEXT,
  requestKey TEXT NOT NULL, UNIQUE(author,requestKey));
CREATE INDEX job_stage ON jobs(stage,updated);
CREATE TABLE decisions (job TEXT NOT NULL REFERENCES jobs(id),revision INTEGER NOT NULL, reviewer TEXT NOT NULL,
  step TEXT NOT NULL,decision TEXT NOT NULL, reason TEXT NOT NULL, decided TEXT NOT NULL, PRIMARY KEY(job,revision));
CREATE TABLE audit (sequence INTEGER PRIMARY KEY, hash TEXT UNIQUE NOT NULL, payload TEXT NOT NULL);
CREATE TRIGGER protect_update BEFORE UPDATE ON audit BEGIN SELECT RAISE(ABORT,'APPEND_ONLY'); END;
CREATE TRIGGER protect_delete BEFORE DELETE ON audit BEGIN SELECT RAISE(ABORT,'APPEND_ONLY'); END;
PRAGMA user_version=1;
`;
export function transaction(db, fn) {
  db.exec("BEGIN IMMEDIATE");
  try {
    const result = fn();
    db.exec("COMMIT");
    return result;
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}
function connect(file) {
  const db = new DatabaseSync(file);
  try {
    db.exec(
      "PRAGMA foreign_keys=ON; PRAGMA busy_timeout=3000; PRAGMA synchronous=FULL; PRAGMA journal_mode=WAL; PRAGMA trusted_schema=OFF; PRAGMA secure_delete=ON",
    );
    return db;
  } catch (error) {
    db.close();
    throw error;
  }
}
function validateRoots(data, root) {
  const home = directory(data);
  const workspace = directory(root);
  separate(home, workspace);
  separate(home, packageRoot);
  separate(workspace, packageRoot);
  return { home, workspace };
}
export function initialize(data, root, config) {
  const policy = validatePolicy(config);
  const { home, workspace } = validateRoots(data, root);
  requireCondition(!fs.readdirSync(home).length, "EMPTY_DATA_FOLDER_REQUIRED");
  const instance = randomUUID();
  const file = path.join(home, "managed.sqlite");
  fs.closeSync(fs.openSync(file, "wx", 0o600));
  const db = connect(file);
  try {
    transaction(db, () => {
      db.exec(schema);
      db.prepare("INSERT INTO meta VALUES(1,?,?,?)").run(
        instance,
        workspace,
        JSON.stringify(config),
      );
      audit(db, instance, admin, "INSTALL", "service", "created", policy.hash);
    });
  } finally {
    db.close();
  }
  return { instance, policy: policy.hash };
}

export function openStore(data) {
  const home = directory(data);
  const file = path.join(home, "managed.sqlite");
  requireCondition(
    fs.existsSync(file) && fs.lstatSync(file).isFile(),
    "MANAGED_DATABASE_REQUIRED",
  );
  const db = connect(file);
  try {
    requireCondition(
      db.prepare("PRAGMA user_version").get().user_version === schemaVersion,
      "SCHEMA_INVALID",
    );
    const { instance, root, policy, receipt } = verifyDatabase(db);
    requireCondition(
      validateRoots(home, root).workspace === root,
      "WORKSPACE_CHANGED",
    );
    db.exec(
      "CREATE INDEX IF NOT EXISTS audit_resource ON audit(json_extract(payload,'$.resource')); CREATE INDEX IF NOT EXISTS audit_action_time ON audit(json_extract(payload,'$.action'), json_extract(payload,'$.time'));CREATE INDEX IF NOT EXISTS jobs_project ON jobs(project,proposed);CREATE INDEX IF NOT EXISTS jobs_proposed ON jobs(proposed)",
    );
    const log = (actor, action, target, decision, evidence = null) =>
      audit(
        db,
        instance,
        actor,
        action,
        target,
        decision,
        policy.hash,
        evidence,
      );
    return { db, instance, root, policy, log, home, receipt };
  } catch (error) {
    db.close();
    throw error;
  }
}

// The process lock covers both the server and all offline administrative mutations.
export function acquire(data) {
  const file = path.join(directory(data), "managed.lock");
  let descriptor;
  try {
    descriptor = fs.openSync(file, "wx", 0o600);
  } catch (error) {
    if (error.code === "EEXIST") throw Error("MANAGED_LOCK_EXISTS");
    throw error;
  }
  const owner = JSON.stringify({ pid: process.pid, id: randomUUID() });
  try {
    fs.writeFileSync(descriptor, owner);
  } finally {
    fs.closeSync(descriptor);
  }
  return () => {
    if (fs.readFileSync(file, "utf8") === owner) fs.unlinkSync(file);
  };
}

export function issue(store, id, role, output) {
  identifier(id);
  requireCondition(roles.includes(role), "ROLE_INVALID");
  const { db, log, home, root } = store;
  const parent = directory(path.dirname(output));
  separate(parent, root);
  separate(parent, home);
  separate(parent, packageRoot);
  const key = randomBytes(32).toString("base64url");
  const record = db.prepare("SELECT role FROM principals WHERE id=?").get(id);
  requireCondition(!record || record.role === role, "ROLE_CHANGE_FORBIDDEN");
  if (role === "operator")
    requireCondition(
      !db
        .prepare(
          "SELECT id FROM principals WHERE role='operator' AND id<>? AND digest IS NOT NULL",
        )
        .get(id),
      "OPERATOR_EXISTS",
    );
  fs.writeFileSync(output, key + "\n", { flag: "wx", mode: 0o600 });
  transaction(db, () => {
    db.prepare(
      "INSERT INTO principals VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE SET digest=excluded.digest,changed=excluded.changed",
    ).run(id, role, sha256(key), new Date().toISOString());
    log(admin, record ? "KEY_ROTATED" : "PRINCIPAL_ADDED", id, role);
  });
  return { id, role };
}
export function revoke(store, id) {
  identifier(id);
  const { db, log } = store;
  return transaction(db, () => {
    const result = db
      .prepare(
        "UPDATE principals SET digest=NULL, changed=? WHERE id=? AND digest IS NOT NULL",
      )
      .run(new Date().toISOString(), id);
    requireCondition(result.changes === 1, "IDENTITY_NOT_ACTIVE");
    const affected = db
      .prepare(
        "SELECT id FROM jobs WHERE (stage IN ('pending','approved') AND author=?) OR (stage='approved' AND id IN (SELECT job FROM decisions WHERE reviewer=? AND decision='approve'))",
      )
      .all(id, id);
    for (const job of affected) {
      db.prepare(
        "UPDATE jobs SET stage='expired',revision=revision+1,expires=NULL,updated=? WHERE id=?",
      ).run(new Date().toISOString(), job.id);
      log(admin, "APPROVAL_REVOKED", job.id, "expired", { id });
    }
    log(admin, "KEY_REVOKED", id, "disabled");
    return { id, revoked: true };
  });
}

export function authenticate(store, id, key) {
  if (typeof key !== "string" || !/^[a-zA-Z0-9_-]{43}$/.test(key.trim()))
    return null;
  const row =
    typeof id === "string" && id.length <= 48
      ? store.db
          .prepare(
            "SELECT id,role,digest FROM principals WHERE id=? AND digest IS NOT NULL",
          )
          .get(id)
      : null;
  const digest = sha256(typeof key === "string" ? key.trim() : "");
  const valid = timingSafeEqual(
    Buffer.from(row?.digest ?? "0".repeat(64)),
    Buffer.from(digest),
  );
  if (!valid || !row) return null;
  return { id: row.id, role: row.role };
}

export function applyPolicy(store, config) {
  const policy = validatePolicy(config);
  const { instance, db } = store;
  const result = transaction(db, () => {
    const changed = expireJobs(store, true);
    db.prepare("UPDATE meta SET policy=? WHERE id=1").run(
      JSON.stringify(config),
    );
    audit(
      db,
      instance,
      admin,
      "POLICY_APPLIED",
      "service",
      "updated",
      policy.hash,
      { previous: store.policy.hash },
    );
    return { hash: policy.hash, invalidated: changed };
  });
  Object.assign(store.policy, policy);
  return result;
}

export function retention(store, days, confirmation) {
  requireCondition(
    Number.isSafeInteger(days) && days >= 1 && days <= 3650,
    "RETENTION_INVALID",
  );
  const { db, policy, instance, log } = store;
  const cutoff = new Date(Date.now() - days * 86400000)
    .toISOString()
    .slice(0, 10);
  const rows = db
    .prepare(
      "SELECT id,fingerprint,resultHash FROM jobs WHERE updated<? AND stage IN ('failed','returned','accepted','cancelled','rejected','expired','interrupted') AND json_extract(request,'$.removed') IS NULL ORDER BY id",
    )
    .all(cutoff);
  const receipt = sha256(JSON.stringify([instance, policy.hash, cutoff, rows]));
  if (!confirmation)
    return { preview: true, cutoff, count: rows.length, receipt };
  requireCondition(confirmation === receipt, "RETENTION_PREVIEW_CHANGED");
  transaction(db, () => {
    for (const { id } of rows) {
      db.prepare(
        "UPDATE jobs SET request=?,output=NULL,usage=NULL,revision=revision+1 WHERE id=?",
      ).run(
        JSON.stringify({
          removed: true,
          input: { title: "[archived]", mode: "archived" },
        }),
        id,
      );
      db.prepare("UPDATE decisions SET reason='[archived]' WHERE job=?").run(
        id,
      );
      log(admin, "CONTENT_ARCHIVED", id, "archived", { cutoff, receipt });
    }
  });
  return { preview: false, cutoff, count: rows.length, receipt };
}

export function expireJobs(store, policyChange = false) {
  const { db, log } = store;
  const now = new Date().toISOString();
  const rows = db
    .prepare(
      "SELECT id FROM jobs WHERE stage IN ('pending','approved') AND (expires<=? OR ?=1)",
    )
    .all(now, Number(policyChange));
  for (const { id } of rows) {
    db.prepare(
      "UPDATE jobs SET stage='expired',revision=revision+1,updated=?,expires=NULL WHERE id=?",
    ).run(now, id);
    log(
      system,
      policyChange ? "POLICY_INVALIDATED" : "APPROVAL_EXPIRED",
      id,
      "expired",
    );
  }
  return rows.length;
}
