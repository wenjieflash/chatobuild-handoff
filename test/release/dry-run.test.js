import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";

const run = promisify(execFile);
const root = fileURLToPath(new URL("../../", import.meta.url));

/**
 * Build release artifacts into a fresh directory.
 *
 * @returns {Promise<{ dir: string, hash: string }>} Output.
 */
async function release() {
  const dir = await mkdtemp(path.join(tmpdir(), "handoff-release-"));
  const result = await run(
    process.execPath,
    [path.join(root, "scripts/release-dry-run.mjs"), dir],
    { cwd: root },
  );
  return { dir, hash: result.stdout.trim() };
}

await test("release tarball is reproducible and installable offline", async () => {
  const first = await release();
  const second = await release();
  assert.equal(first.hash, second.hash);
  const sums = await readFile(path.join(first.dir, "SHA256SUMS"), "utf8");
  assert.match(sums, new RegExp(first.hash.slice("sha256:".length)));
  const sbom =
    /** @type {{ artifactSha256: string, files: Array<{ path: string }> }} */ (
      JSON.parse(await readFile(path.join(first.dir, "SBOM.json"), "utf8"))
    );
  assert.equal(sbom.artifactSha256, first.hash);
  assert.equal(
    sbom.files.some((entry) => entry.path === "bin/handoff-package.mjs"),
    true,
  );
  const extracted = path.join(first.dir, "installed");
  await run("mkdir", ["-p", extracted]);
  await run("tar", [
    "-xzf",
    path.join(first.dir, "handoff-package-0.1.0.tar.gz"),
    "-C",
    extracted,
  ]);
  const cli = path.join(extracted, "bin/handoff-package.mjs");
  const pkg = path.join(first.dir, "package");
  await run(process.execPath, [
    cli,
    "author",
    "--content",
    path.join(extracted, "examples/content.json"),
    "--evidence",
    path.join(extracted, "examples/evidence.json"),
    "--manifest",
    path.join(extracted, "examples/manifest.json"),
    "--out",
    pkg,
  ]);
  const validated = await run(process.execPath, [cli, "validate", pkg]);
  assert.match(validated.stdout, /"packageHash"/);
  assert.match(
    await readFile(path.join(first.dir, "INSTALL.md"), "utf8"),
    /No DSH plugin/,
  );
  await rm(first.dir, { recursive: true, force: true });
  await rm(second.dir, { recursive: true, force: true });
});
