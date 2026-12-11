import { hashText } from "../canonical/hash.js";
import { ProtocolValidationError } from "../protocol/errors.js";

/**
 * Verify evidence quote digests.
 *
 * @param {{ evidence: Array<{ id: string, quote: string, quoteSha256: string }> }} document Evidence document.
 * @returns {void}
 */
export function assertEvidenceDigests(document) {
  for (const item of document.evidence) {
    if (hashText(item.quote) !== item.quoteSha256) {
      throw new ProtocolValidationError(
        "EVIDENCE_INVALID",
        "quote digest mismatch",
        {
          evidenceId: item.id,
        },
      );
    }
  }
}
