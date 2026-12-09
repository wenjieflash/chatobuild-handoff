import assert from "node:assert/strict";
import test from "node:test";
import { apply } from "../../packages/dsh-handoff/index.js";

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
        definition =
          /** @type {{ name: string, execute: (args: Record<string, unknown>, exec: Record<string, unknown>) => Promise<unknown> }} */ (
            value
          );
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
        definition = value;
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
