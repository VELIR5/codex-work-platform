import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import fs from "node:fs";
import os from "node:os";
import { spawnSync } from "node:child_process";
import { buildManaged } from "../bin/build-managed.mjs";
import { verify } from "../managed/verify.mjs";
import { PRODUCT_VERSION } from "../version.mjs";

test("managed package is reproducible and its offline CLI works without npm or the personal runtime", (t) => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), "managed packaging "));
  t.after(() =>
    fs.rmSync(temp, { recursive: true, force: true, maxRetries: 4 }),
  );
  const home = path.join(temp, "managed app");
  const first = buildManaged(home);
  assert.deepEqual(buildManaged(path.join(temp, "another")), first);
  assert.deepEqual(verify(home), first);
  const manifest = JSON.parse(
    fs.readFileSync(path.join(home, "managed-manifest.json")),
  );
  assert.ok(
    manifest.files.every(
      (file) =>
        !/(compat-runtime|\.wasm|node_modules|\.sqlite|\.key|\.ndjson)/.test(
          file.name,
        ),
    ),
  );
  const sbom = JSON.parse(fs.readFileSync(path.join(home, "sbom.cdx.json")));
  assert.equal(sbom.metadata.component.version, PRODUCT_VERSION);
  assert.equal(sbom.components.length, manifest.files.length - 1);
  for (const component of sbom.components)
    assert.equal(
      component.hashes[0].content,
      manifest.files.find((item) => item.name === component.name).sha256,
    );
  const cli = (...args) => {
    const result = spawnSync(
      process.execPath,
      ["--experimental-sqlite", "managed/cli.mjs", ...args],
      { cwd: home, encoding: "utf8", windowsHide: true, timeout: 10000 },
    );
    assert.equal(result.status, 0, result.stderr + result.stdout);
    return JSON.parse(result.stdout).result;
  };
  const dir = (name) => {
    const folder = path.join(temp, name);
    fs.mkdirSync(folder);
    return folder;
  };
  const data = dir("data"),
    root = dir("projects"),
    keys = dir("keys"),
    backups = dir("backups");
  const init = cli(
    "init",
    "--data",
    data,
    "--workspace",
    root,
    "--policy",
    "policy.example.json",
  );
  assert.ok(init.instance);
  for (const role of ["operator", "auditor", "reviewer"]) {
    const result = cli(
      "issue",
      "--data",
      data,
      "--role",
      role,
      "--id",
      role,
      "--out",
      path.join(keys, role + ".key"),
    );
    assert.deepEqual(result, { id: role, role });
  }
  assert.equal(cli("users", "--data", data).length, 3);
  const strict = spawnSync(
    process.execPath,
    [
      "--experimental-sqlite",
      "managed/cli.mjs",
      "doctor",
      "--data",
      data,
      "--strict",
      "true",
    ],
    {
      cwd: home,
      env: { ...process.env, PATH: keys, Path: keys },
      windowsHide: true,
      encoding: "utf8",
      timeout: 15000,
    },
  );
  assert.equal(strict.status, 1, strict.stderr);
  const report = JSON.parse(strict.stdout);
  assert.equal(report.ok, false);
  assert.equal(report.result.preflight, false);
  assert.equal(report.result.modelCallPerformed, false);
  assert.equal(cli("policy", "--data", data).workspaceId, "");
  assert.equal(cli("retention", "--data", data, "--days", "90").count, 0);
  const file = path.join(backups, "day-1.sqlite");
  const { sha256 } = cli("backup", "--data", data, "--out", file);
  const verified = cli("verify-backup", "--file", file, "--sha256", sha256);
  assert.equal(verified.sha256, sha256);
  assert.equal(
    cli(
      "verify-anchor",
      "--data",
      data,
      "--sequence",
      String(verified.receipt.sequence),
      "--sha256",
      verified.receipt.hash,
    ).anchor.hash,
    verified.receipt.hash,
  );
  assert.equal(cli("revoke", "--data", data, "--id", "reviewer").revoked, true);
  const recovery = cli(
    "restore",
    "--file",
    file,
    "--sha256",
    sha256,
    "--data",
    dir("recovered"),
  );
  assert.equal(recovery.keysRevoked, true);
  assert.equal(recovery.previous.instance, init.instance);
  fs.appendFileSync(path.join(home, "managed", "web", "app.js"), " modified");
  assert.throws(() => verify(home), /PACKAGE_INVALID/);
  assert.throws(() => buildManaged(home), /PACKAGE_INVALID/);
});
