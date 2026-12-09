import assert from "node:assert/strict";
import test from "node:test";
import {
  createIntent,
  markReady,
  reconcileCreate,
  recordCreateFailure,
  recordPromptAccepted,
  stages,
} from "../../packages/dsh-handoff/continue.js";

const base = () =>
  createIntent({
    handoffId: "h",
    packageHash: "sha256:1",
    childSessionId: "child",
    promptRequestId: "req",
    seed: ["turn/start"],
  });

await test("create failure requires reconciliation and forbids retry", () => {
  const intent = recordCreateFailure(base(), "setup failed");
  assert.equal(intent.stage, stages.RECOVERY_REQUIRED);
  assert.equal(intent.retryAllowed, false);
  assert.equal(intent.expectedChildSessionId, "child");
  assert.throws(
    () => reconcileCreate(intent, { live: false, cold: false }),
    /absent/,
  );
  assert.equal(
    reconcileCreate(intent, { live: false, cold: true }).stage,
    stages.CHECKPOINT_COMMITTED,
  );
});

await test("accepted prompt is not ready until durable checkpoint", () => {
  const accepted = recordPromptAccepted(base(), { accepted: true });
  assert.equal(accepted.stage, stages.PROMPT_ACCEPTED);
  assert.equal(markReady(accepted).stage, stages.CONTINUATION_READY);
});

await test("empty seed and rejected prompt fail closed", () => {
  assert.throws(
    () =>
      createIntent({
        handoffId: "h",
        packageHash: "p",
        childSessionId: "c",
        promptRequestId: "r",
        seed: [],
      }),
    /seed/,
  );
  assert.throws(
    () => recordPromptAccepted(base(), { accepted: false }),
    /not accepted/,
  );
});
