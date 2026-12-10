import { extractRecords } from "../handoff-extract.js";
import { emptyResult, failure, provenance, statement } from "./common.js";

/** @type {{ id: string, priority: number, collect: (context: Record<string, any>) => Promise<Record<string, any>> }} */
export const textAdapter = {
  id: "text",
  priority: 10,
  async collect(context) {
    const session = context.session;
    if (session === undefined || typeof session.deriveMessages !== "function") {
      return failure("TEXT_SESSION_MISSING", "text adapter requires a session");
    }
    try {
      const extracted = extractRecords(session, 50);
      /** @type {Record<string, any>} */
      const result = emptyResult();
      const observedAt = new Date().toISOString();
      const evidenceById = new Map(
        extracted.evidence.map((item) => [item.id, item]),
      );
      for (const [index, item] of extracted.claims.entries()) {
        const evidenceIds = /** @type {string[]} */ (item.evidenceIds);
        const evidenceId = evidenceIds[0];
        const source = evidenceById.get(evidenceId);
        if (source === undefined) {
          continue;
        }
        const provenanceId = `p-text-${index + 1}`;
        result.provenance.push(
          provenance({
            id: provenanceId,
            kind: "text",
            ref: String(source.ref),
            value: String(source.quote),
            trust: "assistant",
            observedAt,
          }),
        );
        result.records.statements.push({
          ...statement({
            id: `text-${index + 1}`,
            text: String(item.text),
            provenanceId,
            observedAt,
          }),
          status: "inferred",
        });
      }
      if (result.records.statements.length === 0) {
        result.warnings.push("no textual candidates found");
      }
      return result;
    } catch (error) {
      return failure(
        "TEXT_UNAVAILABLE",
        error instanceof Error ? error.message : String(error),
      );
    }
  },
};
