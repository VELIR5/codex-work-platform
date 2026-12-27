import { realpathSync, statSync, lstatSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  pathWithinRoot,
  sensitiveDirectory,
} from "../server/path-security.mjs";
import { sha256 } from "./audit.mjs";

export const roles = ["operator", "reviewer", "auditor"];
export const system = { id: "system", role: "system" };
export const admin = { id: "local-admin", role: "admin" };
export const anonymous = { id: "anonymous", role: "none" };
export function requireCondition(ok, code, status = 400) {
  if (!ok) throw Object.assign(Error(code), { publicCode: code, status });
}
export function identifier(value) {
  requireCondition(
    typeof value === "string" &&
      /^[a-z][a-z0-9._-]{1,47}$/.test(value) &&
      ![system.id, admin.id, anonymous.id].includes(value),
    "IDENTITY_INVALID",
  );
  return value;
}
export function text(value, max, code) {
  requireCondition(
    typeof value === "string" &&
      value.trim() &&
      !value.includes("\0") &&
      value.length <= max,
    code,
  );
  return value.trim();
}
export function keysOnly(input, keys) {
  requireCondition(
    input &&
      typeof input === "object" &&
      !Array.isArray(input) &&
      Object.keys(input).every((k) => keys.includes(k)),
    "FIELD_INVALID",
  );
}

export const defaultPolicy = {
  schema: 1,
  workspaceId: "",
  allowEdits: false,
  maxMinutes: 30,
  approvalMinutes: 30,
  sessionMinutes: 30,
  dailyRuns: 20,
  models: [],
};

export function validatePolicy(input) {
  keysOnly(input, Object.keys(defaultPolicy));
  requireCondition(
    input.schema === 1 && typeof input.allowEdits === "boolean",
    "POLICY_INVALID",
  );
  requireCondition(
    typeof input.workspaceId === "string" &&
      (/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(
        input.workspaceId,
      ) ||
        input.workspaceId === ""),
    "WORKSPACE_ID_INVALID",
  );
  for (const [key, max] of [
    ["maxMinutes", 240],
    ["approvalMinutes", 1440],
    ["sessionMinutes", 480],
    ["dailyRuns", 1000],
  ])
    requireCondition(
      Number.isSafeInteger(input[key]) && input[key] >= 1 && input[key] <= max,
      "POLICY_LIMIT_INVALID",
    );
  requireCondition(
    Array.isArray(input.models) &&
      input.models.length <= 32 &&
      input.models.every(
        (m) =>
          typeof m === "string" &&
          /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,79}$/.test(m) &&
          m !== "auto",
      ) &&
      new Set(input.models).size === input.models.length,
    "MODEL_LIST_INVALID",
  );
  const policy = Object.fromEntries(
    Object.keys(defaultPolicy).map((k) => [k, input[k]]),
  );
  return { ...policy, hash: sha256(JSON.stringify(policy)) };
}

// Bind each installation to a workspace outside the database and package.
export function directory(value) {
  requireCondition(
    typeof value === "string" && path.isAbsolute(value),
    "ABSOLUTE_DIRECTORY_REQUIRED",
  );
  const resolved = realpathSync.native(value);
  requireCondition(
    statSync(resolved).isDirectory() &&
      !lstatSync(value).isSymbolicLink() &&
      !sensitiveDirectory(resolved) &&
      !pathWithinRoot(realpathSync.native(os.homedir()), resolved) &&
      !resolved
        .split(/[\\/]/)
        .some((s) =>
          [".ssh", ".codex", ".aws", ".gnupg", "keychains"].includes(
            s.toLowerCase(),
          ),
        ),
    "DIRECTORY_NOT_ALLOWED",
  );
  return resolved;
}
export function separate(a, b) {
  requireCondition(
    !pathWithinRoot(a, b) && !pathWithinRoot(b, a),
    "DIRECTORIES_OVERLAP",
  );
}
export function projectDirectory(root, relative) {
  requireCondition(
    typeof relative === "string" &&
      relative.length <= 500 &&
      relative
        .split("/")
        .every(
          (segment) =>
            segment.length > 0 &&
            !/[<>:"\\|?*\x00-\x1f]/.test(segment) &&
            !/[. ]$/.test(segment) &&
            !segment.startsWith("."),
        ),
    "PROJECT_FOLDER_INVALID",
  );
  const target = path.join(root, relative);
  let real;
  try {
    real = directory(target);
  } catch {
    requireCondition(false, "PROJECT_FOLDER_UNAVAILABLE", 409);
  }
  requireCondition(
    pathWithinRoot(real, root) &&
      pathWithinRoot(target, real) &&
      pathWithinRoot(real, target),
    "PROJECT_FOLDER_INVALID",
  );
  return real;
}
export function validateJob(input, policy) {
  keysOnly(input, ["title", "prompt", "mode", "model", "minutes", "project"]);
  requireCondition(
    input.mode === "read-only" ||
      (input.mode === "workspace-write" && policy.allowEdits),
    "EDIT_POLICY_DENIED",
    403,
  );
  requireCondition(
    policy.models.length
      ? policy.models.includes(input.model)
      : input.model === "auto",
    "MODEL_POLICY_DENIED",
    403,
  );
  requireCondition(
    Number.isSafeInteger(input.minutes) &&
      input.minutes > 0 &&
      input.minutes <= policy.maxMinutes,
    "RUNTIME_POLICY_DENIED",
    403,
  );
  return {
    title: text(input.title, 160, "TITLE_REQUIRED"),
    prompt: text(input.prompt, 24000, "PROMPT_REQUIRED"),
    mode: input.mode,
    model: input.model,
    minutes: input.minutes,
    project: text(input.project, 36, "PROJECT_REQUIRED"),
  };
}
