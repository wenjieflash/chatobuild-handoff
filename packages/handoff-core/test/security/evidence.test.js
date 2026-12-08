import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { assertEvidenceDigests } from "../../src/evidence/index.js";

/**
 * Read an evidence fixture.
 *
 * @param {string} name File name.
 * @returns {unknown} Parsed fixture.
 */
const read = (name) =>
  JSON.parse(
    readFileSync(
      new URL(`../../../../test-vectors/evidence/${name}`, import.meta.url),
      "utf8",
    ),
  );

await test("accepts valid quote digests", () => {
  assert.doesNotThrow(() =>
    assertEvidenceDigests(
      /** @type {{ evidence: Array<{ id: string, quote: string, quoteSha256: string }> }} */ (
        read("valid-01.json")
      ),
    ),
  );
});

await test("rejects a mismatched quote digest", () => {
  const evidence =
    /** @type {{ evidence: Array<{ id: string, quote: string, quoteSha256: string }> }} */ (
      read("valid-01.json")
    );
  const [first] = evidence.evidence;
  assert.ok(first);
  first.quoteSha256 = `sha256:${"0".repeat(64)}`;
  assert.throws(() => assertEvidenceDigests(evidence), {
    code: "EVIDENCE_INVALID",
  });
});
