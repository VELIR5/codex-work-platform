import { createHash } from "node:crypto";
import { createInterface } from "node:readline";
import { createReadStream } from "node:fs";

export const sha256 = (data) => createHash("sha256").update(data).digest("hex");
export const genesis = "0".repeat(64);
const fields = [
  "sequence",
  "time",
  "instance",
  "actor",
  "role",
  "action",
  "resource",
  "decision",
  "policy",
  "evidence",
  "previous",
];
const digest = (row) => sha256(JSON.stringify(fields.map((k) => row[k])));

// Only fixed fields enter the audit ledger. Free text stays in the restricted work records.
export function audit(
  db,
  instance,
  actor,
  action,
  resource,
  decision,
  policy,
  evidence = null,
) {
  const prior = db
    .prepare("SELECT sequence, hash FROM audit ORDER BY sequence DESC LIMIT 1")
    .get();
  const row = {
    sequence: (prior?.sequence ?? 0) + 1,
    time: new Date().toISOString(),
    instance,
    actor: actor.id,
    role: actor.role,
    action,
    resource,
    decision,
    policy,
    evidence: evidence === null ? null : sha256(JSON.stringify(evidence)),
    previous: prior?.hash ?? genesis,
  };
  row.hash = digest(row);
  db.prepare("INSERT INTO audit(sequence,hash,payload) VALUES(?,?,?)").run(
    row.sequence,
    row.hash,
    JSON.stringify(row),
  );
  return row;
}

export function verifier() {
  let sequence = 0,
    hash = genesis,
    instance = null;
  return {
    accept(row) {
      if (
        !row ||
        Object.keys(row).length !== fields.length + 1 ||
        fields.some((key) => !Object.hasOwn(row, key)) ||
        row.sequence !== sequence + 1 ||
        row.previous !== hash ||
        !row.instance ||
        (instance && row.instance !== instance) ||
        row.hash !== digest(row)
      )
        throw Error("AUDIT_CHAIN_INVALID");
      instance = row.instance;
      sequence = row.sequence;
      hash = row.hash;
    },
    receipt() {
      return { instance, sequence, hash };
    },
  };
}

export function auditPage(db, after, limit) {
  return db
    .prepare(
      "SELECT sequence,hash,payload FROM audit WHERE sequence > ? ORDER BY sequence LIMIT ?",
    )
    .all(after, limit)
    .map((record) => {
      const row = JSON.parse(record.payload);
      if (row.sequence !== record.sequence || row.hash !== record.hash)
        throw Error("AUDIT_CHAIN_INVALID");
      return row;
    });
}

export function verifyLedger(db, instance) {
  const check = verifier();
  let sequence = 0;
  for (;;) {
    const rows = auditPage(db, sequence, 500);
    if (!rows.length) break;
    for (const row of rows) check.accept(row);
    sequence = rows.at(-1).sequence;
  }
  const receipt = check.receipt();
  if (receipt.instance !== instance) throw Error("AUDIT_INSTANCE_MISMATCH");
  return receipt;
}

export function verifyAnchor(db, sequence, expected) {
  const anchor = Number(sequence);
  if (
    !Number.isSafeInteger(anchor) ||
    anchor < 1 ||
    !/^[a-f0-9]{64}$/.test(expected || "")
  )
    throw Error("AUDIT_ANCHOR_INVALID");
  const row = db.prepare("SELECT hash FROM audit WHERE sequence=?").get(anchor);
  if (!row || row.hash !== expected) throw Error("AUDIT_ANCHOR_MISMATCH");
  return { sequence: anchor, hash: expected };
}

export async function verifyExport(file, expected) {
  const check = verifier();
  const lines = createInterface({
    input: createReadStream(file),
    crlfDelay: Infinity,
  });
  for await (const line of lines) check.accept(JSON.parse(line));
  const receipt = check.receipt();
  if (
    !receipt.sequence ||
    !/^[a-f0-9]{64}$/.test(expected || "") ||
    receipt.hash !== expected
  )
    throw Error("AUDIT_RECEIPT_MISMATCH");
  return receipt;
}
