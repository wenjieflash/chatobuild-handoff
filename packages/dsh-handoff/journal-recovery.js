import path from "node:path";
import { stages } from "./continue.js";
import { reconcileChild } from "./continue-recovery.js";
import { journalStages, reduceJournal } from "./journal/reducer.js";
import { appendEvent, readJournal } from "./journal/store.js";

/**
 * Resolve the journal path.
 *
 * @param {Record<string, any>} options Options.
 * @returns {string} Path.
 */
function fileFor(options) {
  return (
    options.journalPath ??
    path.join(options.cwd, ".handoff", "continue", `${options.handoffId}.json`)
  );
}

/**
 * Reduce the current journal file.
 *
 * @param {string} file Journal file.
 * @returns {Record<string, any>} State.
 */
function currentState(file) {
  const journal = readJournal(file);
  if (journal === undefined) {
    throw new Error("journal is missing after append");
  }
  return reduceJournal(journal);
}

/**
 * Whether the state is already settled.
 *
 * @param {Record<string, any>} state State.
 * @returns {boolean} Settled.
 */
function settled(state) {
  return (
    state.stage === journalStages.CHECKPOINT_COMMITTED ||
    state.stage === journalStages.PROMPT_ACCEPTED ||
    state.stage === journalStages.CONTINUATION_READY
  );
}

/**
 * Reconcile and journal one child identity.
 *
 * @param {{ sessions: { get: Function }, agents: { resume: Function } }} ctx Context.
 * @param {string} file Journal file.
 * @param {string} handoffId Handoff id.
 * @param {string} childSessionId Child id.
 * @returns {Promise<void>} Resolves after journal update.
 */
async function reconcileEvidence(ctx, file, handoffId, childSessionId) {
  const evidence = await reconcileChild(ctx, childSessionId);
  if (evidence.stage === stages.CHECKPOINT_COMMITTED) {
    appendEvent(file, handoffId, {
      type: "create/reconciled",
      data: { live: evidence.live === true, cold: evidence.cold === true },
    });
    return;
  }
  appendEvent(file, handoffId, {
    type: "recovery/failed",
    data: { error: String(evidence.error ?? "child is absent") },
  });
}

/**
 * Reconcile an unresolved child intent without creating or prompting.
 *
 * @param {{ sessions: { get: Function }, agents: { resume: Function } }} ctx Context.
 * @param {{ cwd: string, handoffId: string, childSessionId?: string, journalPath?: string }} options Options.
 * @returns {Promise<Record<string, unknown>>} Journal state.
 */
export async function reconcileJournal(ctx, options) {
  if (typeof options.cwd !== "string") {
    throw new Error("cwd is required");
  }
  const file = fileFor(options);
  const journal = readJournal(file);
  if (journal === undefined) {
    throw new Error("journal is missing");
  }
  const state = reduceJournal(journal);
  if (settled(state)) {
    return state;
  }
  if (
    state.stage !== journalStages.CHILD_INTENT &&
    state.stage !== journalStages.RECOVERY_REQUIRED
  ) {
    return state;
  }
  const childSessionId = options.childSessionId ?? state.childSessionId;
  if (typeof childSessionId !== "string") {
    appendEvent(file, options.handoffId, {
      type: "recovery/failed",
      data: { error: "child session id is missing" },
    });
    return currentState(file);
  }
  await reconcileEvidence(ctx, file, options.handoffId, childSessionId);
  return currentState(file);
}
