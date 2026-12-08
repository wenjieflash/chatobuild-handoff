import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { createSchemaValidator } from "../../src/protocol/index.js";
import { writePackage, verifyPackage } from "../../src/package/index.js";

const root = new URL("../../../../", import.meta.url);
/**
 * Read a fixture.
 *
 * @param {string} name Fixture path.
 * @returns {Promise<Record<string, any>>} Fixture.
 */
const read = async (name) =>
  JSON.parse(await readFile(new URL(`test-vectors/${name}`, root), "utf8"));
const schemaDir = fileURLToPath(new URL("protocol/v1/", root));

/**
 * Build a manifest for a fixture.
 *
 * @param {string} handoffId Handoff id.
 * @returns {Record<string, unknown>} Manifest metadata.
 */
const manifest = (handoffId) => ({
  formatVersion: 1,
  handoffId,
  createdAt: "2026-12-09T00:00:00Z",
  producer: { name: "@chatobuild/handoff-core", version: "0.0.0" },
  source: {
    capturedAt: "2026-12-09T00:00:00Z",
    fingerprint: {
      algorithm: "jcs-sha256-v1",
      value: `sha256:${"1".repeat(64)}`,
    },
    input: { algorithm: "jcs-sha256-v1", value: `sha256:${"2".repeat(64)}` },
  },
  workspace: { rootDisplay: ".", git: { commit: null, dirty: null } },
  privacy: {
    inputRedaction: { version: 1, findings: 0 },
    outputRedaction: { version: 1, findings: 0 },
  },
  validationProfile: "L0-structural",
});

await test("valid package round-trips from disk", async () => {
  const directory = path.join(
    await mkdtemp(path.join(tmpdir(), "handoff-e2e-")),
    "handoff",
  );
  const content = await read("content/valid-01.json");
  const evidence = await read("evidence/valid-01.json");
  const written = await writePackage({
    directory,
    content,
    evidence,
    manifest: manifest(content.handoffId),
    validator: createSchemaValidator(schemaDir),
    createdAt: "2026-12-09T00:00:00Z",
  });
  const verified = await verifyPackage(directory);
  assert.equal(verified.packageHash, written.packageHash);
  const handoff = await readFile(path.join(directory, "handoff.md"), "utf8");
  assert.equal((handoff.match(/^## /gm) ?? []).length, 6);
  await rm(path.dirname(directory), { recursive: true, force: true });
});
