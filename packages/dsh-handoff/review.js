import { mkdir, readFile, writeFile } from "node:fs/promises";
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
  if (outcome === "rejected") {
    const written = await writeReview({ ...input, decision: "rejected" });
    return {
      status: "rejected",
      outcome,
      written: true,
      reviewPath: written.reviewPath,
      record: written.record,
    };
  }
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

/**
 * Validate a review envelope.
 *
 * @param {Record<string, any>} record Review.
 * @param {string} handoffId Handoff id.
 * @returns {boolean} Valid.
 */
function validReview(record, handoffId) {
  return (
    record?.formatVersion === 1 &&
    record?.handoffId === handoffId &&
    typeof record?.packageHash === "string" &&
    (record?.decision === "approved" || record?.decision === "rejected")
  );
}

/**
 * Read a review record.
 *
 * @param {string} cwd Workspace.
 * @param {string} handoffId Handoff id.
 * @returns {Promise<Record<string, any>>} Review.
 */
export async function readReview(cwd, handoffId) {
  const reviewPath = path.join(cwd, ".handoff", `${handoffId}.review.json`);
  let text;
  try {
    text = await readFile(reviewPath, "utf8");
  } catch (error) {
    if (/** @type {{ code?: string }} */ (error).code === "ENOENT") {
      throw new Error("handoff review is missing", { cause: error });
    }
    throw error;
  }
  let record;
  try {
    record = JSON.parse(text);
  } catch (error) {
    throw new Error("handoff review is invalid", { cause: error });
  }
  if (!validReview(record, handoffId)) {
    throw new Error("handoff review is invalid");
  }
  return record;
}

/**
 * Require a matching approved review before Continue.
 *
 * @param {{ cwd: string, handoffId: string, packageHash: string }} input Input.
 * @returns {Promise<Record<string, any>>} Review.
 */
export async function assertReviewApproved(input) {
  const review = await readReview(input.cwd, input.handoffId);
  if (review.decision !== "approved") {
    throw new Error("handoff review is rejected");
  }
  if (review.packageHash !== input.packageHash) {
    throw new Error("handoff review packageHash mismatch");
  }
  return review;
}
