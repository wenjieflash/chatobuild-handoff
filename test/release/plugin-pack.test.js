import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";

const root = process.cwd();
const script = path.join(root, "scripts", "pack-plugin.mjs");

const pack = (/** @type {string} */ directory) => {
  const result = spawnSync(process.execPath, [script, directory], {
    cwd: root,
    encoding: "utf8",
  });
  assert.equal(result.status, 0, result.stderr);
  return result.stdout.trim();
};

await test("plugin package is deterministic and includes runtime modules", async () => {
  const a = await mkdtemp(path.join(tmpdir(), "plugin-pack-a-"));
  const b = await mkdtemp(path.join(tmpdir(), "plugin-pack-b-"));
  try {
    const first = pack(a);
    const second = pack(b);
    assert.equal(first, second);
    const sbom = JSON.parse(await readFile(path.join(a, "SBOM.json"), "utf8"));
    const paths = sbom.files.map(
      (/** @type {{ path: string }} */ file) => file.path,
    );
    assert.ok(paths.includes("continue-flow.js"));
    assert.ok(paths.includes("journal/index.js"));
    assert.ok(paths.includes("client.js"));
    assert.ok(paths.includes("vendor/handoff-core/src/canonical/index.js"));
    assert.ok(paths.includes("vendor/protocol/v1/content.schema.json"));
    assert.equal(sbom.dependencies.ajv, "^8.20.0");
    assert.equal(sbom.license, "Apache-2.0");
    const provenance = JSON.parse(
      await readFile(path.join(a, "PROVENANCE.json"), "utf8"),
    );
    assert.equal(provenance.artifactSha256, first);
    assert.equal(provenance.builder, "scripts/pack-plugin.mjs");
    assert.ok(
      !paths.some((/** @type {string} */ file) => file.startsWith("test/")),
    );
    const tar = spawnSync(
      "tar",
      ["-tzf", path.join(a, `dsh-handoff-${sbom.version}.tar.gz`)],
      { encoding: "utf8" },
    );
    assert.equal(tar.status, 0);
    assert.match(tar.stdout, /^package\/index\.js$/m);
    assert.match(tar.stdout, /^package\/state\/index\.js$/m);
    assert.match(tar.stdout, /^package\/journal\/index\.js$/m);
  } finally {
    await rm(a, { recursive: true, force: true });
    await rm(b, { recursive: true, force: true });
  }
});
