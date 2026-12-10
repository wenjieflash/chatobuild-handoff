import { toolSummaries } from "../handoff-extract.js";
import { emptyResult, failure, provenance, statement } from "./common.js";

/** @type {{ id: string, priority: number, collect: (context: Record<string, any>) => Promise<Record<string, any>> }} */
export const toolEventsAdapter = {
  id: "tool-events",
  priority: 60,
  async collect(context) {
    const session = context.session;
    if (session === undefined || typeof session.deriveMessages !== "function") {
      return failure(
        "TOOL_SESSION_MISSING",
        "tool-events adapter requires a session",
      );
    }
    /** @type {Record<string, any>} */
    const result = emptyResult();
    const observedAt = new Date().toISOString();
    for (const [index, message] of session.deriveMessages().entries()) {
      for (const [offset, summary] of toolSummaries(message).entries()) {
        const id = `tool-${index + 1}-${offset + 1}`;
        result.provenance.push(
          provenance({
            id: `p-${id}`,
            kind: "tool",
            ref: `session:${session.id}:${index + 1}:tool:${offset + 1}`,
            value: summary,
            trust: "tool",
            observedAt,
          }),
        );
        result.records.statements.push(
          statement({ id, text: summary, provenanceId: `p-${id}`, observedAt }),
        );
      }
    }
    if (result.records.statements.length === 0) {
      result.warnings.push("no tool events found");
    }
    return result;
  },
};
