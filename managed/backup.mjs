import { DatabaseSync } from "node:sqlite";
import { createHash, randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { audit } from "./audit.mjs";
import { verifyDatabase } from "./evidence.mjs";
import {
  validatePolicy,
  directory,
  admin,
  requireCondition,
  separate,
} from "./policy.mjs";
import { packageRoot, schemaVersion, transaction } from "./store.mjs";

function digest(file) {
  const hash = createHash("sha256");
  const fd = fs.openSync(file, "r");
  const block = Buffer.allocUnsafe(65536);
  try {
    let count;
    while ((count = fs.readSync(fd, block, 0, block.length, null)))
      hash.update(block.subarray(0, count));
    return hash.digest("hex");
  } finally {
    fs.closeSync(fd);
  }
}
export function checkBackup(file, expected) {
  requireCondition(
    fs.lstatSync(file).isFile() &&
      /^[a-f0-9]{64}$/.test(expected || "") &&
      digest(file) === expected,
    "BACKUP_CHECKSUM_INVALID",
  );
  const db = new DatabaseSync(file, { readOnly: true });
  try {
    db.exec("PRAGMA trusted_schema=OFF; PRAGMA query_only=ON");
    requireCondition(
      db.prepare("PRAGMA integrity_check").get().integrity_check === "ok" &&
        db.prepare("PRAGMA user_version").get().user_version ===
          schemaVersion &&
        db.prepare("PRAGMA foreign_key_check").all().length === 0,
      "BACKUP_DATABASE_INVALID",
    );
    const { root, receipt } = verifyDatabase(db);
    return { root, receipt, sha256: expected };
  } finally {
    db.close();
  }
}

export function backup(store, target) {
  const { db, home, root, log } = store;
  const parent = directory(path.dirname(target));
  for (const bound of [home, root, packageRoot]) separate(parent, bound);
  requireCondition(!fs.existsSync(target), "BACKUP_ALREADY_EXISTS");
  log(admin, "BACKUP_STARTED", "service", "offline");
  const stage = fs.mkdtempSync(path.join(parent, ".cwp-backup-"));
  const file = path.join(stage, "data.sqlite");
  try {
    db.prepare("VACUUM INTO ?").run(file);
    fs.chmodSync(file, 0o600);
    const { receipt, sha256 } = checkBackup(file, digest(file));
    fs.copyFileSync(file, target, fs.constants.COPYFILE_EXCL);
    requireCondition(digest(target) === sha256, "BACKUP_WRITE_FAILED");
    log(admin, "BACKUP_VERIFIED", "service", "ok", { receipt, sha256 });
    return { receipt, sha256 };
  } catch (error) {
    log(admin, "BACKUP_FAILED", "service", "failed");
    throw error;
  } finally {
    fs.rmSync(stage, { recursive: true, force: true, maxRetries: 3 });
  }
}

export function restore(file, expected, data) {
  const home = directory(data);
  const { root, receipt } = checkBackup(file, expected);
  separate(home, directory(root));
  separate(home, packageRoot);
  requireCondition(!fs.readdirSync(home).length, "EMPTY_DATA_FOLDER_REQUIRED");
  const stage = path.join(home, "restore-" + randomUUID() + ".sqlite");
  fs.copyFileSync(file, stage, fs.constants.COPYFILE_EXCL);
  try {
    fs.chmodSync(stage, 0o600);
    checkBackup(stage, expected);
    const db = new DatabaseSync(stage);
    try {
      db.exec("PRAGMA trusted_schema=OFF; PRAGMA journal_mode=DELETE");
      transaction(db, () => {
        // Never re-enable old access keys or a pre-backup permission to run.
        db.exec("UPDATE principals SET digest=NULL");
        db.prepare(
          "UPDATE jobs SET stage='expired',revision=revision+1,expires=NULL,updated=? WHERE stage IN ('approved','pending')",
        ).run(new Date().toISOString());
        const { policy } = db
          .prepare("SELECT policy FROM meta WHERE id=1")
          .get();
        const { hash } = validatePolicy(JSON.parse(policy));
        audit(
          db,
          receipt.instance,
          admin,
          "BACKUP_RESTORED",
          "service",
          "keys_revoked",
          hash,
          { receipt, expected },
        );
      });
    } finally {
      db.close();
    }
    checkBackup(stage, digest(stage));
    // Publish the verified file in one operation without replacing an existing database.
    const target = path.join(home, "managed.sqlite");
    try {
      fs.linkSync(stage, target);
    } catch (error) {
      if (!["ENOTSUP", "EOPNOTSUPP", "ENOSYS", "EPERM"].includes(error.code))
        throw error;
      fs.copyFileSync(stage, target, fs.constants.COPYFILE_EXCL);
      requireCondition(
        digest(target) === digest(stage),
        "RESTORE_WRITE_FAILED",
      );
    }
  } finally {
    fs.unlinkSync(stage);
  }
  return { previous: receipt, keysRevoked: true };
}
