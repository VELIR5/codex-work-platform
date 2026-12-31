import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PRODUCT_VERSION } from "../version.mjs";
import { inventory, verify } from "../managed/verify.mjs";
import { defaultPolicy } from "../managed/policy.mjs";
import { assertNarrowRoot } from "../installer/platform-common.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const sources = [
  "version.mjs",
  "LICENSE",
  "codex-adapter.mjs",
  "server/http.mjs",
  "server/path-security.mjs",
  "managed/audit.mjs",
  "managed/backup.mjs",
  "managed/cli.mjs",
  "managed/evidence.mjs",
  "managed/jobs.mjs",
  "managed/policy.mjs",
  "managed/report.mjs",
  "managed/runner.mjs",
  "managed/server.mjs",
  "managed/snapshot.mjs",
  "managed/store.mjs",
  "managed/verify.mjs",
  "managed/workspace.mjs",
  "managed/demo.mjs",
  "managed/web/index.html",
  "managed/web/app.js",
  "managed/web/audit-labels.mjs",
  "managed/web/styles.css",
  "docs/managed.md",
  "docs/managed.zh-CN.md",
  "docs/acceptance.md",
  "docs/pilot.zh-CN.md",
  "managed/NOTICE",
  "managed/README.md",
];
const json = (value) => JSON.stringify(value, null, 2) + "\n";
const product = "codex-work-platform-managed";

export function buildManaged(folder) {
  const target = assertNarrowRoot(path.resolve(folder), "managed-output");
  if (fs.existsSync(target)) {
    const verified = verify(target);
    if (!verified.ok) throw Error("BUILD_REFUSES_UNKNOWN_FOLDER");
  }
  const stage = target + ".building-" + process.pid;
  fs.mkdirSync(path.dirname(stage), { recursive: true });
  fs.mkdirSync(stage);
  const write = (relative, content) => {
    const file = path.join(stage, relative);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, content, { flag: "wx" });
  };
  for (const source of sources) {
    const file = path.join(root, source);
    if (!fs.lstatSync(file).isFile()) throw Error("MANAGED_SOURCE_INVALID");
    const text = fs.readFileSync(file, "utf8").replace(/\r\n?/g, "\n");
    const destination =
      source === "managed/NOTICE" || source === "managed/README.md"
        ? path.basename(source)
        : source;
    write(destination, text);
  }
  write("policy.example.json", json(defaultPolicy));
  const components = inventory(stage).map((item) => ({
    type: "file",
    "bom-ref": item.name,
    name: item.name,
    hashes: [{ alg: "SHA-256", content: item.sha256 }],
    licenses: [{ license: { id: "MIT" } }],
  }));
  const app = {
    type: "application",
    "bom-ref": product,
    name: product,
    version: PRODUCT_VERSION,
    licenses: [{ license: { id: "MIT" } }],
  };
  write(
    "sbom.cdx.json",
    json({
      bomFormat: "CycloneDX",
      specVersion: "1.6",
      version: 1,
      metadata: { component: app },
      components,
      dependencies: [
        { ref: product, dependsOn: components.map((c) => c["bom-ref"]) },
      ],
    }),
  );
  write(
    "managed-manifest.json",
    json({ product, version: PRODUCT_VERSION, files: inventory(stage) }),
  );
  const result = verify(stage);
  if (fs.existsSync(target)) {
    if (verify(target).sha256 === result.sha256) {
      fs.rmSync(stage, { recursive: true, force: true });
      return result;
    }
    const prior = target + ".previous-" + Date.now();
    fs.renameSync(target, prior);
    try {
      fs.renameSync(stage, target);
    } catch (error) {
      fs.renameSync(prior, target);
      throw error;
    }
  } else fs.renameSync(stage, target);
  return result;
}
if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const target = path.join(root, "output", product + "-" + PRODUCT_VERSION);
  console.log(JSON.stringify(buildManaged(target)));
}
