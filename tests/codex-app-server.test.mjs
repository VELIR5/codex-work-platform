import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { copyFile, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import {
  CodexAppServerAdapter,
  usageSince,
} from "../codex-app-server-adapter.mjs";
import {
  CodexAppServerClient,
  appServerSpawnSpec,
} from "../codex-app-server.mjs";

const fixture = path.join(
  import.meta.dirname,
  "fixtures",
  "fake-app-server.mjs",
);

test("App Server subtracts previous thread totals or marks the usage as incomplete", () => {
  const total = { inputTokens: 200, outputTokens: 60 },
    last = { inputTokens: 3, outputTokens: 2 };
  assert.deepEqual(
    usageSince(total, last, { inputTokens: 180, outputTokens: 40 }),
    { inputTokens: 20, outputTokens: 20 },
  );
  assert.deepEqual(usageSince(total, last, null), { ...last, partial: true });
  assert.deepEqual(
    usageSince(total, last, { inputTokens: 210, outputTokens: 65 }),
    { ...last, partial: true },
  );
  assert.equal(usageSince(null, null, null), null);
});
test("App Server spawn policy uses the Windows shell only for command wrappers", () => {
  const wrapper = appServerSpawnSpec("codex", ["app-server"], "win32");
  assert.match(wrapper.command, /cmd\.exe$/i);
  assert.equal(wrapper.shell, false);
  assert.equal(wrapper.windowsVerbatimArguments, true);
  assert.equal(wrapper.args.at(-1), '""codex" "app-server""');
  assert.equal(
    appServerSpawnSpec("C:\\tools\\codex.exe", ["app-server"], "win32").shell,
    false,
  );
  assert.equal(
    appServerSpawnSpec("/usr/local/bin/codex", ["app-server"], "linux").shell,
    false,
  );
  assert.throws(
    () => appServerSpawnSpec("codex&whoami", ["app-server"], "win32"),
    /CODEX_ARGUMENT_UNSAFE/,
  );
});

test(
  "App Server client launches a Windows command wrapper from a spaced path",
  { skip: process.platform !== "win32" },
  async (t) => {
    const root = await mkdtemp(path.join(tmpdir(), "cwp-app-wrapper-"));
    const wrapperRoot = path.join(root, "wrapper with spaces");
    await mkdir(wrapperRoot);
    const wrapper = path.join(wrapperRoot, "fake-codex.cmd");
    const localFixture = path.join(wrapperRoot, "fake-app-server.mjs");
    await copyFile(fixture, localFixture);
    await writeFile(
      wrapper,
      `@echo off\r\n"${process.execPath}" "${localFixture}" %*\r\n`,
      "utf8",
    );
    const client = new CodexAppServerClient({
      command: wrapper,
      cwd: root,
    });
    t.after(async () => {
      await client.close().catch(() => null);
      await rm(root, { recursive: true, force: true });
    });
    await client.start();
    const models = await client.listModels({ limit: 5 });
    assert.equal(models.models?.[0]?.id, "gpt-test");
  },
);

test(
  "App Server distinguishes listing models from verified execution and reports disconnect once",
  { timeout: 15000 },
  async (t) => {
    const root = await mkdtemp(path.join(tmpdir(), "cwp-disconnect-"));
    const adapter = new CodexAppServerAdapter({
      command: process.execPath,
      commandPrefix: [fixture],
      allowedRoots: [root],
      requireChatGptAuth: true,
      env: { ...process.env, FAKE_APP_DISCONNECT: "1" },
    });
    t.after(async () => {
      await adapter.close();
      await rm(root, { recursive: true, force: true, maxRetries: 4 });
    });
    const probe = await adapter.probe();
    assert.equal(probe.authenticated, true);
    assert.equal(probe.capabilities.modelListAvailable, true);
    assert.equal(probe.capabilities.executionVerified, null);
    const exits = [];
    for (const name of ["first", "second"]) {
      const task = adapter.createTask({ cwd: root, prompt: name });
      await new Promise((resolve, reject) =>
        adapter
          .startTask(task.id, {
            onExit: (result) => {
              exits.push(result);
              resolve();
            },
          })
          .catch(reject),
      );
      assert.equal(exits.at(-1).error, "CODEX_APP_SERVER_DISCONNECTED");
      assert.equal(adapter.readStatus(task.id).state, "FAILED");
    }
    assert.equal(exits.length, 2);
    adapter.env.FAKE_APP_LOGIN = "Not logged in using ChatGPT";
    const task = adapter.createTask({ cwd: root, prompt: "denied" });
    await assert.rejects(adapter.startTask(task.id), /CHATGPT_LOGIN_REQUIRED/);
    await assert.rejects(
      adapter.sendFollowup("019fake-thread", "denied"),
      /CHATGPT_LOGIN_REQUIRED/,
    );
  },
);

test("App Server adapter starts, streams notifications, reads history, and continues a thread", async (t) => {
  const root = await mkdtemp(path.join(tmpdir(), "cwp-app-server-"));
  const adapter = new CodexAppServerAdapter({
    command: process.execPath,
    commandPrefix: [fixture],
    allowedRoots: [root],
    requireChatGptAuth: false,
  });
  t.after(async () => {
    await adapter.close().catch(() => null);
    await rm(root, { recursive: true, force: true });
  });
  const events = [];
  let exited;
  const task = adapter.createTask({
    cwd: root,
    prompt: "hello",
    model: "auto",
    sandbox: "read-only",
  });
  await adapter.startTask(task.id, {
    onEvent: (event) => events.push(event),
    onExit: (result) => {
      exited = result;
    },
  });
  for (let index = 0; index < 50 && !exited; index += 1)
    await new Promise((resolve) => setTimeout(resolve, 20));
  assert.equal(exited?.state, "COMPLETED");
  await writeFile(path.join(root, "README.md"), "preexisting");
  const evidence = await adapter.collectArtifacts(task.id);
  assert.equal(evidence.length, 1);
  assert.equal(evidence[0].kind, "result-summary");
  assert.equal(evidence[0].summary, "fake response");
  assert.ok(events.some((event) => event.type === "turn.completed"));
  assert.deepEqual(
    events.find((event) => event.type === "turn.completed").usage,
    {
      inputTokens: 18,
      outputTokens: 6,
      cachedInputTokens: 4,
      reasoningOutputTokens: 2,
    },
  );
  const history = await adapter.readThread("019fake-thread", true);
  assert.equal(history.thread.id, "019fake-thread");
  const followup = await adapter.sendFollowup("019fake-thread", "continue", {
    cwd: root,
    sandbox: "read-only",
  });
  assert.ok(followup.turn.id);
  await new Promise((resolve) => setTimeout(resolve, 100));
  assert.equal(
    events.filter((event) => event.type === "turn.completed").length,
    1,
  );
  await adapter.close();
});
