import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { sha256 } from "./audit.mjs";
import { requireCondition } from "./policy.mjs";

// Snapshot regular working files, including untracked and ignored files. No file
// contents are stored. Bounds prevent accidental scans of whole drives or caches.
export function snapshot(root) {
  const files = new Map();
  let bytes = 0,
    entries = 0;
  const chunk = Buffer.allocUnsafe(64 * 1024);
  function visit(dir, depth) {
    requireCondition(depth <= 40, "SNAPSHOT_LIMIT", 413);
    requireCondition(
      fs.lstatSync(dir).isDirectory(),
      "SNAPSHOT_PRIVATE_OR_LINK",
      409,
    );
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.name.toLowerCase() === ".git") {
        requireCondition(
          !entry.isSymbolicLink(),
          "SNAPSHOT_PRIVATE_OR_LINK",
          409,
        );
        continue;
      }
      const name = path.join(dir, entry.name);
      requireCondition(++entries <= 15000, "SNAPSHOT_LIMIT", 413);
      requireCondition(
        !entry.isSymbolicLink() &&
          ![
            ".ssh",
            ".aws",
            ".gnupg",
            ".codex",
            ".agents",
            ".kube",
            ".azure",
            ".docker",
            ".gitconfig",
            ".envrc",
            "auth.json",
            ".npmrc",
            ".netrc",
            ".git-credentials",
            ".pypirc",
          ].includes(entry.name.toLowerCase()) &&
          !/^\.env(?:$|\.(?!example$))|\.(?:pem|pfx|key|p12|sqlite3?(?:-wal|-shm|-journal)?|ndjson)$/i.test(
            entry.name,
          ),
        "SNAPSHOT_PRIVATE_OR_LINK",
        409,
      );
      if (entry.isDirectory()) {
        visit(name, depth + 1);
        continue;
      }
      requireCondition(entry.isFile(), "SNAPSHOT_REGULAR_FILES_ONLY", 409);
      const fd = fs.openSync(
        name,
        fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0),
      );
      try {
        const stat = fs.fstatSync(fd);
        requireCondition(
          stat.isFile() && stat.nlink === 1,
          "SNAPSHOT_REGULAR_FILES_ONLY",
          409,
        );
        requireCondition(
          bytes + stat.size <= 256 * 1024 * 1024,
          "SNAPSHOT_LIMIT",
          413,
        );
        const hash = createHash("sha256");
        let count;
        while ((count = fs.readSync(fd, chunk, 0, chunk.length, null)) > 0) {
          bytes += count;
          requireCondition(bytes <= 256 * 1024 * 1024, "SNAPSHOT_LIMIT", 413);
          hash.update(chunk.subarray(0, count));
        }
        const end = fs.fstatSync(fd);
        requireCondition(
          stat.size === end.size &&
            stat.mtimeMs === end.mtimeMs &&
            stat.ctimeMs === end.ctimeMs,
          "APPROVED_INPUT_CHANGED",
          409,
        );
        files.set(path.relative(root, name).split(path.sep).join("/"), [
          hash.digest("hex"),
          stat.mode & 511,
          stat.size,
        ]);
      } finally {
        fs.closeSync(fd);
      }
    }
  }
  visit(root, 0);
  return {
    files,
    bytes,
    hash: sha256(
      JSON.stringify(
        [...files].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)),
      ),
    ),
  };
}
export function changes(before, after) {
  const rows = [];
  for (const file of new Set([...before.files.keys(), ...after.files.keys()])) {
    const old = before.files.get(file),
      value = after.files.get(file);
    if (old?.[0] === value?.[0] && old?.[1] === value?.[1]) continue;
    rows.push({
      file,
      kind: !value ? "deleted" : !old ? "added" : "modified",
      sha256: value?.[0] ?? null,
    });
  }
  return {
    before: before.hash,
    after: after.hash,
    total: rows.length,
    files: rows.slice(0, 100),
  };
}
