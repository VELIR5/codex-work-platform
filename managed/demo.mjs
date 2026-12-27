#!/usr/bin/env node
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { defaultPolicy } from "./policy.mjs";
import { initialize, openStore, issue, packageRoot } from "./store.mjs";
import { managedServer } from "./server.mjs";
import { verify } from "./verify.mjs";

process.umask(0o077);
if (
  !fs.existsSync(path.join(packageRoot, "package.json")) ||
  fs.existsSync(path.join(packageRoot, "managed-manifest.json"))
)
  verify();
const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "cwp-demo-"));
let store, service;
try {
  const folder = (name) => {
    const dir = path.join(scratch, name);
    fs.mkdirSync(dir, { mode: 0o700 });
    return dir;
  };
  const data = folder("data"),
    workspace = folder("workspace"),
    keys = folder("keys");
  const example = folder("workspace/sample");
  fs.writeFileSync(path.join(example, "README.md"), "# Sample project\n");
  initialize(data, workspace, {
    ...defaultPolicy,
    allowEdits: true,
    workspaceId: randomUUID(),
  });
  store = openStore(data);
  for (const role of ["operator", "reviewer", "auditor"])
    issue(store, role, role, path.join(keys, role + ".key"));
  service = managedServer(store, {
    demo: true,
    async check() {
      return { version: "simulation", authenticated: false };
    },
    async run(job, cwd, policy, signal, onStart) {
      onStart();
      await delay(1000, undefined, { signal });
      if (job.mode === "workspace-write")
        fs.appendFileSync(
          path.join(cwd, "README.md"),
          "\nReviewed in the offline demonstration.\n",
        );
      return {
        answer:
          "离线演示结果 · 示例项目缺少测试说明，建议补充验证命令和预期结果。\nSimulation · Document the test command and expected result in README.md.",
        usage: null,
      };
    },
  });
  const url = await service.listen();
  console.log(
    "OFFLINE DEMO / 离线演示 · Only use sample content / 仅输入示例数据",
  );
  console.log("Open / 打开", url);
  console.log("Identities / 身份 operator, reviewer, auditor");
  console.log("Local access key files / 对应的密钥文件目录", keys);
  console.log("Register folder / 登记相对目录 sample");
  console.log("Ctrl+C to stop and remove demo data / 停止并清理演示数据");
  await new Promise((resolve) => {
    process.once("SIGINT", resolve);
    process.once("SIGTERM", resolve);
  });
} finally {
  await service?.close();
  store?.db.close();
  fs.rmSync(scratch, {
    recursive: true,
    force: true,
    maxRetries: 4,
    retryDelay: 100,
  });
}
