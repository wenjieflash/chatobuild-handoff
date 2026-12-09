import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import test from "node:test";
import {
  assertHandoffState,
  createSchemaValidator,
} from "../../src/protocol/index.js";

const root = new URL("../../../../", import.meta.url);
const schemaDir = new URL("protocol/v1/", root);
const vectorDir = new URL("test-vectors/handoff-state/", root);
const read = (/** @type {string} */ name) =>
  JSON.parse(readFileSync(new URL(name, vectorDir), "utf8"));
const validator = createSchemaValidator(fileURLToPath(schemaDir));

await test("valid HSM vector passes schema and semantics", () => {
  assert.doesNotThrow(() =>
    assertHandoffState(validator, read("valid-01.json")),
  );
});

await test("observed statement without provenance fails semantics", () => {
  const state = read("valid-01.json");
  state.intent.goal.provenanceIds = [];
  assert.throws(
    () => assertHandoffState(validator, state),
    /observed statement requires provenance/,
  );
});

await test("missing provenance reference fails semantics", () => {
  const state = read("valid-01.json");
  state.intent.goal.provenanceIds = ["missing"];
  assert.throws(
    () => assertHandoffState(validator, state),
    /provenance reference is missing/,
  );
});

await test("duplicate statement id fails semantics", () => {
  const state = read("valid-01.json");
  state.intent.acceptance[0].id = "goal";
  assert.throws(
    () => assertHandoffState(validator, state),
    /statement id is duplicated/,
  );
});

await test("approved authorization requires reviewer, time and hash", () => {
  const state = read("valid-01.json");
  state.authorization.status = "approved";
  assert.throws(
    () => assertHandoffState(validator, state),
    /approved authorization/,
  );
});
