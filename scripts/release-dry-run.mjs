#!/usr/bin/env node
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import {
  mkdir,
  readFile,
  readdir,
  rm,
  stat,
  utimes,
  writeFile,
} from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";

const run = promisify(execFile);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const output = path.resolve(
  process.argv[2] ?? path.join(root, "build/release"),
);
const skill = path.join(output, "handoff-package");
const version = "0.1.0";
const epoch = new Date(0);

/**
 * List files recursively in stable order.
 *
 * @param {string} directory Directory.
 * @param {string} [prefix] Relative prefix.
 * @returns {Promise<string[]>} Relative paths.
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
 * Hash a file.
 *
 * @param {string} file File path.
 * @returns {Promise<string>} `sha256:` hash.
 */
async function hashFile(file) {
  return `sha256:${createHash("sha256")
    .update(await readFile(file))
    .digest("hex")}`;
}

/**
 * Pack the Skill tree with fixed mtimes and no gzip timestamp.
 *
 * @param {string} skillDir Skill root.
 * @param {string} target Tarball path.
 * @returns {Promise<void>} Resolves when written.
 */
async function pack(skillDir, target) {
  const files = await listFiles(skillDir);
  for (const relative of files) {
    await utimes(path.join(skillDir, relative), epoch, epoch);
  }
  const quoted = files
    .map((file) => `'${file.replaceAll("'", "'\\''")}'`)
    .join(" ");
  const command = `tar -cf - -C '${skillDir.replaceAll("'", "'\\''")}' ${quoted} | gzip -n > '${target.replaceAll("'", "'\\''")}'`;
  await run("sh", ["-c", command], {
    env: { ...process.env, COPYFILE_DISABLE: "1" },
  });
}

/**
 * Build the release dry-run artifacts.
 *
 * @returns {Promise<void>} Resolves when complete.
 */
async function main() {
  await rm(output, { recursive: true, force: true });
  await mkdir(output, { recursive: true });
  await run(
    process.execPath,
    [path.join(root, "scripts/build-skill.mjs"), skill],
    { cwd: root },
  );
  const tarball = path.join(output, `handoff-package-${version}.tar.gz`);
  await pack(skill, tarball);
  const files = await listFiles(skill);
  const entries = [];
  for (const relative of files) {
    const file = path.join(skill, relative);
    const metadata = await stat(file);
    entries.push({
      path: relative,
      size: metadata.size,
      sha256: await hashFile(file),
    });
  }
  const artifactHash = await hashFile(tarball);
  await writeFile(
    path.join(output, "SHA256SUMS"),
    `${artifactHash.slice("sha256:".length)}  ${path.basename(tarball)}\n`,
  );
  await writeFile(
    path.join(output, "SBOM.json"),
    JSON.stringify(
      {
        name: "handoff-package",
        version,
        format: "handoff-skill-tree/v1",
        license: "Apache-2.0",
        artifactSha256: artifactHash,
        files: entries,
      },
      null,
      2,
    ) + "\n",
  );
  await writeFile(
    path.join(output, "INSTALL.md"),
    `# handoff-package ${version}\n\nOffline installation:\n\n1. Verify \`SHA256SUMS\`.\n2. Extract \`${path.basename(tarball)}\`.\n3. Run \`node bin/handoff-package.mjs validate <package-dir>\`.\n\nNo DSH plugin, profile change, npm install, or network access is required.\n`,
  );
  process.stdout.write(`${artifactHash}\n`);
}

await main();
