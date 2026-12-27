import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PRODUCT_VERSION } from "../version.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const digest = (bytes) => createHash("sha256").update(bytes).digest("hex");

export function inventory(base) {
  const files = [];
  function visit(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        visit(full);
        continue;
      }
      if (!entry.isFile()) throw Error("PACKAGE_FILE_TYPE_INVALID");
      const name = path.relative(base, full).split(path.sep).join("/");
      if (name === "managed-manifest.json") continue;
      const data = fs.readFileSync(full);
      files.push({ name, bytes: data.length, sha256: digest(data) });
    }
  }
  visit(base);
  return files.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
}
export function verify(base = root) {
  const file = path.join(base, "managed-manifest.json");
  if (!fs.lstatSync(file).isFile()) throw Error("MANIFEST_REQUIRED");
  const bytes = fs.readFileSync(file);
  const manifest = JSON.parse(bytes);
  if (
    manifest.version !== PRODUCT_VERSION ||
    manifest.product !== "codex-work-platform-managed" ||
    !manifest.files.length ||
    JSON.stringify(inventory(base)) !== JSON.stringify(manifest.files)
  )
    throw Error("MANAGED_PACKAGE_INVALID");
  return {
    ok: true,
    version: manifest.version,
    files: manifest.files.length,
    sha256: digest(bytes),
  };
}
if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  console.log(JSON.stringify(verify()));
}
