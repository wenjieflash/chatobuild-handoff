import { JournalError } from "./errors.js";

export const journalStages = Object.freeze({
  PREPARED: "PREPARED",
  CHILD_INTENT: "CHILD_INTENT",
  RECOVERY_REQUIRED: "RECOVERY_REQUIRED",
  CHECKPOINT_COMMITTED: "CHECKPOINT_COMMITTED",
  PROMPT_ACCEPTED: "PROMPT_ACCEPTED",
  CONTINUATION_READY: "CONTINUATION_READY",
  ABANDONED: "ABANDONED",
});

/**
 * Initial reduced state.
 *
 * @param {string} handoffId Handoff id.
 * @returns {Record<string, any>} State.
 */
export function initialState(handoffId) {
  return {
    handoffId,
    stage: journalStages.PREPARED,
    lease: null,
    fencingToken: 0,
    lastError: null,
    childSessionId: null,
  };
}

/** @type {Record<string, (state: Record<string, any>, event: Record<string, any>) => Record<string, any>>} */
const handlers = {
  "intent/created": (state, event) => ({
    ...state,
    stage: journalStages.CHILD_INTENT,
    childSessionId: event.data.childSessionId,
    packageHash: event.data.packageHash,
  }),
  "lease/acquired": (state, event) => ({
    ...state,
    lease: { owner: event.data.owner, expiresAt: event.data.expiresAt },
    fencingToken: event.data.fencingToken,
  }),
  "lease/renewed": (state, event) => ({
    ...state,
    lease: { owner: event.data.owner, expiresAt: event.data.expiresAt },
    fencingToken: event.data.fencingToken,
  }),
  "lease/released": (state) => ({ ...state, lease: null }),
  "create/failed": (state, event) => ({
    ...state,
    stage: journalStages.RECOVERY_REQUIRED,
    lastError: event.data.error,
  }),
  "create/reconciled": (state) => ({
    ...state,
    stage: journalStages.CHECKPOINT_COMMITTED,
    lastError: null,
  }),
  "recovery/failed": (state, event) => ({
    ...state,
    stage: journalStages.RECOVERY_REQUIRED,
    lastError: event.data.error,
  }),
  "checkpoint/committed": (state) => ({
    ...state,
    stage: journalStages.CHECKPOINT_COMMITTED,
  }),
  "checkpoint/summary": (state) => ({
    ...state,
    stage: journalStages.CHECKPOINT_COMMITTED,
  }),
  "checkpoint/validated": (state) => ({
    ...state,
    stage: journalStages.CHECKPOINT_COMMITTED,
  }),
  "checkpoint/failed": (state, event) => ({
    ...state,
    stage: journalStages.RECOVERY_REQUIRED,
    lastError: event.data.error,
  }),
  "prompt/rejected": (state, event) => ({
    ...state,
    stage: journalStages.RECOVERY_REQUIRED,
    lastError: event.data.error,
  }),
  "prompt/accepted": (state) => ({
    ...state,
    stage: journalStages.PROMPT_ACCEPTED,
  }),
  "continuation/ready": (state) => {
    if (state.stage !== journalStages.PROMPT_ACCEPTED) {
      throw new JournalError(
        "JOURNAL_ORDER",
        "continuation/ready before prompt accepted",
      );
    }
    return { ...state, stage: journalStages.CONTINUATION_READY };
  },
  "continuation/abandoned": (state) => ({
    ...state,
    stage: journalStages.ABANDONED,
    lease: null,
  }),
};

/**
 * Apply one journal event.
 *
 * @param {Record<string, any>} state State.
 * @param {Record<string, any>} event Event.
 * @returns {Record<string, any>} Next state.
 */
export function applyEvent(state, event) {
  const handler = handlers[event.type];
  if (handler === undefined) {
    throw new JournalError(
      "JOURNAL_EVENT_UNKNOWN",
      `unknown journal event: ${String(event.type)}`,
    );
  }
  return handler(state, event);
}

/**
 * Reduce a journal to current state.
 *
 * @param {{ handoffId: string, events: Array<Record<string, any>> }} journal Journal.
 * @returns {Record<string, any>} State.
 */
export function reduceJournal(journal) {
  let state = initialState(journal.handoffId);
  for (const [index, event] of journal.events.entries()) {
    if (event.seq !== index) {
      throw new JournalError(
        "JOURNAL_SEQ",
        `expected seq ${index}, got ${String(event.seq)}`,
      );
    }
    state = applyEvent(state, event);
  }
  return state;
}
