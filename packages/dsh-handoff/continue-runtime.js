import { createIntent, recordCreateFailure, stages } from "./continue.js";

/**
 * Build the structural seed required by cold-safe continuation.
 *
 * @param {{ sessions: { create: Function } }} ctx Context.
 * @param {{ cwd: string, handoffId: string, packageHash: string, requestId: string }} input Seed input.
 * @returns {Array<Record<string, unknown>>} Seed events.
 */
export function buildStructuralSeed(ctx, input) {
  const source = ctx.sessions.create(`seed-source-${input.requestId}`, {
    meta: { cwd: input.cwd },
  });
  source.append("turn/start", { turn: 1 });
  source.append("step/start", { turn: 1, step: 1 });
  source.append(
    "system/message",
    {
      turn: 1,
      step: 1,
      message: {
        id: `seed-system-${input.requestId}`,
        role: "system",
        source: { kind: "system-prompt" },
        content: [],
      },
    },
    { surfaceOp: "append" },
  );
  source.append(
    "user/message",
    {
      id: `seed-checkpoint-${input.requestId}`,
      role: "user",
      source: { kind: "user" },
      content: [
        {
          type: "text",
          text: `${input.handoffId}:${input.packageHash}:${input.requestId}`,
        },
      ],
    },
    { surfaceOp: "append" },
  );
  const seed = [...source.snapshotEvents()];
  source[Symbol.dispose]?.();
  return seed;
}

/**
 * @typedef {{ intent: Record<string, unknown>, handle: Record<string, unknown>, preset: string }} CreatedChild
 */

/**
 * Resolve source route/policy and create the child.
 *
 * @param {Record<string, any>} ctx Context.
 * @param {Record<string, any>} parent Parent Agent.
 * @param {{ handoffId: string, packageHash: string, prompt: string, childSessionId: string, requestId: string }} options Options.
 * @returns {Promise<CreatedChild | { recovery: Record<string, unknown> }>} Intent or recovery.
 */
async function createChild(ctx, parent, options) {
  const parentSession = parent.session;
  const cwd = parentSession.header.cwd;
  const model = parent.model?.current?.();
  const preset = ctx.permissionPresets?.current?.(parentSession);
  if (cwd === undefined || model === undefined || preset === undefined) {
    throw new Error("source cwd/model/preset is unavailable");
  }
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
  try {
    const handle = await ctx.agents.create({
      sessionId: options.childSessionId,
      seed,
      inheritedEventCount: 0,
      meta: { cwd, parentSession: parent.id, isSeeded: false },
      agentOptions: model,
    });
    return { intent, handle, preset };
  } catch (error) {
    return {
      recovery: recordCreateFailure(
        intent,
        error instanceof Error ? error.message : String(error),
      ),
    };
  }
}

/**
 * Copy and verify the permission preset.
 *
 * @param {Record<string, any>} ctx Context.
 * @param {string} childSessionId Child id.
 * @param {string} preset Preset.
 * @returns {void}
 */
function copyPolicy(ctx, childSessionId, preset) {
  const child = ctx.sessions.get(childSessionId);
  ctx.permissionPresets.set(child, preset);
  if (ctx.permissionPresets.current(child) !== preset) {
    throw new Error("permission preset copy mismatch");
  }
}

/**
 * Create a child with a checkpoint seed and copy route/policy.
 *
 * @param {Record<string, any>} ctx Context.
 * @param {Record<string, any>} parent Parent Agent.
 * @param {{ handoffId: string, packageHash: string, prompt: string, childSessionId: string, requestId: string }} options Continue options.
 * @returns {Promise<Record<string, unknown>>} Continue result.
 */
export async function continueAgent(ctx, parent, options) {
  const created = await createChild(ctx, parent, options);
  if ("recovery" in created) {
    return created.recovery;
  }
  copyPolicy(ctx, options.childSessionId, created.preset);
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
  return {
    ...created.intent,
    stage: receipt.accepted ? stages.PROMPT_ACCEPTED : stages.RECOVERY_REQUIRED,
    childSessionId: options.childSessionId,
    checkpointCommitted: true,
    promptAccepted: receipt.accepted === true,
    handle: created.handle,
  };
}
