import path from "node:path";
import { stages } from "./continue.js";
import { promptWithCheckpoint } from "./checkpoint.js";
import { createSeededChild } from "./journal-child.js";
import { acquireLease, assertFence, releaseLease } from "./journal/lease.js";
import { appendEvent, ensureJournal, readJournal } from "./journal/store.js";
import { journalStages, reduceJournal } from "./journal/reducer.js";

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
 * Mark continuation ready after prompt acceptance.
 *
 * @param {string} file Journal file.
 * @param {string} handoffId Handoff id.
 * @param {Record<string, any>} prompted Prompt result.
 * @returns {Record<string, any>} Ready result.
 */
function finishReady(file, handoffId, prompted) {
  if (prompted.stage !== stages.PROMPT_ACCEPTED) {
    return prompted;
  }
  appendEvent(file, handoffId, { type: "continuation/ready", data: {} });
  return { ...prompted, stage: stages.CONTINUATION_READY };
}

/**
 * Resume from an existing journal.
 *
 * @param {Record<string, any>} ctx Context.
 * @param {Record<string, any>} options Options.
 * @param {string} file Journal file.
 * @param {{ handoffId: string, events: Array<Record<string, any>> }} existing Journal.
 * @returns {Promise<Record<string, unknown>>} Result.
 */
async function resumeFromJournal(ctx, options, file, existing) {
  const state = reduceJournal(existing);
  if (state.stage === stages.CONTINUATION_READY) {
    return state;
  }
  if (
    state.stage === stages.RECOVERY_REQUIRED ||
    state.stage === journalStages.ABANDONED
  ) {
    return state;
  }
  if (state.stage === stages.PROMPT_ACCEPTED) {
    return finishReady(file, options.handoffId, state);
  }
  if (state.stage !== stages.CHECKPOINT_COMMITTED) {
    return {
      ...state,
      stage: stages.RECOVERY_REQUIRED,
      lastError: "child intent requires recovery",
    };
  }
  if (ctx.sessions.get(options.childSessionId) === undefined) {
    return {
      ...state,
      stage: stages.RECOVERY_REQUIRED,
      lastError: "committed child is absent",
    };
  }
  return finishReady(
    file,
    options.handoffId,
    await promptWithCheckpoint(
      ctx,
      { ...state, stage: stages.CHECKPOINT_COMMITTED },
      { ...options, journalPath: file },
    ),
  );
}

/**
 * Continue from an existing journal or create a new child under one lease.
 *
 * @param {Record<string, any>} ctx Context.
 * @param {Record<string, any>} parent Parent.
 * @param {Record<string, any>} options Options.
 * @returns {Promise<Record<string, unknown>>} Result.
 */
export async function continueFlow(ctx, parent, options) {
  const cwd = parent.session.header.cwd;
  if (typeof cwd !== "string") {
    throw new Error("source cwd is unavailable");
  }
  const file = fileFor({ ...options, cwd });
  const existing = readJournal(file);
  const owner = options.owner ?? "continue-flow";
  const lease = acquireLease(file, options.handoffId, {
    owner,
    ttlMs: options.ttlMs ?? 30_000,
    now: options.now,
  });
  try {
    if (existing === undefined) {
      const created = await createSeededChild(
        ctx,
        parent,
        /** @type {any} */ ({
          ...options,
          journalPath: file,
          lease,
        }),
      );
      if (created.stage === stages.RECOVERY_REQUIRED) {
        return created;
      }
      assertFence(file, options.handoffId, lease.fencingToken);
      return finishReady(
        file,
        options.handoffId,
        await promptWithCheckpoint(ctx, created, {
          ...options,
          journalPath: file,
        }),
      );
    }
    assertFence(file, options.handoffId, lease.fencingToken);
    return await resumeFromJournal(ctx, options, file, existing);
  } finally {
    try {
      releaseLease(file, options.handoffId, {
        owner,
        fencingToken: lease.fencingToken,
      });
    } catch {
      // A failed lease release must not rewrite the completed child outcome.
    }
  }
}

/**
 * Abandon a continuation before ready.
 *
 * @param {Record<string, any>} options Options.
 * @returns {Record<string, unknown>} State.
 */
export function abandonContinue(options) {
  const cwd = options.cwd;
  if (typeof cwd !== "string") {
    throw new Error("cwd is required");
  }
  const file = fileFor({ ...options, cwd });
  const journal = ensureJournal(file, options.handoffId);
  const state = reduceJournal(journal);
  if (state.stage === stages.CONTINUATION_READY) {
    throw new Error("cannot abandon a ready continuation");
  }
  if (state.stage === journalStages.ABANDONED) {
    return state;
  }
  appendEvent(file, options.handoffId, {
    type: "continuation/abandoned",
    data: { reason: options.reason ?? "operator" },
  });
  return reduceJournal(readJournal(file) ?? journal);
}
