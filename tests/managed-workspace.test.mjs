import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { spawnSync } from "node:child_process";
import { snapshot } from "../managed/snapshot.mjs";
import { isolatedCopy } from "../managed/workspace.mjs";

function example(t) {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), "cwp-text-project-"));
  t.after(() =>
    fs.rmSync(temp, { recursive: true, force: true, maxRetries: 5 }),
  );
  const root = path.join(temp, "source");
  fs.mkdirSync(root);
  fs.writeFileSync(path.join(root, "alpha.md"), "first\r\nsecond\r\n");
  fs.writeFileSync(path.join(root, "old.txt"), "remove me");
  return { root, temp };
}
test("scratch text patches round-trip Unicode names, CRLF, deletions and new files", (t) => {
  const { root } = example(t);
  const before = snapshot(root);
  const copy = isolatedCopy(root, before);
  t.after(copy.dispose);
  fs.rmSync(path.join(copy.working, "old.txt"));
  fs.appendFileSync(path.join(copy.working, "alpha.md"), "third\r\n");
  fs.mkdirSync(path.join(copy.working, "文档"));
  fs.writeFileSync(path.join(copy.working, "文档", "新 项目.md"), "文件一\n");
  const { patch, diff } = copy.finish();
  assert.equal(diff.total, 3);
  assert.equal(snapshot(root).hash, before.hash);
  const check = spawnSync(
    "git",
    ["-c", "core.autocrlf=false", "apply", "--check", "-"],
    { cwd: root, input: patch, encoding: "utf8", windowsHide: true },
  );
  assert.equal(check.status, 0, check.stderr);
  assert.equal(snapshot(root).hash, before.hash);
});
test("private files, linked folders and binary changes cannot become approved text patches", (t) => {
  const { root, temp } = example(t);
  const alias = path.join(temp, "alias");
  fs.symlinkSync(
    root,
    alias,
    process.platform === "win32" ? "junction" : "dir",
  );
  assert.throws(() => snapshot(alias), /SNAPSHOT_PRIVATE_OR_LINK/);
  const before = snapshot(root);
  const copy = isolatedCopy(root, before);
  t.after(copy.dispose);
  fs.writeFileSync(path.join(copy.working, "binary"), Buffer.from([0, 3, 4]));
  assert.throws(() => copy.finish(), /PATCH_REQUIRES_MANUAL_REVIEW/);
  fs.writeFileSync(path.join(root, "session.sqlite-wal"), "sample");
  assert.throws(() => snapshot(root), /SNAPSHOT_PRIVATE_OR_LINK/);
});
test("files changed after approval prevent a scratch launch", (t) => {
  const { root } = example(t);
  const before = snapshot(root);
  fs.appendFileSync(path.join(root, "alpha.md"), "changed");
  assert.throws(() => isolatedCopy(root, before), /APPROVED_INPUT_CHANGED/);
});
