export const stages = Object.freeze({
  PREPARED: "PREPARED",
  CHILD_INTENT: "CHILD_INTENT",
  RECOVERY_REQUIRED: "RECOVERY_REQUIRED",
  CHECKPOINT_COMMITTED: "CHECKPOINT_COMMITTED",
  PROMPT_ACCEPTED: "PROMPT_ACCEPTED",
  CONTINUATION_READY: "CONTINUATION_READY",
});

/**
 * Build a Continue intent with a preallocated child identity.
 *
 * @param {{ handoffId: string, packageHash: string, childSessionId: string, promptRequestId: string, seed: unknown[] }} input Intent input.
 * @returns {Record<string, unknown>} Intent.
 */
export function createIntent(input) {
  if (input.seed.length === 0) {
    throw new Error("seed must not be empty");
  }
  return {
    stage: stages.CHILD_INTENT,
    handoffId: input.handoffId,
    packageHash: input.packageHash,
    childSessionId: input.childSessionId,
    promptRequestId: input.promptRequestId,
    seed: input.seed,
    retryAllowed: false,
  };
}

/**
 * Record an agents.create rejection. Never permit a blind retry.
 *
 * @param {Record<string, unknown>} intent Intent.
 * @param {string} error Error message.
 * @returns {Record<string, unknown>} Recovery intent.
 */
export function recordCreateFailure(intent, error) {
  return {
    ...intent,
    stage: stages.RECOVERY_REQUIRED,
    retryAllowed: false,
    lastError: error,
    expectedChildSessionId: intent.childSessionId,
  };
}

/**
 * Reconcile a failed create against live and cold evidence.
 *
 * @param {Record<string, unknown>} intent Intent.
 * @param {{ live: boolean, cold: boolean }} evidence Evidence.
 * @returns {Record<string, unknown>} Reconciled intent.
 */
export function reconcileCreate(intent, evidence) {
  if (!evidence.live && !evidence.cold) {
    throw new Error("child identity is absent");
  }
  return {
    ...intent,
    stage: stages.CHECKPOINT_COMMITTED,
    retryAllowed: false,
    reconciled: evidence,
  };
}

/**
 * Record an accepted prompt. Accepted is not ready.
 *
 * @param {Record<string, unknown>} intent Intent.
 * @param {{ accepted: boolean }} receipt Receipt.
 * @returns {Record<string, unknown>} Intent.
 */
export function recordPromptAccepted(intent, receipt) {
  if (receipt.accepted !== true) {
    throw new Error("prompt was not accepted");
  }
  return { ...intent, stage: stages.PROMPT_ACCEPTED, appended: true };
}

/**
 * Mark continuation ready only after durable checkpoint evidence.
 *
 * @param {Record<string, unknown>} intent Intent.
 * @returns {Record<string, unknown>} Intent.
 */
export function markReady(intent) {
  if (intent.stage !== stages.PROMPT_ACCEPTED) {
    throw new Error("prompt not accepted");
  }
  return { ...intent, stage: stages.CONTINUATION_READY };
}
