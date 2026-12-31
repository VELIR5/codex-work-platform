import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { initialize, issue, openStore } from "../managed/store.mjs";
import { defaultPolicy } from "../managed/policy.mjs";
import { managedServer } from "../managed/server.mjs";

export const samplePolicy = {
  ...defaultPolicy,
  workspaceId: "01234567-1234-1234-1234-012345678912",
};
export const fixtureRunner = {
  async check() {
    return { version: "fixture", authenticated: true };
  },
  async run(job, cwd, policy, signal, onStart) {
    onStart();
    signal.throwIfAborted();
    if (job.mode === "workspace-write")
      await writeFile(path.join(cwd, "review.md"), "Synthetic review result");
    return {
      answer: "Synthetic review result",
      usage: { input: 12, output: 4 },
    };
  },
};

export async function fixture({
  policy = samplePolicy,
  runner = fixtureRunner,
  clock,
} = {}) {
  const base = await mkdtemp(path.join(os.tmpdir(), "cwp-managed-"));
  const [home, root, keys, backups, restoreDir] = await Promise.all(
    ["data", "workspace", "keys", "backups", "restore"].map(async (name) => {
      const dir = path.join(base, name);
      await mkdir(dir, { mode: 0o700 });
      return dir;
    }),
  );
  const folder = path.join(root, "example");
  await mkdir(folder);
  await writeFile(path.join(folder, "main.js"), "export const version = 1;");
  initialize(home, root, policy);
  const store = openStore(home);
  const accounts = {};
  for (const [id, role] of [
    ["alex", "operator"],
    ["river", "reviewer"],
    ["sky", "auditor"],
  ]) {
    const file = path.join(keys, id + ".key");
    issue(store, id, role, file);
    accounts[role] = { id, key: (await readFile(file, "utf8")).trim() };
  }
  const service = managedServer(store, runner, clock);
  const url = await service.listen();
  let stopped = false;
  async function stop() {
    if (stopped) return;
    await service.close();
    store.db.close();
    stopped = true;
  }
  async function close() {
    await stop();
    await rm(base, {
      recursive: true,
      force: true,
      maxRetries: 4,
      retryDelay: 100,
    });
  }
  let currentRole, liveToken;
  async function request(route, token, body, headers = {}) {
    if (Object.hasOwn(accounts, token)) {
      if (currentRole !== token) {
        liveToken = await login(token);
        currentRole = token;
      }
      token = liveToken;
    }
    const response = await fetch(url + route, {
      method: body === undefined ? "GET" : "POST",
      headers: {
        "content-type": "application/json",
        ...(token ? { authorization: "Bearer " + token } : {}),
        ...headers,
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const payload = await response.json();
    return { ...payload, status: response.status };
  }
  const login = async (role) =>
    (await request("/api/session", null, accounts[role])).token;
  return {
    store,
    home,
    root,
    folder,
    keys,
    backups,
    restoreDir,
    accounts,
    service,
    url,
    stop,
    close,
    request,
    login,
  };
}
