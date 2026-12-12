import { hashText } from "./vendor/handoff-core/src/canonical/index.js";
import { stages } from "./continue.js";
import { createSeededChild } from "./journal-child.js";
import { appendEvent } from "./journal/store.js";

/**
 * Find an existing checkpoint message.
 *
 * @param {Record<string, any>} session Child session.
 * @param {string} id Message id.
 * @returns {string | undefined} Text.
 */
function existingCheckpoint(session, id) {
  for (const message of session.deriveMessages()) {
    if (message.id !== id) {
      continue;
    }
    return (message.content ?? [])
      .filter(
        (/** @type {Record<string, any>} */ block) => block?.type === "text",
      )
      .map((/** @type {Record<string, any>} */ block) => block.text)
      .join(" ")
      .trim();
  }
  return undefined;
}

/**
 * Write and verify the checkpoint summary.
 *
 * @param {Record<string, any>} session Child session.
 * @param {{ checkpoint: string, checkpointId: string }} input Input.
 * @returns {{ ok: boolean, hash: string, error?: string }} Validation.
 */
function writeSummary(session, input) {
  const hash = hashText(input.checkpoint);
  if (existingCheckpoint(session, input.checkpointId) === undefined) {
    session.append(
      "user/message",
      {
        id: input.checkpointId,
        role: "user",
        source: { kind: "user" },
        content: [{ type: "text", text: input.checkpoint }],
      },
      { surfaceOp: "append" },
    );
  }
  const verified = existingCheckpoint(session, input.checkpointId);
  if (verified === undefined) {
    return { ok: false, hash, error: "checkpoint message is absent" };
  }
  if (hashText(verified) !== hash) {
    return { ok: false, hash, error: "checkpoint hash mismatch" };
  }
  return { ok: true, hash };
}

/**
 * Journal an event when a journal path exists.
 *
 * @param {string | undefined} file Journal file.
 * @param {string} handoffId Handoff id.
 * @param {string} type Event type.
 * @param {Record<string, any>} data Event data.
 * @returns {void}
 */
function record(file, handoffId, type, data) {
  if (file !== undefined) {
    appendEvent(file, handoffId, { type, data });
  }
}

/**
 * Validate and journal the checkpoint.
 *
 * @param {Record<string, any>} ctx Context.
 * @param {Record<string, any>} options Options.
 * @returns {{ ok: boolean, error?: string }} Validation.
 */
function validateCheckpoint(ctx, options) {
  const child = ctx.sessions.get(options.childSessionId);
  const summary = writeSummary(child, {
    checkpoint: options.checkpoint,
    checkpointId: `checkpoint-${options.requestId}`,
  });
  if (!summary.ok) {
    record(options.journalPath, options.handoffId, "checkpoint/failed", {
      error: summary.error,
    });
    return {
      ok: false,
      error: summary.error ?? "checkpoint validation failed",
    };
  }
  record(options.journalPath, options.handoffId, "checkpoint/summary", {
    summaryHash: summary.hash,
  });
  record(options.journalPath, options.handoffId, "checkpoint/validated", {
    summaryHash: summary.hash,
  });
  return { ok: true };
}

/**
 * Prompt after checkpoint validation and journal the outcome.
 *
 * @param {Record<string, any>} ctx Context.
 * @param {Record<string, any>} options Options.
 * @param {Record<string, any>} created Created child.
 * @returns {Promise<Record<string, unknown>>} Result.
 */
async function promptAfterCheckpoint(ctx, options, created) {
  const receipt = /** @type {{ accepted?: boolean }} */ (
    await ctx.sessionController.prompt(
      {
        requestId: options.requestId,
        sessionId: options.childSessionId,
        mode: "queue",
        content: [{ type: "text", text: options.prompt }],
      },
      AbortSignal.timeout(5000),
    )
  );
  if (receipt.accepted !== true) {
    record(options.journalPath, options.handoffId, "prompt/rejected", {
      error: "prompt was not accepted",
    });
    return {
      ...created,
      stage: stages.RECOVERY_REQUIRED,
      checkpointCommitted: true,
      promptAccepted: false,
    };
  }
  record(options.journalPath, options.handoffId, "prompt/accepted", {
    requestId: options.requestId,
  });
  return {
    ...created,
    stage: stages.PROMPT_ACCEPTED,
    checkpointCommitted: true,
    promptAccepted: true,
  };
}

/**
 * Validate checkpoint and prompt an already-created child.
 *
 * @param {Record<string, any>} ctx Context.
 * @param {Record<string, any>} created Created child.
 * @param {Record<string, any>} options Options.
 * @returns {Promise<Record<string, unknown>>} Result.
 */
export async function promptWithCheckpoint(ctx, created, options) {
  const validation = validateCheckpoint(ctx, options);
  if (!validation.ok) {
    return {
      ...created,
      stage: stages.RECOVERY_REQUIRED,
      checkpointCommitted: false,
      lastError: validation.error ?? "checkpoint validation failed",
    };
  }
  return promptAfterCheckpoint(ctx, options, created);
}

/**
 * Create a child, write a checkpoint, then prompt only after validation.
 *
 * @param {Record<string, any>} ctx Context.
 * @param {Record<string, any>} parent Parent.
 * @param {{ handoffId: string, packageHash: string, childSessionId: string, requestId: string, checkpoint: string, prompt: string, journalPath?: string, owner?: string, ttlMs?: number, now?: number }} options Options.
 * @returns {Promise<Record<string, unknown>>} Result.
 */
export async function continueWithCheckpoint(ctx, parent, options) {
  if (
    typeof options.checkpoint !== "string" ||
    options.checkpoint.trim().length === 0
  ) {
    throw new Error("checkpoint is required");
  }
  const created = await createSeededChild(ctx, parent, options);
  if (created.stage === stages.RECOVERY_REQUIRED) {
    return created;
  }
  return promptWithCheckpoint(ctx, created, options);
}
