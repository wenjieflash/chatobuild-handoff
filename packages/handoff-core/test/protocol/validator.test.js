import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import test from "node:test";
import {
  assertValidPackage,
  createSchemaValidator,
} from "../../src/protocol/index.js";

const root = new URL("../../../../", import.meta.url);
const vectorDir = new URL("test-vectors/", root);
const index = JSON.parse(
  readFileSync(new URL("index.json", vectorDir), "utf8"),
);
const schemaDir = new URL("protocol/v1/", root);
/**
 * Read a JSON fixture.
 *
 * @param {string} relative Relative vector path.
 * @returns {unknown} Parsed fixture.
 */
const read = (relative) =>
  JSON.parse(readFileSync(new URL(relative, vectorDir), "utf8"));

await test("all indexed schema vectors have the expected result", () => {
  const validator = createSchemaValidator(fileURLToPath(schemaDir));
  for (const vector of index.vectors) {
    if (vector.kind !== "schema") {
      continue;
    }
    const result = validator.validate(vector.schema, read(vector.file));
    assert.equal(result.valid, vector.expect === "pass", vector.id);
  }
});

await test("valid package documents pass cross-record validation", () => {
  const validator = createSchemaValidator(schemaDir);
  assert.doesNotThrow(() =>
    assertValidPackage(validator, {
      content: read("content/valid-01.json"),
      evidence: read("evidence/valid-01.json"),
    }),
  );
});

await test("missing evidence reference fails closed", () => {
  const validator = createSchemaValidator(schemaDir);
  const content =
    /** @type {{ claims: Array<{ id: string, evidenceIds: string[] }> }} */ (
      read("content/valid-01.json")
    );
  const [first] = content.claims;
  assert.ok(first);
  first.evidenceIds = ["ev-does-not-exist"];
  assert.throws(
    () =>
      assertValidPackage(validator, {
        content,
        evidence: read("evidence/valid-01.json"),
      }),
    (error) =>
      /** @type {{ code?: string }} */ (error).code === "PACKAGE_INVALID",
  );
});

await test("duplicate claim id fails closed", () => {
  const validator = createSchemaValidator(schemaDir);
  const content =
    /** @type {{ claims: Array<{ id: string, evidenceIds: string[] }> }} */ (
      read("content/valid-01.json")
    );
  const [first, second] = content.claims;
  assert.ok(first);
  assert.ok(second);
  second.id = first.id;
  assert.throws(
    () =>
      assertValidPackage(validator, {
        content,
        evidence: read("evidence/valid-01.json"),
      }),
    (error) =>
      /** @type {{ code?: string }} */ (error).code === "PACKAGE_INVALID",
  );
});

await test("unknown schema kind fails closed", () => {
  const validator = createSchemaValidator(schemaDir);
  assert.throws(
    () => validator.validate("unknown", {}),
    (error) =>
      /** @type {{ code?: string }} */ (error).code === "PACKAGE_INVALID",
  );
});

await test("missing content or evidence is rejected", () => {
  const validator = createSchemaValidator(schemaDir);
  assert.throws(
    () => assertValidPackage(validator, { content: null, evidence: {} }),
    (error) =>
      /** @type {{ code?: string }} */ (error).code === "PACKAGE_INVALID",
  );
});

await test("claim must appear in its section", () => {
  const validator = createSchemaValidator(schemaDir);
  const content = /** @type {Record<string, unknown>} */ (
    read("content/valid-01.json")
  );
  const sections = /** @type {Record<string, { claimIds: string[] }>} */ (
    content.sections
  );
  assert.ok(sections["goal-state"]);
  sections["goal-state"].claimIds = [];
  assert.throws(
    () =>
      assertValidPackage(validator, {
        content,
        evidence: read("evidence/valid-01.json"),
      }),
    (error) =>
      /** @type {{ code?: string }} */ (error).code === "PACKAGE_INVALID",
  );
});

await test("invalid supersession reference fails closed", () => {
  const validator = createSchemaValidator(schemaDir);
  const content = /** @type {Record<string, unknown>} */ (
    read("content/valid-01.json")
  );
  const supersessions = /** @type {Array<{ replacementClaimId: string }>} */ (
    content.supersessions
  );
  assert.ok(supersessions[0]);
  supersessions[0].replacementClaimId = "missing";
  assert.throws(
    () =>
      assertValidPackage(validator, {
        content,
        evidence: read("evidence/valid-01.json"),
      }),
    (error) =>
      /** @type {{ code?: string }} */ (error).code === "PACKAGE_INVALID",
  );
});

await test("manifest and committed documents validate when supplied", () => {
  const validator = createSchemaValidator(schemaDir);
  const manifest = read("canonical/manifest-01-minimal-l0.json");
  const committed = read("committed/valid-01.json");
  assert.doesNotThrow(() =>
    assertValidPackage(validator, {
      content: read("content/valid-01.json"),
      evidence: read("evidence/valid-01.json"),
      manifest: /** @type {Record<string, unknown>} */ (manifest).input,
      committed,
    }),
  );
});

await test("section reference to missing claim fails closed", () => {
  const validator = createSchemaValidator(schemaDir);
  const content = /** @type {Record<string, unknown>} */ (
    read("content/valid-01.json")
  );
  const sections = /** @type {Record<string, { claimIds: string[] }>} */ (
    content.sections
  );
  const goal = sections["goal-state"];
  assert.ok(goal);
  goal.claimIds.push("missing");
  assert.throws(
    () =>
      assertValidPackage(validator, {
        content,
        evidence: read("evidence/valid-01.json"),
      }),
    (error) =>
      /** @type {{ code?: string }} */ (error).code === "PACKAGE_INVALID",
  );
});

await test("supersededBy mismatch fails closed", () => {
  const validator = createSchemaValidator(schemaDir);
  const content = /** @type {Record<string, unknown>} */ (
    read("content/valid-01.json")
  );
  const claims = /** @type {Array<{ supersededBy?: string }>} */ (
    content.claims
  );
  const original = claims.find((claim) => claim.supersededBy !== undefined);
  assert.ok(original);
  original.supersededBy = "claim-decision-1-wrong";
  assert.throws(
    () =>
      assertValidPackage(validator, {
        content,
        evidence: read("evidence/valid-01.json"),
      }),
    (error) =>
      /** @type {{ code?: string }} */ (error).code === "PACKAGE_INVALID",
  );
});

await test("invalid committed document fails closed", () => {
  const validator = createSchemaValidator(schemaDir);
  assert.throws(
    () =>
      assertValidPackage(validator, {
        content: read("content/valid-01.json"),
        evidence: read("evidence/valid-01.json"),
        committed: read("committed/invalid-01.json"),
      }),
    (error) =>
      /** @type {{ code?: string }} */ (error).code === "PACKAGE_INVALID",
  );
});

await test("supersession cycle fails closed", () => {
  const validator = createSchemaValidator(schemaDir);
  const content = /** @type {Record<string, unknown>} */ (
    read("content/valid-01.json")
  );
  const claims = /** @type {Array<{ id: string, supersededBy?: string }>} */ (
    content.claims
  );
  const legacy = claims.find((claim) => claim.id === "claim-legacy-1");
  const decision = claims.find((claim) => claim.id === "claim-decision-1");
  assert.ok(legacy);
  assert.ok(decision);
  legacy.supersededBy = "claim-decision-1";
  decision.supersededBy = "claim-legacy-1";
  const supersessions =
    /** @type {Array<{ originalClaimId: string, replacementClaimId: string, evidenceIds?: string[] }>} */ (
      content.supersessions
    );
  supersessions.push({
    originalClaimId: "claim-decision-1",
    replacementClaimId: "claim-legacy-1",
    evidenceIds: ["ev-user-2"],
  });
  assert.throws(
    () =>
      assertValidPackage(validator, {
        content,
        evidence: read("evidence/valid-01.json"),
      }),
    (error) =>
      /** @type {{ code?: string }} */ (error).code === "PACKAGE_INVALID",
  );
});

await test("invalid content or evidence schema fails closed", () => {
  const validator = createSchemaValidator(schemaDir);
  assert.throws(
    () =>
      assertValidPackage(validator, {
        content: read("content/invalid-01.json"),
        evidence: read("evidence/valid-01.json"),
      }),
    (error) =>
      /** @type {{ code?: string }} */ (error).code === "PACKAGE_INVALID",
  );
  assert.throws(
    () =>
      assertValidPackage(validator, {
        content: read("content/valid-01.json"),
        evidence: read("evidence/invalid-01.json"),
      }),
    (error) =>
      /** @type {{ code?: string }} */ (error).code === "PACKAGE_INVALID",
  );
});

await test("invalid manifest fails closed", () => {
  const validator = createSchemaValidator(schemaDir);
  assert.throws(
    () =>
      assertValidPackage(validator, {
        content: read("content/valid-01.json"),
        evidence: read("evidence/valid-01.json"),
        manifest: read("manifest/invalid-01.json"),
      }),
    (error) =>
      /** @type {{ code?: string }} */ (error).code === "PACKAGE_INVALID",
  );
});

await test("self supersession fails closed", () => {
  const validator = createSchemaValidator(schemaDir);
  const content = /** @type {Record<string, unknown>} */ (
    read("content/valid-01.json")
  );
  const supersessions =
    /** @type {Array<{ originalClaimId: string, replacementClaimId: string, evidenceIds?: string[] }>} */ (
      content.supersessions
    );
  assert.ok(supersessions[0]);
  supersessions[0].replacementClaimId = supersessions[0].originalClaimId;
  assert.throws(
    () =>
      assertValidPackage(validator, {
        content,
        evidence: read("evidence/valid-01.json"),
      }),
    (error) =>
      /** @type {{ code?: string }} */ (error).code === "PACKAGE_INVALID",
  );
});

await test("null evidence and duplicate evidence ids fail closed", () => {
  const validator = createSchemaValidator(schemaDir);
  assert.throws(
    () =>
      assertValidPackage(validator, {
        content: read("content/valid-01.json"),
        evidence: null,
      }),
    (error) =>
      /** @type {{ code?: string }} */ (error).code === "PACKAGE_INVALID",
  );
  const evidence = /** @type {{ evidence: Array<{ id: string }> }} */ (
    read("evidence/valid-01.json")
  );
  const [first, second] = evidence.evidence;
  assert.ok(first);
  assert.ok(second);
  second.id = first.id;
  assert.throws(
    () =>
      assertValidPackage(validator, {
        content: read("content/valid-01.json"),
        evidence,
      }),
    (error) =>
      /** @type {{ code?: string }} */ (error).code === "PACKAGE_INVALID",
  );
});

await test("claim section mismatch fails closed", () => {
  const validator = createSchemaValidator(schemaDir);
  const content =
    /** @type {{ claims: Array<{ id: string, section: string }> }} */ (
      read("content/valid-01.json")
    );
  const [first] = content.claims;
  assert.ok(first);
  first.section = "decisions";
  assert.throws(
    () =>
      assertValidPackage(validator, {
        content,
        evidence: read("evidence/valid-01.json"),
      }),
    (error) =>
      /** @type {{ code?: string }} */ (error).code === "PACKAGE_INVALID",
  );
});

/**
 * Assert a stable protocol error message.
 *
 * @param {() => void} operation Operation.
 * @param {string} message Exact message.
 * @returns {void}
 */
function expectProtocolError(operation, message) {
  assert.throws(operation, (error) => {
    assert.equal(
      /** @type {{ name?: string }} */ (error).name,
      "ProtocolValidationError",
    );
    assert.equal(/** @type {{ message?: string }} */ (error).message, message);
    return true;
  });
}

await test("stable error messages identify the failing invariant", () => {
  const validator = createSchemaValidator(schemaDir);
  expectProtocolError(
    () => validator.validate("unknown", {}),
    "unknown schema: unknown",
  );
  expectProtocolError(
    () => assertValidPackage(validator, { content: null, evidence: {} }),
    "content and evidence are required",
  );
  expectProtocolError(
    () =>
      assertValidPackage(validator, {
        content: read("content/invalid-01.json"),
        evidence: read("evidence/valid-01.json"),
      }),
    "content schema validation failed",
  );
  expectProtocolError(
    () =>
      assertValidPackage(validator, {
        content: read("content/valid-01.json"),
        evidence: read("evidence/invalid-01.json"),
      }),
    "evidence schema validation failed",
  );
  expectProtocolError(
    () =>
      assertValidPackage(validator, {
        content: read("content/valid-01.json"),
        evidence: read("evidence/valid-01.json"),
        manifest: read("manifest/invalid-01.json"),
      }),
    "manifest schema validation failed",
  );
  expectProtocolError(
    () =>
      assertValidPackage(validator, {
        content: read("content/valid-01.json"),
        evidence: read("evidence/valid-01.json"),
        committed: read("committed/invalid-01.json"),
      }),
    "committed schema validation failed",
  );
});

await test("remaining invariant errors have stable messages", () => {
  const validator = createSchemaValidator(schemaDir);

  const duplicate = /** @type {{ claims: Array<{ id: string }> }} */ (
    read("content/valid-01.json")
  );
  const [dupFirst, dupSecond] = duplicate.claims;
  assert.ok(dupFirst);
  assert.ok(dupSecond);
  dupSecond.id = dupFirst.id;
  expectProtocolError(
    () =>
      assertValidPackage(validator, {
        content: duplicate,
        evidence: read("evidence/valid-01.json"),
      }),
    "claim id is duplicated",
  );

  const missingEvidence =
    /** @type {{ claims: Array<{ evidenceIds: string[] }> }} */ (
      read("content/valid-01.json")
    );
  const [missingFirst] = missingEvidence.claims;
  assert.ok(missingFirst);
  missingFirst.evidenceIds = ["missing"];
  expectProtocolError(
    () =>
      assertValidPackage(validator, {
        content: missingEvidence,
        evidence: read("evidence/valid-01.json"),
      }),
    "claim evidence reference is missing",
  );

  const badSection =
    /** @type {{ sections: Record<string, { claimIds: string[] }> }} */ (
      read("content/valid-01.json")
    );
  const goal = badSection.sections["goal-state"];
  assert.ok(goal);
  goal.claimIds.push("missing");
  expectProtocolError(
    () =>
      assertValidPackage(validator, {
        content: badSection,
        evidence: read("evidence/valid-01.json"),
      }),
    "section claim reference is invalid",
  );

  const missingFromSection =
    /** @type {{ sections: Record<string, { claimIds: string[] }> }} */ (
      read("content/valid-01.json")
    );
  const goalSection = missingFromSection.sections["goal-state"];
  assert.ok(goalSection);
  goalSection.claimIds = [];
  expectProtocolError(
    () =>
      assertValidPackage(validator, {
        content: missingFromSection,
        evidence: read("evidence/valid-01.json"),
      }),
    "claim is missing from its section",
  );

  const badSupersession =
    /** @type {{ supersessions: Array<{ replacementClaimId: string }> }} */ (
      read("content/valid-01.json")
    );
  const [supersession] = badSupersession.supersessions;
  assert.ok(supersession);
  supersession.replacementClaimId = "missing";
  expectProtocolError(
    () =>
      assertValidPackage(validator, {
        content: badSupersession,
        evidence: read("evidence/valid-01.json"),
      }),
    "supersession reference is invalid",
  );

  const badMatch =
    /** @type {{ claims: Array<{ id: string, supersededBy?: string }> }} */ (
      read("content/valid-01.json")
    );
  const original = badMatch.claims.find(
    (claim) => claim.id === "claim-legacy-1",
  );
  assert.ok(original);
  original.supersededBy = "wrong";
  expectProtocolError(
    () =>
      assertValidPackage(validator, {
        content: badMatch,
        evidence: read("evidence/valid-01.json"),
      }),
    "supersededBy does not match supersession",
  );
});

await test("schema results expose stable errors and details", () => {
  const validator = createSchemaValidator(schemaDir);
  const valid = validator.validate("content", read("content/valid-01.json"));
  assert.deepEqual(valid.errors, []);
  const invalid = validator.validate(
    "content",
    read("content/invalid-01.json"),
  );
  assert.ok(Array.isArray(invalid.errors));
  assert.ok(invalid.errors.length > 0);
  assert.throws(
    () => validator.validate("unknown", {}),
    (error) => {
      assert.deepEqual(/** @type {{ details?: unknown }} */ (error).details, {
        kind: "unknown",
      });
      return true;
    },
  );
});
