import { stages } from "./continue.js";

/**
 * Reconcile a preallocated child session after create uncertainty.
 *
 * @param {{ sessions: { get: Function }, agents: { resume: Function } }} ctx Context.
 * @param {string} childSessionId Child session id.
 * @returns {Promise<Record<string, unknown>>} Reconciliation result.
 */
export async function reconcileChild(ctx, childSessionId) {
  const live = ctx.sessions.get(childSessionId);
  if (live !== undefined) {
    return {
      stage: stages.CHECKPOINT_COMMITTED,
      childSessionId,
      live: true,
      seq: live.seq,
    };
  }
  try {
    const handle = await ctx.agents.resume({ resumeSessionId: childSessionId });
    const session = ctx.sessions.get(handle.agent.id);
    const result = {
      stage: stages.CHECKPOINT_COMMITTED,
      childSessionId,
      live: session !== undefined,
      cold: true,
      seq: session?.seq,
    };
    await handle.dispose();
    return result;
  } catch (error) {
    return {
      stage: stages.RECOVERY_REQUIRED,
      childSessionId,
      live: false,
      cold: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}
