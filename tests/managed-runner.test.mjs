import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { managedRunner } from "../managed/runner.mjs";
import { samplePolicy } from "./managed-fixture.mjs";

function run(mode, signal, onStart = () => {}) {
  const fixture = path.join(import.meta.dirname, "fixtures", "managed-cli.mjs");
  const runner = managedRunner({
    resolveLauncher: async () => ({
      command: process.execPath,
      prefix: [fixture, mode],
    }),
    env: {
      ...process.env,
      OPENAI_API_KEY: "fixture",
      CODEX_API_KEY: "fixture",
      GITHUB_TOKEN: "fixture",
    },
  });
  return runner.run(
    {
      prompt: "Review business logic",
      model: "company-model",
      mode: "read-only",
      minutes: 1,
    },
    process.cwd(),
    samplePolicy,
    signal,
    onStart,
  );
}
test("managed CLI uses approved account constraints, passes the prompt on stdin and minimizes output", async () => {
  const result = await run("success", new AbortController().signal);
  assert.equal(result.answer, "Answer [REDACTED]");
  assert.deepEqual(result.usage, { input: 91, output: 22 });
});
test("managed CLI rejects incomplete, malformed and unauthorized runs", async () => {
  for (const [mode, error] of [
    ["invalid", /CHATGPT_LOGIN_REQUIRED/],
    ["negative", /CHATGPT_LOGIN_REQUIRED/],
    ["next", /CLI_INCOMPLETE/],
    ["nonzero", /CLI_EXIT_FAILED/],
    ["failed", /CLI_INCOMPLETE/],
    ["malformed", /CLI_PROTOCOL_INVALID/],
    ["incomplete", /CLI_INCOMPLETE/],
  ]) {
    await assert.rejects(run(mode, new AbortController().signal), error);
  }
});
test(
  "managed CLI stops a long job and does not accept its output",
  { timeout: 20000 },
  async () => {
    const controller = new AbortController();
    await assert.rejects(
      run("slow", controller.signal, () =>
        setTimeout(() => controller.abort(), 250),
      ),
      /CANCELLED/,
    );
  },
);
