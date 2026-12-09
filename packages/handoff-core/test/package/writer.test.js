import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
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
 * Build manifest metadata.
 *
 * @param {string} handoffId Handoff id.
 * @returns {Record<string, unknown>} Manifest metadata.
 */
const manifestBase = (handoffId) => ({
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

await test("writes an immutable package with COMMITTED last", async () => {
  const directory = path.join(
    await mkdtemp(path.join(tmpdir(), "handoff-test-")),
    "handoff",
  );
  const content = await read("content/valid-01.json");
  const evidence = await read("evidence/valid-01.json");
  const result = await writePackage({
    directory,
    content,
    evidence,
    manifest: manifestBase(content.handoffId),
    validator: createSchemaValidator(schemaDir),
    createdAt: "2026-12-09T00:00:00Z",
  });
  assert.deepEqual(result.writeOrder, [
    "content.json",
    "evidence.json",
    "handoff.md",
    "manifest.json",
    "COMMITTED.json",
  ]);
  assert.match(result.packageHash, /^sha256:[0-9a-f]{64}$/);
  const verified = await verifyPackage(directory);
  assert.equal(verified.packageHash, result.packageHash);
  await rm(path.dirname(directory), { recursive: true, force: true });
});

await test("refuses an existing package directory and never overwrites", async () => {
  const directory = path.join(
    await mkdtemp(path.join(tmpdir(), "handoff-test-")),
    "handoff",
  );
  const content = await read("content/valid-01.json");
  const evidence = await read("evidence/valid-01.json");
  await writePackage({
    directory,
    content,
    evidence,
    manifest: manifestBase(content.handoffId),
    validator: createSchemaValidator(schemaDir),
  });
  await assert.rejects(
    () =>
      writePackage({
        directory,
        content,
        evidence,
        manifest: manifestBase(content.handoffId),
        validator: createSchemaValidator(schemaDir),
      }),
    { code: "PACKAGE_CONFLICT" },
  );
  await rm(path.dirname(directory), { recursive: true, force: true });
});

await test("tampering after commit fails verification", async () => {
  const directory = path.join(
    await mkdtemp(path.join(tmpdir(), "handoff-test-")),
    "handoff",
  );
  const content = await read("content/valid-01.json");
  const evidence = await read("evidence/valid-01.json");
  await writePackage({
    directory,
    content,
    evidence,
    manifest: manifestBase(content.handoffId),
    validator: createSchemaValidator(schemaDir),
  });
  await writeFile(path.join(directory, "handoff.md"), "tampered\n", {
    flag: "a",
  });
  await assert.rejects(() => verifyPackage(directory), {
    code: "PACKAGE_HASH_MISMATCH",
  });
  await rm(path.dirname(directory), { recursive: true, force: true });
});

await test("rejects mismatched handoff ids before writing", async () => {
  const directory = path.join(
    await mkdtemp(path.join(tmpdir(), "handoff-test-")),
    "handoff",
  );
  const content = await read("content/valid-01.json");
  const evidence = await read("evidence/valid-01.json");
  const manifest = manifestBase(content.handoffId);
  manifest.handoffId = "00000000-0000-4000-8000-000000000000";
  await assert.rejects(
    () =>
      writePackage({
        directory,
        content,
        evidence,
        manifest,
        validator: createSchemaValidator(schemaDir),
      }),
    { code: "PACKAGE_INVALID" },
  );
  await rm(path.dirname(directory), { recursive: true, force: true });
});

await test("rejects non-canonical package bytes on verify", async () => {
  const directory = path.join(
    await mkdtemp(path.join(tmpdir(), "handoff-test-")),
    "handoff",
  );
  const content = await read("content/valid-01.json");
  const evidence = await read("evidence/valid-01.json");
  await writePackage({
    directory,
    content,
    evidence,
    manifest: manifestBase(content.handoffId),
    validator: createSchemaValidator(schemaDir),
  });
  await writeFile(
    path.join(directory, "content.json"),
    `${JSON.stringify(content, null, 2)}\n`,
  );
  await assert.rejects(() => verifyPackage(directory), {
    code: "PACKAGE_INVALID",
  });
  await rm(path.dirname(directory), { recursive: true, force: true });
});

await test("missing package hash artifact fails closed", async () => {
  const { packageHash } = await import("../../src/canonical/index.js");
  assert.throws(() => packageHash({}), { code: "CANONICALIZATION_FAILED" });
});

await test("tampered committed identity fails verification", async () => {
  const directory = path.join(
    await mkdtemp(path.join(tmpdir(), "handoff-test-")),
    "handoff",
  );
  const content = await read("content/valid-01.json");
  const evidence = await read("evidence/valid-01.json");
  await writePackage({
    directory,
    content,
    evidence,
    manifest: manifestBase(content.handoffId),
    validator: createSchemaValidator(schemaDir),
  });
  const committedPath = path.join(directory, "COMMITTED.json");
  const committed = JSON.parse(await readFile(committedPath, "utf8"));
  committed.manifestSha256 = `sha256:${"0".repeat(64)}`;
  await writeFile(committedPath, JSON.stringify(committed));
  await assert.rejects(() => verifyPackage(directory), {
    code: "PACKAGE_HASH_MISMATCH",
  });
  await rm(path.dirname(directory), { recursive: true, force: true });
});

await test("creates a missing parent directory", async () => {
  const parent = await mkdtemp(path.join(tmpdir(), "handoff-parent-"));
  const directory = path.join(parent, "nested", "handoff");
  const content = await read("content/valid-01.json");
  const evidence = await read("evidence/valid-01.json");
  const result = await writePackage({
    directory,
    content,
    evidence,
    manifest: manifestBase(content.handoffId),
    validator: createSchemaValidator(schemaDir),
  });
  assert.equal(result.writeOrder.at(-1), "COMMITTED.json");
  await rm(parent, { recursive: true, force: true });
});
