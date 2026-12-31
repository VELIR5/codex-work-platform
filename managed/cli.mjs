#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { PRODUCT_VERSION } from "../version.mjs";
import {
  acquire,
  initialize,
  openStore,
  issue,
  revoke,
  applyPolicy,
  retention,
  packageRoot,
} from "./store.mjs";
import { verifyExport, verifyAnchor } from "./audit.mjs";
import { managedServer } from "./server.mjs";
import { pilotReport } from "./report.mjs";
import { managedRunner } from "./runner.mjs";
import { defaultPolicy, requireCondition, directory } from "./policy.mjs";
import { backup, restore, checkBackup } from "./backup.mjs";
import { verify } from "./verify.mjs";
import { spawnSync } from "node:child_process";

process.umask(0o077);
const usage = {
  init: "data workspace [policy]",
  issue: "data id role out",
  revoke: "data id",
  users: "data",
  policy: "data [policy]",
  doctor: "data [strict]",
  serve: "data [port]",
  backup: "data out",
  retention: "data days [confirm]",
  "verify-backup": "file sha256",
  restore: "file sha256 data",
  "verify-audit": "file [sha256] [receipt]",
  report: "file receipt [from] [to]",
  "verify-anchor": "data sequence sha256",
  "recover-lock": "data",
};
const print = (value) => process.stdout.write(JSON.stringify(value) + "\n");
const readPolicy = (file) =>
  JSON.parse(fs.readFileSync(file, "utf8").replace(/^\uFEFF/, ""));
const absolute = (value) => path.resolve(value);
function parse(command, argv) {
  requireCondition(Object.hasOwn(usage, command), "COMMAND_INVALID");
  const spec = usage[command].split(" ");
  const args = {};
  for (let i = 0; i < argv.length; i += 2) {
    const name = argv[i].slice(2);
    requireCondition(
      argv[i].startsWith("--") &&
        (spec.includes(name) || spec.includes("[" + name + "]")) &&
        !Object.hasOwn(args, name) &&
        argv[i + 1] &&
        !argv[i + 1].startsWith("--"),
      "ARGUMENT_INVALID",
    );
    args[name] = argv[i + 1];
  }
  requireCondition(
    spec.every((key) => key.startsWith("[") || args[key]),
    "ARGUMENT_REQUIRED",
  );
  return args;
}

async function main([command, ...argv]) {
  if (
    !fs.existsSync(path.join(packageRoot, "package.json")) ||
    fs.existsSync(path.join(packageRoot, "managed-manifest.json"))
  )
    verify();
  if (!command || command === "--help")
    return { version: PRODUCT_VERSION, commands: usage };
  const args = parse(command, argv);
  if (command === "verify-audit" || command === "report") {
    requireCondition(
      Boolean(args.receipt) !== Boolean(args.sha256),
      "AUDIT_RECEIPT_REQUIRED",
    );
    if (!args.receipt) return await verifyExport(args.file, args.sha256);
    const stat = fs.lstatSync(args.receipt);
    requireCondition(
      stat.isFile() && stat.size <= 4096,
      "AUDIT_RECEIPT_INVALID",
    );
    const expected = readPolicy(args.receipt);
    requireCondition(
      expected && typeof expected === "object",
      "AUDIT_RECEIPT_INVALID",
    );
    const report =
      command === "report" ? pilotReport(args.from, args.to) : null;
    const verified = await verifyExport(args.file, expected, report?.visit);
    return report ? report.summary(verified) : verified;
  }
  if (command === "verify-backup") {
    const { receipt, sha256 } = checkBackup(args.file, args.sha256);
    return { receipt, sha256 };
  }
  const data = absolute(args.data);
  if (command === "restore") return restore(args.file, args.sha256, data);
  if (command === "init")
    return initialize(
      data,
      absolute(args.workspace),
      args.policy ? readPolicy(args.policy) : defaultPolicy,
    );
  if (command === "recover-lock") {
    const file = path.join(directory(data), "managed.lock");
    const { pid, id } = JSON.parse(fs.readFileSync(file, "utf8"));
    requireCondition(
      Number.isSafeInteger(pid) && pid > 0 && typeof id === "string",
      "LOCK_INVALID",
    );
    try {
      process.kill(pid, 0);
      throw Error("PROCESS_ACTIVE");
    } catch (error) {
      requireCondition(error.code === "ESRCH", "LOCK_STILL_ACTIVE");
    }
    const evidence = file + ".stale-" + Date.now();
    requireCondition(!fs.existsSync(evidence), "LOCK_ARCHIVE_EXISTS");
    fs.renameSync(file, evidence);
    return { archived: true };
  }
  const release = acquire(data);
  let store;
  try {
    store = openStore(data);
    const { db, root, receipt, policy } = store;
    switch (command) {
      case "verify-anchor":
        return {
          anchor: verifyAnchor(db, args.sequence, args.sha256),
          current: receipt,
        };
      case "issue":
        return issue(store, args.id, args.role, absolute(args.out));
      case "revoke":
        return revoke(store, args.id);
      case "users":
        return db
          .prepare(
            "SELECT id,role,digest IS NOT NULL AS active,changed FROM principals ORDER BY id",
          )
          .all();
      case "policy":
        return args.policy
          ? applyPolicy(store, readPolicy(args.policy))
          : policy;
      case "backup":
        return backup(store, absolute(args.out));
      case "retention":
        return retention(store, Number(args.days), args.confirm);
      case "doctor": {
        requireCondition(
          !args.strict || args.strict === "true",
          "ARGUMENT_INVALID",
        );
        const integrity = db
          .prepare("PRAGMA integrity_check")
          .get().integrity_check;
        const roles = db
          .prepare(
            "SELECT DISTINCT role FROM principals WHERE digest IS NOT NULL",
          )
          .all()
          .map((r) => r.role);
        const cli = await managedRunner()
          .check(root)
          .catch((error) => ({
            authenticated: false,
            code: error.publicCode || "CLI_UNAVAILABLE",
          }));
        const configured =
          Boolean(policy.workspaceId) &&
          roles.includes("operator") &&
          roles.includes("reviewer") &&
          roles.includes("auditor");
        const git =
          spawnSync("git", ["--version"], {
            windowsHide: true,
            timeout: 5000,
            encoding: "utf8",
          }).status === 0;
        const preflight =
          integrity === "ok" && git && configured && cli.authenticated;
        if (args.strict && !preflight) process.exitCode = 1;
        return {
          version: PRODUCT_VERSION,
          receipt,
          integrity,
          roles,
          configured,
          git,
          cli,
          preflight,
          workspaceBound: Boolean(policy.workspaceId),
          modelCallPerformed: false,
        };
      }
      case "serve": {
        const port = Number(args.port ?? 19838);
        requireCondition(
          Number.isSafeInteger(port) && port >= 1024 && port <= 65535,
          "PORT_INVALID",
        );
        const service = managedServer(store);
        const url = await service.listen(port);
        print({
          ok: true,
          url,
          version: PRODUCT_VERSION,
          workspaceBound: Boolean(policy.workspaceId),
        });
        await new Promise((resolve) => {
          process.once("SIGINT", resolve);
          process.once("SIGTERM", resolve);
        });
        await service.close();
        return { stopped: true };
      }
    }
  } finally {
    store?.db.close();
    release();
  }
}
main(process.argv.slice(2))
  .then((result) => print({ ok: !process.exitCode, result }))
  .catch((error) => {
    const code =
      error.publicCode ||
      (error instanceof SyntaxError
        ? "JSON_INVALID"
        : /^[A-Z_]+$/.test(error.message)
          ? error.message
          : error.code || "MANAGED_COMMAND_FAILED");
    print({ ok: false, code });
    process.exitCode = 1;
  });
