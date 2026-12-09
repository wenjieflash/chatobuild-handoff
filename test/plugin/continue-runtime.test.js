import assert from "node:assert/strict";
import test from "node:test";
import {
  buildStructuralSeed,
  continueAgent,
} from "../../packages/dsh-handoff/continue-runtime.js";
import { stages } from "../../packages/dsh-handoff/continue.js";

const fakeCtx = (overrides = {}) => {
  const source = {
    append() {},
    snapshotEvents: () => [
      { type: "turn/start" },
      { type: "step/start" },
      { type: "system/message" },
      { type: "user/message" },
    ],
    [Symbol.dispose]: () => {},
  };
  const child = { id: "child", header: { cwd: "/tmp" } };
  return {
    sessions: { create: () => source, get: () => child },
    agents: {
      create: async () => ({
        agent: { id: "child", session: { header: { cwd: "/tmp" } } },
        dispose: async () => {},
      }),
    },
    permissionPresets: {
      current: () => "workspace-write",
      set: () => {},
      catalog: () => ({}),
    },
    sessionController: { prompt: async () => ({ accepted: true }) },
    ...overrides,
  };
};
const parent = {
  id: "parent",
  session: { header: { cwd: "/tmp" } },
  model: { current: () => ({ provider: "deepseek", model: "deepseek-chat" }) },
};

await test("runtime builds structural seed and accepts prompt", async () => {
  const result = await continueAgent(fakeCtx(), parent, {
    handoffId: "h",
    packageHash: "p",
    prompt: "go",
    childSessionId: "child",
    requestId: "r",
  });
  assert.equal(result.stage, stages.PROMPT_ACCEPTED);
  assert.equal(result.checkpointCommitted, true);
});

await test("runtime create failure returns recovery without retry", async () => {
  const result = await continueAgent(
    fakeCtx({
      agents: {
        create: async () => {
          throw new Error("forced");
        },
      },
    }),
    parent,
    {
      handoffId: "h",
      packageHash: "p",
      prompt: "go",
      childSessionId: "child",
      requestId: "r",
    },
  );
  assert.equal(result.stage, stages.RECOVERY_REQUIRED);
  assert.equal(result.retryAllowed, false);
});

await test("seed source is structural", () => {
  const seed = buildStructuralSeed(
    {
      sessions: {
        create: () => ({
          append() {},
          snapshotEvents: () => [
            { type: "turn/start" },
            { type: "step/start" },
            { type: "system/message" },
            { type: "user/message" },
          ],
          [Symbol.dispose]: () => {},
        }),
      },
    },
    { cwd: "/tmp", handoffId: "h", packageHash: "p", requestId: "r" },
  );
  assert.deepEqual(
    seed.map((event) => event.type),
    ["turn/start", "step/start", "system/message", "user/message"],
  );
});

await test("runtime fails closed without source model", async () => {
  await assert.rejects(
    () =>
      continueAgent(
        fakeCtx(),
        { id: "p", session: { header: { cwd: "/tmp" } } },
        {
          handoffId: "h",
          packageHash: "p",
          prompt: "go",
          childSessionId: "child",
          requestId: "r",
        },
      ),
    /source cwd\/model\/preset/,
  );
});

await test("runtime rejects permission copy mismatch", async () => {
  const ctx = fakeCtx({
    permissionPresets: {
      current: (/** @type {{ id: string }} */ session) =>
        session.id === "child" ? "read-only" : "workspace-write",
      set: () => {},
      catalog: () => ({}),
    },
  });
  await assert.rejects(
    () =>
      continueAgent(ctx, parent, {
        handoffId: "h",
        packageHash: "p",
        prompt: "go",
        childSessionId: "child",
        requestId: "r",
      }),
    /permission preset copy mismatch/,
  );
});

await test("runtime marks rejected prompt as recovery", async () => {
  const ctx = fakeCtx({
    sessionController: { prompt: async () => ({ accepted: false }) },
  });
  const result = await continueAgent(ctx, parent, {
    handoffId: "h",
    packageHash: "p",
    prompt: "go",
    childSessionId: "child",
    requestId: "r",
  });
  assert.equal(result.stage, stages.RECOVERY_REQUIRED);
});

await test("non-Error create failure is normalized", async () => {
  const failure = { code: "x" };
  const ctx = fakeCtx({
    agents: {
      create: async () => {
        throw failure;
      },
    },
  });
  const result = await continueAgent(ctx, parent, {
    handoffId: "h",
    packageHash: "p",
    prompt: "go",
    childSessionId: "child",
    requestId: "r",
  });
  assert.equal(result.stage, stages.RECOVERY_REQUIRED);
  assert.equal(typeof result.lastError, "string");
});
