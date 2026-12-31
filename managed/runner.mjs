import { spawn } from "node:child_process";
import path from "node:path";
import readline from "node:readline";
import {
  locateCodex,
  redactSecrets,
  signedInWithChatGpt,
} from "../codex-adapter.mjs";
import { requireCondition } from "./policy.mjs";

export function runnerEnvironment(env) {
  const safe = {};
  for (const [key, value] of Object.entries(env)) {
    if (
      /^(path|pathext|systemroot|windir|comspec|temp|tmp|tmpdir|home|homedrive|homepath|userprofile|appdata|localappdata|programfiles|programdata|lang|lc_all|username|user|logname|xdg_runtime_dir|dbus_session_bus_address|codex_home|ssl_cert_file|ssl_cert_dir|https_proxy|http_proxy|no_proxy)$/i.test(
        key,
      )
    )
      safe[key] = value;
  }
  return safe;
}

function stop(child) {
  if (!child.pid || child.exitCode !== null || child.signalCode !== null)
    return;
  if (process.platform === "win32") {
    const killer = spawn(
      path.join(process.env.SystemRoot, "System32", "taskkill.exe"),
      ["/pid", String(child.pid), "/t", "/f"],
      { windowsHide: true, stdio: "ignore" },
    );
    killer.on("error", () => child.kill());
    killer.on("close", (code) => {
      if (code) child.kill();
    });
  } else {
    try {
      process.kill(-child.pid, "SIGKILL");
    } catch {
      child.kill("SIGKILL");
    }
  }
}

async function execute(
  launcher,
  args,
  { cwd, env, timeout, signal, input = "", onLine },
) {
  signal?.throwIfAborted();
  const child = spawn(launcher.command, [...launcher.prefix, ...args], {
    cwd,
    env,
    windowsHide: true,
    stdio: ["pipe", "pipe", "pipe"],
    detached: process.platform !== "win32",
  });
  let failure = null,
    output = "",
    bytes = 0;
  const fail = (code) => {
    if (failure) return;
    failure = code;
    stop(child);
  };
  const cancel = () => fail("CANCELLED");
  const timer = setTimeout(() => fail("TIMEOUT"), timeout);
  signal?.addEventListener("abort", cancel, { once: true });
  const closed = new Promise((resolve) => {
    child.on("error", () => fail("CLI_UNAVAILABLE"));
    child.on("close", (code) => resolve(code));
  });
  child.stdin.on("error", () => fail("CLI_INPUT_FAILED"));
  child.stdin.end(input);
  child.stdout.on("data", (chunk) => {
    bytes += chunk.length;
    if (bytes > 16 * 1024 * 1024) fail("OUTPUT_LIMIT");
  });
  child.stderr.on("data", (chunk) => {
    if (!onLine && output.length < 65536)
      output += chunk.toString().slice(0, 65536);
  });
  const lines = readline.createInterface({
    input: child.stdout,
    crlfDelay: Infinity,
  });
  lines.on("line", (line) => {
    if (failure) return;
    if (!onLine) {
      if (output.length < 65536) output += line + "\n";
      return;
    }
    if (!line.trim()) return;
    try {
      onLine(JSON.parse(line));
    } catch {
      fail("CLI_PROTOCOL_INVALID");
    }
  });
  const code = await closed;
  clearTimeout(timer);
  signal?.removeEventListener("abort", cancel);
  requireCondition(!failure, failure, 503);
  requireCondition(code === 0, "CLI_EXIT_FAILED", 503);
  return output;
}

export function executionArgs(mode, workspaceId) {
  requireCondition(
    ["read-only", "workspace-write"].includes(mode),
    "MODE_INVALID",
  );
  const access = mode === "read-only" ? "read" : "write";
  const profile =
    'permissions.cwp-managed={filesystem={":minimal"="read",":workspace_roots"={"."="' +
    access +
    '",".git"="read",".codex"="deny",".agents"="deny"}},network={enabled=false}}';
  const options = [
    'model_provider="openai"',
    'forced_login_method="chatgpt"',
    "forced_chatgpt_workspace_id=" + JSON.stringify(workspaceId),
    'web_search="disabled"',
    'default_permissions="cwp-managed"',
    profile,
    "features.apps=false",
    "features.plugins=false",
    "features.computer_use=false",
    "features.browser_use=false",
    "features.in_app_browser=false",
    "features.multi_agent=false",
    "features.multi_agent_v2=false",
    "agents.enabled=false",
  ];
  return options.flatMap((value) => ["-c", value]);
}

export function managedRunner({
  command = "codex",
  env = process.env,
  resolveLauncher = locateCodex,
} = {}) {
  const childEnv = runnerEnvironment(env);
  async function inspect(cwd, signal) {
    const launcher = await resolveLauncher(command, spawn);
    requireCondition(
      path.isAbsolute(launcher.command) &&
        !/\.(bat|cmd|ps1)$|(?:^|[\\/])cmd\.exe$/i.test(launcher.command),
      "CLI_NATIVE_OR_NPM_REQUIRED",
      503,
    );
    const check = (args) =>
      execute(launcher, args, {
        cwd: path.dirname(launcher.command),
        env: childEnv,
        timeout: 10000,
        signal,
      });
    const version = await check(["--version"]);
    const help = await check(["exec", "--help"]);
    requireCondition(
      ["--json", "--ephemeral", "--ignore-user-config", "--sandbox"].every(
        (arg) => help.includes(arg),
      ),
      "CLI_UPDATE_REQUIRED",
      503,
    );
    const login = await check(["login", "status"]);
    requireCondition(signedInWithChatGpt(login), "CHATGPT_LOGIN_REQUIRED", 503);
    const parsed = version.match(/codex-cli (\d+)\.(\d+)\.(\d+)/);
    requireCondition(
      parsed && (Number(parsed[1]) > 0 || Number(parsed[2]) >= 180),
      "CLI_UPDATE_REQUIRED",
      503,
    );
    return { launcher, version: parsed[0].slice(10) };
  }
  return {
    async check(cwd) {
      const { version } = await inspect(cwd);
      return { version, authenticated: true };
    },
    async run(job, cwd, policy, signal, onStart) {
      requireCondition(policy.workspaceId, "WORKSPACE_BINDING_REQUIRED", 403);
      const { launcher } = await inspect(cwd, signal);
      const args = [
        ...executionArgs(job.mode, policy.workspaceId),
        "--ask-for-approval",
        "never",
        "--cd",
        cwd,
        ...(job.model === "auto" ? [] : ["--model", job.model]),
        "exec",
        "--json",
        "--ephemeral",
        "--ignore-user-config",
        "--color",
        "never",
        "-",
      ];
      let complete = false,
        failed = false,
        answer = "",
        usage = null,
        truncated = false;
      onStart();
      await execute(launcher, args, {
        cwd,
        env: childEnv,
        signal,
        timeout: job.minutes * 60000,
        input: job.prompt,
        onLine: (event) => {
          if (!event || typeof event.type !== "string")
            throw Error("CLI_PROTOCOL_INVALID");
          if (event.type === "turn.started") {
            complete = false;
            answer = "";
            usage = null;
            truncated = false;
          }
          if (event.type === "turn.failed") failed = true;
          if (
            event.type === "item.completed" &&
            event.item?.type === "agent_message"
          ) {
            if (complete || typeof event.item.text !== "string")
              throw Error("CLI_PROTOCOL_INVALID");
            const text = redactSecrets(event.item.text);
            truncated = text.length > 32000;
            answer = text.slice(0, 32000);
          }
          if (event.type === "turn.completed") {
            if (complete) throw Error("CLI_PROTOCOL_INVALID");
            complete = true;
            if (
              Number.isSafeInteger(event.usage?.input_tokens) &&
              Number.isSafeInteger(event.usage?.output_tokens) &&
              event.usage.input_tokens >= 0 &&
              event.usage.output_tokens >= 0
            )
              usage = {
                input: event.usage.input_tokens,
                output: event.usage.output_tokens,
              };
          }
        },
      });
      requireCondition(
        complete && !failed && answer.trim(),
        "CLI_INCOMPLETE",
        503,
      );
      return { answer, usage, truncated };
    },
  };
}
