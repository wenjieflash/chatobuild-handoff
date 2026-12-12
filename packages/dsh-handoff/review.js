import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

/**
 * Write a human review record.
 *
 * @param {{ cwd: string, handoffId: string, packageHash: string, decision: "approved" | "rejected", notes?: string }} input Input.
 * @returns {Promise<{ reviewPath: string, record: Record<string, unknown> }>} Result.
 */
export async function writeReview(input) {
  const reviewedAt = new Date().toISOString();
  const record = {
    formatVersion: 1,
    handoffId: input.handoffId,
    packageHash: input.packageHash,
    decision: input.decision,
    reviewedBy: "human-approval",
    reviewedAt,
    scope: "continue",
    ...(input.notes === undefined ? {} : { notes: input.notes }),
  };
  const directory = path.join(input.cwd, ".handoff");
  await mkdir(directory, { recursive: true });
  const reviewPath = path.join(directory, `${input.handoffId}.review.json`);
  await writeFile(reviewPath, `${JSON.stringify(record, null, 2)}\n`, "utf8");
  return { reviewPath, record };
}

/**
 * Ask the native approval UI and write the review only after allowed-once.
 *
 * @param {{ approval: { request: Function } }} ctx Context.
 * @param {Record<string, any>} agent Agent.
 * @param {{ cwd: string, handoffId: string, packageHash: string, decision: "approved" | "rejected", notes?: string }} input Input.
 * @returns {Promise<Record<string, unknown>>} Result.
 */
export async function requestReview(ctx, agent, input) {
  const outcome = await ctx.approval.request({
    agent,
    toolName: "handoff_review",
    reason: `${input.decision === "approved" ? "Approve" : "Reject"} handoff ${input.handoffId} (${input.packageHash})`,
    displayReason: {
      en: `${input.decision === "approved" ? "Approve" : "Reject"} handoff package`,
      "zh-CN": `${input.decision === "approved" ? "批准" : "拒绝"}交接包`,
    },
  });
  if (outcome !== "allowed-once") {
    return { status: "pending", outcome, written: false };
  }
  const written = await writeReview(input);
  return {
    status: input.decision,
    outcome,
    written: true,
    reviewPath: written.reviewPath,
    record: written.record,
  };
}
