import { hashText } from "../vendor/handoff-core/src/canonical/index.js";

/**
 * Build a provenance record.
 *
 * @param {{ id: string, kind: string, ref: string, value: unknown, trust: string, observedAt: string }} input Input.
 * @returns {Record<string, unknown>} Provenance.
 */
export function provenance(input) {
  const { id, kind, ref, value, trust, observedAt } = input;
  return {
    id,
    kind,
    ref,
    hash: hashText(typeof value === "string" ? value : JSON.stringify(value)),
    trust,
    observedAt,
  };
}
/**
 * Build an observed statement.
 *
 * @param {{ id: string, text: string, provenanceId: string, observedAt: string, section?: string }} input Input.
 * @returns {Record<string, unknown>} Statement.
 */
export function statement(input) {
  const { id, text, provenanceId, observedAt, section } = input;
  return {
    id,
    text,
    status: "observed",
    confidence: "high",
    provenanceIds: [provenanceId],
    observedAt,
    section,
  };
}
/**
 * Empty adapter result.
 *
 * @param {string} code Error code.
 * @param {string} message Message.
 * @returns {Record<string, unknown>} Result.
 */
export function failure(code, message) {
  return {
    records: {
      statements: [],
      decisions: [],
      constraints: [],
      openQuestions: [],
      nextActions: [],
    },
    provenance: [],
    warnings: [],
    errors: [{ code, message }],
  };
}

/**
 * Empty successful adapter result.
 *
 * @returns {Record<string, unknown>} Result.
 */
export function emptyResult() {
  return {
    records: {
      statements: [],
      decisions: [],
      constraints: [],
      openQuestions: [],
      nextActions: [],
    },
    provenance: [],
    warnings: [],
    errors: [],
  };
}
