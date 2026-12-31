import assert from "node:assert/strict";
const [mode, ...args] = process.argv.slice(2);
if (args.includes("--version")) console.log("codex-cli 0.180.0");
else if (args.includes("--help"))
  console.log("--sandbox --json --ephemeral --ignore-user-config");
else if (args.includes("login"))
  console.log(
    mode === "negative"
      ? "Not logged in using ChatGPT"
      : mode === "invalid"
        ? "Logged in using API key"
        : "Logged in using ChatGPT",
  );
else {
  assert.equal(process.env.OPENAI_API_KEY, undefined);
  assert.equal(process.env.CODEX_API_KEY, undefined);
  assert.equal(process.env.GITHUB_TOKEN, undefined);
  assert.ok(!args.includes("--sandbox"));
  assert.ok(args.includes('default_permissions="cwp-managed"'));
  assert.ok(
    args.some((item) => item.includes('":workspace_roots"={"."="read"')),
  );
  assert.equal(args[args.indexOf("--model") + 1], "company-model");
  assert.ok(args.includes('forced_login_method="chatgpt"'));
  assert.ok(
    args.includes(
      'forced_chatgpt_workspace_id="01234567-1234-1234-1234-012345678912"',
    ),
  );
  assert.ok(args.includes('web_search="disabled"'));
  assert.ok(args.some((item) => item.includes("network={enabled=false}")));
  assert.ok(
    args.includes("features.apps=false") &&
      args.includes("features.plugins=false"),
  );
  assert.ok(
    args.includes("--ephemeral") && args.includes("--ignore-user-config"),
  );
  assert.ok(
    !args.includes("--ignore-rules") && !args.includes("--skip-git-repo-check"),
  );
  let prompt = "";
  for await (const chunk of process.stdin) prompt += chunk;
  assert.equal(prompt, "Review business logic");
  assert.ok(!args.includes(prompt));
  if (mode === "slow")
    await new Promise((resolve) => setTimeout(resolve, 60000));
  if (mode === "malformed") console.log("unexpected");
  else {
    console.log(
      JSON.stringify({
        type: "item.completed",
        item: {
          type: "agent_message",
          text: "Answer token=" + "fixture".repeat(5),
        },
      }),
    );
    if (mode === "failed") console.log(JSON.stringify({ type: "turn.failed" }));
    if (mode !== "incomplete")
      console.log(
        JSON.stringify({
          type: "turn.completed",
          usage: { input_tokens: 91, output_tokens: 22 },
        }),
      );
    if (mode === "next") console.log(JSON.stringify({ type: "turn.started" }));
    if (mode === "nonzero") process.exitCode = 7;
  }
}
