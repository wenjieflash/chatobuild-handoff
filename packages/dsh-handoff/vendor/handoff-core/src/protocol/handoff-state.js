import { ProtocolValidationError } from "./errors.js";

/**
 * Collect all statement-like records with id/provenance fields.
 *
 * @param {Record<string, any>} state State.
 * @returns {Array<Record<string, any>>} Statements.
 */
function statements(state) {
  const intent = state.intent;
  return [
    intent.goal,
    ...intent.acceptance,
    ...intent.nonGoals,
    ...state.work.changes,
    ...state.work.tests,
    ...state.decisions,
    ...state.constraints,
    ...state.openQuestions,
    ...state.nextActions,
  ];
}

/**
 * Assert unique statement ids.
 *
 * @param {Array<Record<string, any>>} items Statements.
 * @returns {void}
 */
function assertUniqueIds(items) {
  const seen = new Set();
  for (const item of items) {
    if (seen.has(item.id)) {
      throw new ProtocolValidationError(
        "PACKAGE_INVALID",
        "statement id is duplicated",
        { id: item.id },
      );
    }
    seen.add(item.id);
  }
}

/**
 * Assert that observed statements have resolvable provenance.
 *
 * @param {Array<Record<string, any>>} items Statements.
 * @param {Set<string>} provenanceIds Provenance ids.
 * @returns {void}
 */
function assertProvenance(items, provenanceIds) {
  for (const item of items) {
    const ids = item.provenanceIds;
    if (item.status === "observed" && ids.length === 0) {
      throw new ProtocolValidationError(
        "PACKAGE_INVALID",
        "observed statement requires provenance",
        { id: item.id },
      );
    }
    for (const id of ids) {
      if (!provenanceIds.has(id)) {
        throw new ProtocolValidationError(
          "PACKAGE_INVALID",
          "provenance reference is missing",
          { id: item.id, provenanceId: id },
        );
      }
    }
  }
}

/**
 * Validate an HSM document's schema and cross-record invariants.
 *
 * @param {{ validate: (kind: string, document: unknown) => { valid: boolean, errors: unknown[] } }} validator Validator.
 * @param {unknown} document HSM document.
 * @returns {void}
 */
export function assertHandoffState(validator, document) {
  const result = validator.validate("handoff-state", document);
  if (!result.valid) {
    throw new ProtocolValidationError(
      "PACKAGE_INVALID",
      "handoff-state schema validation failed",
      { kind: "handoff-state", errors: result.errors },
    );
  }
  const state = /** @type {Record<string, any>} */ (document);
  const items = statements(state);
  assertUniqueIds(items);
  const provenanceIds = new Set(
    state.provenance.map((/** @type {Record<string, any>} */ item) => item.id),
  );
  assertProvenance(items, provenanceIds);
  if (
    state.authorization.status === "approved" &&
    (state.authorization.reviewedBy === null ||
      state.authorization.reviewedAt === null ||
      state.authorization.packageHash === null)
  ) {
    throw new ProtocolValidationError(
      "PACKAGE_INVALID",
      "approved authorization requires reviewer, time and package hash",
      { status: state.authorization.status },
    );
  }
}
