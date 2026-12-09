#!/usr/bin/env node
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";

const run = promisify(execFile);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const version = process.argv[2] ?? "v0.1.0";
const reportPath = path.join(root, "build/release-audit/report.json");
const docPath = path.join(root, "docs/verification/g4p-auto.md");

/**
 * Hash bytes as a protocol hash.
 *
 * @param {Uint8Array} bytes Input.
 * @returns {string} `sha256:` hash.
 */
function digest(bytes) {
  return `sha256:${createHash("sha256").update(bytes).digest("hex")}`;
}

/**
 * Download one public Release asset with the GitHub CLI.
 *
 * @param {string} name Asset name.
 * @param {string} directory Download directory.
 * @returns {Promise<{ path: string, bytes: Uint8Array, hash: string }>} Asset.
 */
async function download(name, directory) {
  const gh = process.env.GH_BIN ?? "gh";
  await run(gh, [
    "release",
    "download",
    version,
    "--pattern",
    name,
    "--dir",
    directory,
    "--clobber",
  ]);
  const bytes = await readFile(path.join(directory, name));
  return { path: path.join(directory, name), bytes, hash: digest(bytes) };
}

/**
 * Parse SHA256SUMS.
 *
 * @param {string} text File text.
 * @returns {Map<string, string>} Name-to-digest map.
 */
function parseSums(text) {
  const result = new Map();
  for (const line of text.trim().split("\n")) {
    const [hash, name] = line.trim().split(/\s+/, 2);
    if (hash !== undefined && name !== undefined) {
      result.set(name, `sha256:${hash}`);
    }
  }
  return result;
}

/**
 * Scan one runtime file.
 *
 * @param {string} file File path.
 * @param {string[]} violations Accumulator.
 * @returns {Promise<void>} Resolves after scanning.
 */
async function scanFile(file, violations) {
  if (!file.endsWith(".mjs") && !file.endsWith(".js")) {
    return;
  }
  const text = await readFile(file, "utf8");
  if (text.includes("packages/handoff-core")) {
    violations.push(`${file}: monorepo path`);
  }
  if (/\bfetch\s*\(|\bhttps?:\/\//.test(text)) {
    violations.push(`${file}: network reference`);
  }
}

/**
 * Scan the extracted Skill for monorepo or network dependencies.
 *
 * @param {string} directory Skill root.
 * @returns {Promise<string[]>} Violations.
 */
async function scanPortability(directory) {
  const { readdir } = await import("node:fs/promises");
  /** @type {string[]} */
  const violations = [];
  const stack = [path.join(directory, "bin"), path.join(directory, "lib")];
  while (stack.length > 0) {
    const current = stack.pop();
    if (current === undefined) {
      continue;
    }
    for (const entry of await readdir(current, { withFileTypes: true })) {
      const file = path.join(current, entry.name);
      if (entry.isDirectory()) {
        stack.push(file);
      } else {
        await scanFile(file, violations);
      }
    }
  }
  return violations;
}

/**
 * Run the release audit.
 *
 * @returns {Promise<void>} Resolves when evidence is written.
 */
async function main() {
  const scratch = await mkdtemp(path.join(tmpdir(), "handoff-release-audit-"));
  const assets = await Promise.all(
    [
      "handoff-package-0.1.0.tar.gz",
      "SHA256SUMS",
      "SBOM.json",
      "INSTALL.md",
    ].map((name) => download(name, scratch)),
  );
  const byName = new Map(
    assets.map((asset) => [path.basename(asset.path), asset]),
  );
  const tarball = byName.get("handoff-package-0.1.0.tar.gz");
  const sums = parseSums(
    await readFile(byName.get("SHA256SUMS")?.path ?? "", "utf8"),
  );
  const sbom = JSON.parse(
    await readFile(byName.get("SBOM.json")?.path ?? "", "utf8"),
  );
  if (tarball === undefined) {
    throw new Error("missing tarball");
  }
  if (sums.get("handoff-package-0.1.0.tar.gz") !== tarball.hash) {
    throw new Error("SHA256SUMS mismatch");
  }
  if (sbom.artifactSha256 !== tarball.hash) {
    throw new Error("SBOM artifact hash mismatch");
  }
  const skill = path.join(scratch, "skill");
  await mkdir(skill);
  await run("tar", ["-xzf", tarball.path, "-C", skill]);
  const packageDir = path.join(scratch, "package");
  const author = await run(process.execPath, [
    path.join(skill, "bin/handoff-package.mjs"),
    "author",
    "--content",
    path.join(skill, "examples/content.json"),
    "--evidence",
    path.join(skill, "examples/evidence.json"),
    "--manifest",
    path.join(skill, "examples/manifest.json"),
    "--out",
    packageDir,
  ]);
  const validate = await run(process.execPath, [
    path.join(skill, "bin/handoff-package.mjs"),
    "validate",
    packageDir,
  ]);
  const violations = await scanPortability(skill);
  if (violations.length > 0) {
    throw new Error(`portability violations: ${violations.join("; ")}`);
  }
  const result = {
    version,
    releaseUrl: `https://github.com/wenjieflash/chatobuild-handoff/releases/tag/${version}`,
    tarballSha256: tarball.hash,
    sbomSha256: byName.get("SBOM.json")?.hash,
    checksumsValid: true,
    authorWriteOrder: JSON.parse(author.stdout).writeOrder,
    validated:
      JSON.parse(validate.stdout).packageHash ===
      JSON.parse(author.stdout).packageHash,
    monorepoImports: 0,
    networkReferences: 0,
  };
  await mkdir(path.dirname(reportPath), { recursive: true });
  await writeFile(reportPath, `${JSON.stringify(result, null, 2)}\n`);
  await writeFile(
    docPath,
    `# G4P Automated Audit\n\nStatus: automated evidence only; not a human G4P approval.\n\n- Release: ${result.releaseUrl}\n- Tarball: \`${result.tarballSha256}\`\n- SBOM: \`${result.sbomSha256}\`\n- SHA256SUMS: valid\n- Clean extraction: valid\n- Offline author write order: \`${result.authorWriteOrder.join(" → ")}\`\n- Offline validate: ${result.validated ? "pass" : "fail"}\n- Monorepo imports: ${result.monorepoImports}\n- Network references in runtime: ${result.networkReferences}\n\nThis file is generated by \`scripts/verify-release.mjs\`; it does not replace the human G4P review.\n`,
  );
  process.stdout.write(`${JSON.stringify(result)}\n`);
  await rm(scratch, { recursive: true, force: true });
}

await main();
