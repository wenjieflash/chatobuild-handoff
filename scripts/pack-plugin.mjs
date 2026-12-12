#!/usr/bin/env node
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import {
  cp,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";

const run = promisify(execFile);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const source = path.resolve(
  process.argv[3] ?? path.join(root, "packages/dsh-handoff"),
);
const output = path.resolve(process.argv[2] ?? path.join(root, "build/plugin"));
const manifest = JSON.parse(
  await readFile(path.join(source, "package.json"), "utf8"),
);
const tarball = path.join(output, `dsh-handoff-${manifest.version}.tar.gz`);

/**
 * List files recursively in stable order.
 *
 * @param {string} directory Directory.
 * @param {string} [prefix] Prefix.
 * @returns {Promise<string[]>} Paths.
 */
async function listFiles(directory, prefix = "") {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = [];
  for (const entry of entries.sort((left, right) =>
    left.name.localeCompare(right.name),
  )) {
    const relative = path.join(prefix, entry.name);
    if (entry.isDirectory()) {
      files.push(
        ...(await listFiles(path.join(directory, entry.name), relative)),
      );
    } else {
      files.push(relative);
    }
  }
  return files;
}

/**
 * Hash one file.
 *
 * @param {string} file File.
 * @returns {Promise<string>} Hex digest.
 */
async function hashFile(file) {
  return createHash("sha256")
    .update(await readFile(file))
    .digest("hex");
}

/**
 * Copy one manifest entry, expanding a simple `*.ext` glob.
 *
 * @param {string} entry Manifest entry.
 * @param {string} staging Staging root.
 * @returns {Promise<void>} Resolves after copy.
 */
async function copyEntry(entry, staging) {
  if (entry.startsWith("*.")) {
    const suffix = entry.slice(1);
    for (const file of await readdir(source)) {
      if (file.endsWith(suffix)) {
        await cp(path.join(source, file), path.join(staging, file));
      }
    }
    return;
  }
  await cp(path.join(source, entry), path.join(staging, entry), {
    recursive: true,
  });
}

/**
 * Build the deterministic plugin package.
 *
 * @returns {Promise<void>} Resolves when complete.
 */
async function main() {
  const stagingRoot = await mkdtemp(path.join(tmpdir(), "dsh-handoff-pack-"));
  const staging = path.join(stagingRoot, "package");
  try {
    await mkdir(staging, { recursive: true });
    await copyEntry("package.json", staging);
    for (const entry of manifest.files) {
      await copyEntry(entry, staging);
    }
    await rm(output, { recursive: true, force: true });
    await mkdir(output, { recursive: true });
    await run(
      "python3",
      [path.join(root, "scripts/make-tar.py"), stagingRoot, tarball],
      { env: { ...process.env, COPYFILE_DISABLE: "1" } },
    );
    const files = [];
    for (const relative of await listFiles(staging)) {
      files.push({
        path: relative,
        size: (await stat(path.join(staging, relative))).size,
        sha256: await hashFile(path.join(staging, relative)),
      });
    }
    const artifactHash = await hashFile(tarball);
    await writeFile(
      path.join(output, "SHA256SUMS"),
      `${artifactHash}  ${path.basename(tarball)}\n`,
    );
    let sourceCommit = "unknown";
    try {
      const { stdout } = await run("git", ["rev-parse", "HEAD"], { cwd: root });
      sourceCommit = stdout.trim();
    } catch {
      // A source archive without git still produces a valid artifact.
    }
    await writeFile(
      path.join(output, "PROVENANCE.json"),
      `${JSON.stringify({ name: manifest.name, version: manifest.version, sourceCommit, builder: "scripts/pack-plugin.mjs", artifactSha256: artifactHash }, null, 2)}\n`,
    );
    await writeFile(
      path.join(output, "SBOM.json"),
      `${JSON.stringify({ name: manifest.name, version: manifest.version, format: "dsh-plugin-tree/v1", license: manifest.license ?? "Apache-2.0", repository: manifest.repository?.url ?? null, dependencies: manifest.dependencies ?? {}, artifactSha256: artifactHash, files }, null, 2)}\n`,
    );
    process.stdout.write(`${artifactHash}\n`);
  } finally {
    await rm(stagingRoot, { recursive: true, force: true });
  }
}

await main();
