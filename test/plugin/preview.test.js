import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { apply } from "../../packages/dsh-handoff/index.js";
import { writeReview } from "../../packages/dsh-handoff/review.js";

await test("preview is bounded and read-only", async () => {
  /** @type {{ name: string, execute: (args: Record<string, unknown>, exec: Record<string, unknown>) => Promise<unknown> } | undefined} */
  let definition;
  const ctx = {
    tools: {
      /**
       * @param {Record<string, unknown>} value Definition.
       * @returns {() => void} Disposer.
       */
      register(value) {
        if (value.name === "handoff_preview") {
          definition =
            /** @type {{ name: string, execute: (args: Record<string, unknown>, exec: Record<string, unknown>) => Promise<unknown> }} */ (
              value
            );
        }
        return () => {};
      },
    },
  };
  apply(ctx);
  assert.ok(definition);
  assert.equal(definition.name, "handoff_preview");
  const result = await definition.execute(
    { maxMessages: 2 },
    {
      agent: {
        session: {
          id: "session-test",
          snapshotEvents: () => [{}, {}, {}],
          deriveMessages: () => [
            { role: "user", content: [{ type: "text", text: "one" }] },
            { role: "assistant", content: [{ type: "text", text: "two" }] },
            { role: "user", content: [{ type: "text", text: "three" }] },
          ],
        },
      },
    },
  );
  assert.deepEqual(result, {
    sessionId: "session-test",
    eventCount: 3,
    messageCount: 2,
    messages: [
      { role: "assistant", text: "two" },
      { role: "user", text: "three" },
    ],
  });
});

/**
 * Build a registered definition.
 *
 * @typedef {{ name: string, execute: (args: Record<string, unknown>, exec: Record<string, unknown>) => Promise<Record<string, unknown>>, output: { render: (args: Record<string, unknown>, value: { messageCount: number, eventCount: number }) => Array<{ type: string, text: string }> } }} Definition
 * @returns {Definition} Definition.
 */
function registered() {
  let definition;
  apply({
    tools: {
      register(value) {
        if (value.name === "handoff_preview") {
          definition = value;
        }
        return () => {};
      },
    },
  });
  assert.ok(definition);
  return definition;
}

await test("preview requires an agent", async () => {
  const definition = registered();
  await assert.rejects(
    () => definition.execute({}, {}),
    /requires a live Agent/,
  );
});

await test("preview clamps limits and tolerates unknown content", async () => {
  const definition = registered();
  const result = await definition.execute(
    { maxMessages: 99 },
    {
      agent: {
        session: {
          id: "s",
          snapshotEvents: () => [],
          deriveMessages: () => [{ role: "user", content: [] }],
        },
      },
    },
  );
  assert.equal(result.messageCount, 1);
  assert.deepEqual(result.messages, [{ role: "user", text: "" }]);
});

await test("preview handles missing role/content and lower clamp", async () => {
  const definition = registered();
  const result = await definition.execute(
    { maxMessages: 0 },
    {
      agent: {
        session: {
          id: "s",
          snapshotEvents: () => [],
          deriveMessages: () => [{ content: null }],
        },
      },
    },
  );
  assert.deepEqual(result.messages, [{ role: "unknown", text: "" }]);
});

await test("preview defaults to six messages", async () => {
  const definition = registered();
  const result = await definition.execute(
    {},
    {
      agent: {
        session: {
          id: "s",
          snapshotEvents: () => [],
          deriveMessages: () =>
            Array.from({ length: 8 }, (_, index) => ({
              role: "user",
              content: [{ type: "text", text: String(index) }],
            })),
        },
      },
    },
  );
  assert.equal(result.messageCount, 6);
});

await test("preview render is bounded text", () => {
  const definition = registered();
  assert.deepEqual(
    definition.output.render({}, { messageCount: 2, eventCount: 3 }),
    [{ type: "text", text: "handoff preview: 2 messages / 3 events" }],
  );
});

await test("continue tool is disabled by default and enabled by config", () => {
  /** @type {string[]} */
  const names = [];
  apply({
    tools: {
      /**
       * @param {Record<string, unknown>} value Definition.
       * @returns {() => void} Disposer.
       */
      register(value) {
        names.push(String(value.name));
        return () => {};
      },
    },
  });
  assert.deepEqual(names, [
    "handoff_preview",
    "handoff_prepare",
    "handoff_review",
  ]);
  names.length = 0;
  apply(
    {
      tools: {
        /**
         * @param {Record<string, unknown>} value Definition.
         * @returns {() => void} Disposer.
         */
        register(value) {
          names.push(String(value.name));
          return () => {};
        },
      },
      /**
       * @param {string[]} _deps Dependencies.
       * @param {Function} callback Callback.
       */
      inject(_deps, callback) {
        callback(this);
      },
    },
    { enableContinue: true },
  );
  assert.deepEqual(names, [
    "handoff_preview",
    "handoff_prepare",
    "handoff_review",
    "handoff_continue",
  ]);
});

// eslint-disable-next-line max-lines-per-function -- fixture setup is explicit
await test("continue tool executes with the runtime core", async () => {
  /** @type {Record<string, any> | undefined} */
  let tool;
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
  const cwd = await mkdtemp(path.join(tmpdir(), "preview-continue-"));
  /** @type {Array<Record<string, any>>} */
  const checkpointMessages = [];
  const child = {
    id: "child",
    header: { cwd },
    append(
      /** @type {string} */ _type,
      /** @type {Record<string, any>} */ data,
    ) {
      checkpointMessages.push(data);
    },
    deriveMessages: () => checkpointMessages,
  };
  const ctx = {
    tools: {
      /**
       * @param {Record<string, unknown>} value Definition.
       * @returns {() => void} Disposer.
       */
      register(value) {
        if (value.name === "handoff_continue") {
          tool = /** @type {Record<string, any>} */ (value);
        }
        return () => {};
      },
    },
    sessions: { create: () => source, get: () => child },
    agents: {
      create: async () => ({
        agent: { id: "child", session: child },
        dispose: async () => {},
      }),
    },
    permissionPresets: { current: () => "workspace-write", set: () => {} },
    inject(/** @type {string[]} */ _deps, /** @type {Function} */ callback) {
      callback(ctx);
    },
    sessionController: { prompt: async () => ({ accepted: true }) },
  };
  apply(ctx, { enableContinue: true });
  assert.ok(tool);
  const parent = {
    id: "parent",
    session: { header: { cwd } },
    model: {
      current: () => ({ provider: "deepseek", model: "deepseek-chat" }),
    },
  };
  await writeReview({
    cwd,
    handoffId: "h",
    packageHash: "p",
    decision: "approved",
  });
  const result = await tool.execute(
    {
      handoffId: "h",
      packageHash: "p",
      prompt: "go",
      childSessionId: "child",
      requestId: "r",
    },
    { agent: parent },
  );
  await rm(cwd, { recursive: true, force: true });
  assert.equal(result.stage, "CONTINUATION_READY");
  assert.match(tool.output.render({}, result)[0].text, /handoff continue/);
});
