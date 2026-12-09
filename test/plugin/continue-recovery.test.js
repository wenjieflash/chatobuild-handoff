import assert from "node:assert/strict";
import test from "node:test";
import { reconcileChild } from "../../packages/dsh-handoff/continue-recovery.js";
import { stages } from "../../packages/dsh-handoff/continue.js";

await test("reconcile prefers live child", async () => {
  const result = await reconcileChild(
    {
      sessions: { get: () => ({ seq: 7 }) },
      agents: {
        resume: async () => {
          throw new Error("should not");
        },
      },
    },
    "child",
  );
  assert.equal(result.stage, stages.CHECKPOINT_COMMITTED);
  assert.equal(result.live, true);
  assert.equal(result.seq, 7);
});

await test("reconcile falls back to cold recovery", async () => {
  let resumed = false;
  const ctx = {
    sessions: {
      get: (/** @type {string} */ id) =>
        resumed && id === "child" ? { seq: 5 } : undefined,
    },
    agents: {
      resume: async () => {
        resumed = true;
        return { agent: { id: "child" }, dispose: async () => {} };
      },
    },
  };
  const result = await reconcileChild(ctx, "child");
  assert.equal(result.cold, true);
});

await test("missing child fails closed", async () => {
  const result = await reconcileChild(
    {
      sessions: { get: () => undefined },
      agents: {
        resume: async () => {
          throw new Error("missing");
        },
      },
    },
    "child",
  );
  assert.equal(result.stage, stages.RECOVERY_REQUIRED);
  assert.equal(result.cold, false);
});

await test("non-Error resume failure is normalized", async () => {
  const failure = { code: "x" };
  const result = await reconcileChild(
    {
      sessions: { get: () => undefined },
      agents: {
        resume: async () => {
          throw failure;
        },
      },
    },
    "child",
  );
  assert.equal(result.stage, stages.RECOVERY_REQUIRED);
  assert.equal(typeof result.error, "string");
});
