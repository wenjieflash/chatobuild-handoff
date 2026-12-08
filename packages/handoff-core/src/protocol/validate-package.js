import { ProtocolValidationError } from "./errors.js";

/**
 * Assert one schema validation result.
 *
 * @param {{ validate: (kind: string, document: unknown) => { valid: boolean, errors: unknown[] } }} validator Validator.
 * @param {string} kind Schema kind.
 * @param {unknown} document Document.
 * @returns {void}
 */
function assertSchema(validator, kind, document) {
  const result = validator.validate(kind, document);
  if (!result.valid) {
    throw new ProtocolValidationError(
      "PACKAGE_INVALID",
      `${kind} schema validation failed`,
      {
        kind,
        errors: result.errors,
      },
    );
  }
}

/**
 * Build an id-indexed map and reject duplicates.
 *
 * @param {unknown[]} items Items with an id member.
 * @param {string} label Diagnostic label.
 * @returns {Map<string, Record<string, unknown>>} Indexed items.
 */
function indexById(items, label) {
  const index = new Map();
  for (const item of items) {
    const record = /** @type {Record<string, unknown>} */ (item);
    if (index.has(record.id)) {
      throw new ProtocolValidationError(
        "PACKAGE_INVALID",
        `${label} id is duplicated`,
        { id: record.id },
      );
    }
    index.set(record.id, record);
  }
  return index;
}

/**
 * Validate section-to-claim references.
 *
 * @param {Record<string, unknown>} content Content document.
 * @param {Map<string, Record<string, unknown>>} claims Claim index.
 * @returns {void}
 */
function assertSectionReferences(content, claims) {
  const sections = /** @type {Record<string, Record<string, unknown>>} */ (
    content.sections
  );
  for (const [sectionId, section] of Object.entries(sections)) {
    const ids = /** @type {string[]} */ (section.claimIds);
    for (const id of ids) {
      const claim = claims.get(id);
      if (claim === undefined || claim.section !== sectionId) {
        throw new ProtocolValidationError(
          "PACKAGE_INVALID",
          "section claim reference is invalid",
          {
            sectionId,
            id,
          },
        );
      }
    }
  }
}

/**
 * Validate that every claim is listed by its own section.
 *
 * @param {Record<string, unknown>} content Content document.
 * @param {Map<string, Record<string, unknown>>} claims Claim index.
 * @returns {void}
 */
function assertClaimSections(content, claims) {
  const sections = /** @type {Record<string, Record<string, unknown>>} */ (
    content.sections
  );
  for (const [id, claim] of claims) {
    const sectionId = claim.section;
    const section = sections[/** @type {string} */ (sectionId)];
    const ids = /** @type {string[]} */ (section?.claimIds);
    if (typeof sectionId !== "string" || !ids.includes(id)) {
      throw new ProtocolValidationError(
        "PACKAGE_INVALID",
        "claim is missing from its section",
        {
          id,
          sectionId,
        },
      );
    }
  }
}

/**
 * Validate claim-to-evidence references.
 *
 * @param {Map<string, Record<string, unknown>>} claims Claim index.
 * @param {Map<string, Record<string, unknown>>} evidence Evidence index.
 * @returns {void}
 */
function assertClaimEvidenceReferences(claims, evidence) {
  for (const [id, claim] of claims) {
    const evidenceIds = /** @type {string[]} */ (claim.evidenceIds);
    for (const evidenceId of evidenceIds) {
      if (!evidence.has(evidenceId)) {
        throw new ProtocolValidationError(
          "PACKAGE_INVALID",
          "claim evidence reference is missing",
          {
            id,
            evidenceId,
          },
        );
      }
    }
  }
}

/**
 * Validate content/evidence cross-record references.
 *
 * @param {{ validate: (kind: string, document: unknown) => { valid: boolean, errors: unknown[] } }} validator Validator.
 * @param {Record<string, unknown>} content Content document.
 * @param {Record<string, unknown>} evidence Evidence document.
 * @returns {void}
 */
function assertContentReferences(validator, content, evidence) {
  assertSchema(validator, "content", content);
  assertSchema(validator, "evidence", evidence);
  const claims = /** @type {unknown[]} */ (content.claims);
  const evidenceItems = /** @type {unknown[]} */ (evidence.evidence);
  const claimIndex = indexById(claims, "claim");
  const evidenceIndex = indexById(evidenceItems, "evidence");
  assertSectionReferences(content, claimIndex);
  assertClaimSections(content, claimIndex);
  assertClaimEvidenceReferences(claimIndex, evidenceIndex);
  assertSupersessions(content, claimIndex);
}

/**
 * Validate one supersession item.
 *
 * @param {Record<string, unknown>} item Supersession.
 * @param {Map<string, Record<string, unknown>>} claims Claim index.
 * @param {Set<string>} seen Original claim ids already seen.
 * @returns {void}
 */
function assertSupersessionItem(item, claims, seen) {
  const original = item.originalClaimId;
  const replacement = item.replacementClaimId;
  if (
    typeof original !== "string" ||
    typeof replacement !== "string" ||
    original === replacement ||
    !claims.has(original) ||
    !claims.has(replacement)
  ) {
    throw new ProtocolValidationError(
      "PACKAGE_INVALID",
      "supersession reference is invalid",
    );
  }
  if (claims.get(original)?.supersededBy !== replacement) {
    throw new ProtocolValidationError(
      "PACKAGE_INVALID",
      "supersededBy does not match supersession",
    );
  }
  if (seen.has(replacement)) {
    throw new ProtocolValidationError(
      "PACKAGE_INVALID",
      "supersession chain is cyclic",
    );
  }
  seen.add(original);
}

/**
 * Validate supersession references and cycles.
 *
 * @param {Record<string, unknown>} content Content document.
 * @param {Map<string, Record<string, unknown>>} claims Claim index.
 * @returns {void}
 */
function assertSupersessions(content, claims) {
  const supersessions = /** @type {unknown[]} */ (content.supersessions);
  const seen = new Set();
  for (const value of supersessions) {
    assertSupersessionItem(
      /** @type {Record<string, unknown>} */ (value),
      claims,
      seen,
    );
  }
}

/**
 * Validate package documents and their cross-record invariants.
 *
 * @param {{ validate: (kind: string, document: unknown) => { valid: boolean, errors: unknown[] } }} validator Validator.
 * @param {{ content: unknown, evidence: unknown, manifest?: unknown, committed?: unknown }} documents Documents.
 * @returns {void}
 */
export function assertValidPackage(validator, documents) {
  if (
    typeof documents.content !== "object" ||
    documents.content === null ||
    typeof documents.evidence !== "object" ||
    documents.evidence === null
  ) {
    throw new ProtocolValidationError(
      "PACKAGE_INVALID",
      "content and evidence are required",
    );
  }
  assertContentReferences(
    validator,
    /** @type {Record<string, unknown>} */ (documents.content),
    /** @type {Record<string, unknown>} */ (documents.evidence),
  );
  if (documents.manifest !== undefined) {
    assertSchema(validator, "manifest", documents.manifest);
  }
  if (documents.committed !== undefined) {
    assertSchema(validator, "committed", documents.committed);
  }
}
