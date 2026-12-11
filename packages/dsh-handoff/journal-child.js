import path from "node:path";
import { buildStructuralSeed } from "./continue-runtime.js";
import { createIntent, recordCreateFailure, stages } from "./continue.js";
import { acquireLease, assertFence, releaseLease } from "./journal/lease.js";
import { appendEvent } from "./journal/store.js";
import { JournalError } from "./journal/errors.js";

/**
 * Resolve source route/policy.
 *
 * @param {Record<string, any>} ctx Context.
 * @param {Record<string, any>} parent Parent.
 * @returns {{ cwd: string, model: Record<string, unknown> }} Source.
 */
function source(ctx, parent) {
  const cwd = parent.session.header.cwd;
  const model = parent.model?.current?.();
  if (cwd === undefined || model === undefined) {
    throw new Error("source cwd/model is unavailable");
  }
  return { cwd, model };
}

/**
 * Release a lease without masking the child-create result.
 *
 * @param {string} file Journal file.
 * @param {string} handoffId Handoff id.
 * @param {{ owner: string, fencingToken: number }} lease Lease.
 * @returns {void}
 */
function releaseQuietly(file, handoffId, lease) {
  try {
    releaseLease(file, handoffId, lease);
  } catch (error) {
    if (!(error instanceof JournalError)) {
      throw error;
    }
  }
}

/**
 * Prepare a structural seed and intent.
 *
 * @param {Record<string, any>} ctx Context.
 * @param {Record<string, any>} parent Parent.
 * @param {Record<string, any>} options Options.
 * @param {string} cwd Cwd.
 * @returns {{ seed: Array<Record<string, unknown>>, intent: Record<string, unknown> }} Prepared.
 */
function prepareChild(ctx, parent, options, cwd) {
  const seed = buildStructuralSeed(
    /** @type {{ sessions: { create: Function } }} */ (ctx),
    {
      cwd,
      handoffId: options.handoffId,
      packageHash: options.packageHash,
      requestId: options.requestId,
    },
  );
  const intent = createIntent({
    handoffId: options.handoffId,
    packageHash: options.packageHash,
    childSessionId: options.childSessionId,
    promptRequestId: options.requestId,
    seed,
  });
  return { seed, intent };
}

/**
 * Create the child agent, converting rejection to data.
 *
 * @param {{ ctx: Record<string, any>, parent: Record<string, any>, options: Record<string, any>, seed: Array<Record<string, unknown>>, model: Record<string, unknown>, cwd: string }} input Input.
 * @returns {Promise<{ handle: Record<string, unknown> } | { error: string }>} Result.
 */
async function createAgent(input) {
  const { ctx, parent, options, seed, model, cwd } = input;
  try {
    const handle = await ctx.agents.create({
      sessionId: options.childSessionId,
      seed,
      inheritedEventCount: 0,
      meta: { cwd, parentSession: parent.id, isSeeded: false },
      agentOptions: model,
    });
    return { handle };
  } catch (error) {
    return { error: error instanceof Error ? error.message : String(error) };
  }
}

/**
 * Create a seeded child under a journal lease.
 *
 * @param {Record<string, any>} ctx Context.
 * @param {Record<string, any>} parent Parent.
 * @param {{ handoffId: string, packageHash: string, childSessionId: string, requestId: string, journalPath?: string, owner?: string, ttlMs?: number, now?: number }} options Options.
 * @returns {Promise<Record<string, unknown>>} Child result or recovery.
 */
export async function createSeededChild(ctx, parent, options) {
  const { cwd, model } = source(ctx, parent);
  const file =
    options.journalPath ??
    path.join(cwd, ".handoff", "continue", `${options.handoffId}.json`);
  const owner = options.owner ?? `continue:${options.childSessionId}`;
  const now = options.now ?? Date.now();
  const lease = acquireLease(file, options.handoffId, {
    owner,
    ttlMs: options.ttlMs ?? 30_000,
    now,
  });
  let intent;
  try {
    const prepared = prepareChild(ctx, parent, options, cwd);
    intent = prepared.intent;
    appendEvent(file, options.handoffId, {
      type: "intent/created",
      data: {
        childSessionId: options.childSessionId,
        packageHash: options.packageHash,
        intent,
      },
    });
    assertFence(file, options.handoffId, lease.fencingToken, now);
    const created = await createAgent({
      ctx,
      parent,
      options,
      seed: prepared.seed,
      model,
      cwd,
    });
    if ("error" in created) {
      const recovery = recordCreateFailure(intent, created.error);
      appendEvent(file, options.handoffId, {
        type: "create/failed",
        data: { error: recovery.lastError },
      });
      return recovery;
    }
    appendEvent(file, options.handoffId, {
      type: "checkpoint/committed",
      data: { childSessionId: options.childSessionId },
    });
    return {
      ...intent,
      stage: stages.CHECKPOINT_COMMITTED,
      checkpointCommitted: true,
      handle: created.handle,
    };
  } finally {
    releaseQuietly(file, options.handoffId, {
      owner,
      fencingToken: lease.fencingToken,
    });
  }
}
