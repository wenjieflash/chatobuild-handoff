import { emptyResult, provenance, statement } from "./common.js";

/** @type {{ id: string, priority: number, collect: (context: Record<string, any>) => Promise<Record<string, any>> }} */
export const approvalsAdapter = {
  id: "approvals",
  priority: 90,
  async collect(context) {
    /** @type {Record<string, any>} */
    const result = emptyResult();
    const approvals = Array.isArray(context.approvals) ? context.approvals : [];
    const observedAt = new Date().toISOString();
    for (const [index, approval] of approvals.entries()) {
      const id = `approval-${index + 1}`;
      result.provenance.push(
        provenance({
          id: `p-${id}`,
          kind: "approval",
          ref: `approval:${index + 1}`,
          value: approval,
          trust: "review",
          observedAt,
        }),
      );
      result.records.statements.push(
        statement({
          id,
          text: `人工决定：${String(approval.decision ?? "unknown")}，范围：${String(approval.scope ?? "unknown")}`,
          provenanceId: `p-${id}`,
          observedAt,
        }),
      );
    }
    if (Array.isArray(context.constraints)) {
      for (const [index, value] of context.constraints.entries()) {
        const id = `constraint-${index + 1}`;
        result.provenance.push(
          provenance({
            id: `p-${id}`,
            kind: "review",
            ref: `constraint:${index + 1}`,
            value,
            trust: "review",
            observedAt,
          }),
        );
        result.records.constraints.push({
          id,
          text: String(value),
          status: "observed",
          authority: "review",
          severity: "blocking",
          scope: "continue",
          provenanceIds: [`p-${id}`],
        });
      }
    }
    if (approvals.length === 0 && !Array.isArray(context.constraints)) {
      result.warnings.push("no approval or constraint observations supplied");
    }
    return result;
  },
};
