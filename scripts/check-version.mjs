#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  COMPAT_RUNTIME_VERSION,
  PRODUCT_ID,
  PRODUCT_VERSION,
} from "../version.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const readJson = (relativePath) =>
  JSON.parse(fs.readFileSync(path.join(root, relativePath), "utf8"));

let requestedTag = null;
for (let index = 2; index < process.argv.length; index += 1) {
  const flag = process.argv[index];
  if (flag !== "--tag") throw Error(`VERSION_ARGUMENT_UNKNOWN:${flag}`);
  if (requestedTag !== null) throw Error("VERSION_TAG_DUPLICATE");
  requestedTag = String(process.argv[++index] ?? "").trim();
  if (!requestedTag) throw Error("VERSION_TAG_REQUIRED");
}

const packageJson = readJson("package.json");
const packageLock = readJson("package-lock.json");
const compatPlugin = readJson(
  "release/compat-runtime/plugins/codex-work-platform/.codex-plugin/plugin.json",
);
const compatManifest = readJson(
  "release/compat-runtime/plugins/codex-work-platform/runtime/build-manifest.json",
);
const changelog = fs.readFileSync(path.join(root, "CHANGELOG.md"), "utf8");
const notices = fs
  .readFileSync(path.join(root, "THIRD_PARTY_NOTICES.md"), "utf8")
  .split(/\r?\n/)
  .filter((line) => line.startsWith("| `"))
  .map((line) =>
    line
      .split("|")
      .slice(1, 4)
      .map((v) => v.trim().replaceAll("`", "")),
  );
const dependencies = Object.entries(packageLock.packages).filter(([name]) =>
  name.startsWith("node_modules/"),
);

const checks = {
  notices:
    notices.length === dependencies.length &&
    dependencies.every(([name, record]) =>
      notices.some(
        ([lib, version, license]) =>
          lib === name.split("node_modules/").at(-1) &&
          version === record.version &&
          license === record.license,
      ),
    ),
  downloadExamples: [
    "README.md",
    "README.zh-CN.md",
    "docs/user-guide.md",
    "docs/managed.md",
    "docs/managed.zh-CN.md",
  ].every((file) => {
    const content = fs.readFileSync(path.join(root, file), "utf8");
    const versions = [
      ...content.matchAll(/codex-work-platform-v(\d+\.\d+\.\d+)/g),
    ];
    const linux =
      file === "README.md" ||
      file === "README.zh-CN.md" ||
      file === "docs/user-guide.md";
    return (
      versions.length > 0 &&
      versions.every((match) => match[1] === PRODUCT_VERSION) &&
      (!linux ||
        content.includes(
          `codex-work-platform-v${PRODUCT_VERSION}-linux-x64.tar.gz`,
        ))
    );
  }),
  managedLinks: [
    "managed/README.md",
    "docs/managed.md",
    "docs/managed.zh-CN.md",
  ].every((file) => {
    const content = fs.readFileSync(path.join(root, file), "utf8");
    const links = [
      ...content.matchAll(/\/(?:blob|releases\/tag)\/v(\d+\.\d+\.\d+)/g),
    ];
    return (
      links.length > 0 && links.every((match) => match[1] === PRODUCT_VERSION)
    );
  }),
  packageName: packageJson.name === PRODUCT_ID,
  packageVersion: packageJson.version === PRODUCT_VERSION,
  lockVersion:
    packageLock.version === PRODUCT_VERSION &&
    packageLock.packages?.[""]?.version === PRODUCT_VERSION,
  changelog: new RegExp(
    `^## \\[?${PRODUCT_VERSION.replaceAll(".", "\\.")}\\]?\\s+-`,
    "m",
  ).test(changelog),
  compatPlugin: compatPlugin.version === COMPAT_RUNTIME_VERSION,
  compatManifest: compatManifest.version === COMPAT_RUNTIME_VERSION,
  releaseTag: requestedTag === null || requestedTag === `v${PRODUCT_VERSION}`,
};

const failed = Object.entries(checks)
  .filter(([, ok]) => !ok)
  .map(([name]) => name);
if (failed.length) throw Error(`VERSION_CHECK_FAILED:${failed.join(",")}`);

process.stdout.write(
  `${JSON.stringify({ ok: true, product: PRODUCT_ID, version: PRODUCT_VERSION, compatRuntimeVersion: COMPAT_RUNTIME_VERSION, tag: requestedTag })}\n`,
);
