import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { spawnSync } from "node:child_process";
import { requireCondition } from "./policy.mjs";
import { snapshot, changes } from "./snapshot.mjs";
import { redactSecrets } from "../codex-adapter.mjs";

function copyFiles(source, dest, approved) {
  requireCondition(
    fs.lstatSync(source).isDirectory(),
    "APPROVED_INPUT_CHANGED",
    409,
  );
  fs.mkdirSync(dest, { mode: 0o700 });
  for (const [file, [, mode]] of approved.files) {
    const target = path.join(dest, file);
    const from = path.join(source, file);
    const stat = fs.lstatSync(from);
    requireCondition(
      stat.isFile() &&
        stat.nlink === 1 &&
        stat.size === approved.files.get(file)[2],
      "APPROVED_INPUT_CHANGED",
      409,
    );
    fs.mkdirSync(path.dirname(target), { recursive: true, mode: 0o700 });
    fs.copyFileSync(from, target, fs.constants.COPYFILE_EXCL);
    if (process.platform !== "win32") fs.chmodSync(target, mode);
  }
  requireCondition(
    snapshot(dest).hash === approved.hash,
    "APPROVED_INPUT_CHANGED",
    409,
  );
}

// Never run Git in the registered checkout. Keep both inputs to diff independent
// of local repositories, global filters, external diff commands and Git hooks.
function git(cwd, args, input) {
  const env = {
    GIT_CONFIG_NOSYSTEM: "1",
    GIT_CONFIG_GLOBAL: path.join(cwd, "gitconfig.empty"),
    GIT_ATTR_NOSYSTEM: "1",
    GIT_CEILING_DIRECTORIES: path.dirname(cwd),
  };
  for (const [name, value] of Object.entries(process.env))
    if (
      /^(path|systemroot|windir|temp|tmp|tmpdir|pathext|comspec)$/i.test(name)
    )
      env[name] = value;
  return spawnSync(
    "git",
    ["-c", "core.autocrlf=false", "-c", "color.ui=false", ...args],
    {
      cwd,
      env,
      input,
      encoding: "buffer",
      maxBuffer: 2 * 1024 * 1024,
      windowsHide: true,
      timeout: 20000,
    },
  );
}

export function isolatedCopy(source, approved) {
  const parent = fs.mkdtempSync(path.join(os.tmpdir(), "cwp-managed-"));
  const original = path.join(parent, "original"),
    working = path.join(parent, "working");
  const dispose = () =>
    fs.rmSync(parent, {
      recursive: true,
      force: true,
      maxRetries: 3,
      retryDelay: 100,
    });
  try {
    fs.writeFileSync(path.join(parent, "gitconfig.empty"), "", {
      flag: "wx",
      mode: 0o600,
    });
    copyFiles(source, working, approved);
    // No original Git metadata, remotes or hooks enter this scratch repository.
    const init = git(parent, ["init", "--quiet", "--template=", "working"]);
    requireCondition(init.status === 0, "GIT_REQUIRED", 503);
    return {
      working,
      dispose,
      finish() {
        const after = snapshot(working);
        const diff = changes(approved, after);
        if (!diff.total) return { diff, patch: null };
        requireCondition(diff.total <= 100, "CHANGE_LIMIT", 413);
        copyFiles(source, original, approved);
        const updated = path.join(parent, "updated");
        copyFiles(working, updated, after);
        const result = git(parent, [
          "diff",
          "--no-index",
          "--no-prefix",
          "--no-ext-diff",
          "--no-textconv",
          "--no-renames",
          "--full-index",
          "--",
          "original",
          "updated",
        ]);
        requireCondition(
          result.status === 1 && !result.error && result.stdout?.length,
          "PATCH_UNAVAILABLE",
          409,
        );
        const patch = result.stdout.toString("utf8");
        requireCondition(
          !patch.includes("\uFFFD") &&
            !/^Binary files /m.test(patch) &&
            !patch.includes("\0") &&
            redactSecrets(patch) === patch,
          "PATCH_REQUIRES_MANUAL_REVIEW",
          409,
        );
        requireCondition(
          (patch.match(/^diff --git /gm) || []).length === diff.total,
          "PATCH_UNAVAILABLE",
          409,
        );
        // Replay only against the disposable baseline. Check every resulting file,
        // including ignored paths and binary-looking content selected by attributes.
        const applied = git(
          parent,
          ["-C", "original", "apply", "--whitespace=nowarn", "-"],
          result.stdout,
        );
        requireCondition(
          applied.status === 0 &&
            !applied.error &&
            snapshot(original).hash === after.hash,
          "PATCH_UNAVAILABLE",
          409,
        );
        return { diff, patch };
      },
    };
  } catch (error) {
    dispose();
    throw error;
  }
}
