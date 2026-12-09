import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { prepareHandoff } from "../../packages/dsh-handoff/handoff-prepare.js";

await test("prepare writes a verified package and review card", async () => {
  const cwd = await mkdtemp(path.join(tmpdir(), "handoff-prepare-"));
  const session = {
    id: "session-test",
    header: { cwd },
    deriveMessages: () => [
      {
        role: "user",
        content: [{ type: "text", text: "Keep the release immutable." }],
      },
      {
        role: "assistant",
        content: [{ type: "text", text: "Validation passed." }],
      },
    ],
  };
  const result = await prepareHandoff(session, { maxMessages: 10 });
  assert.match(result.packageHash, /^sha256:[0-9a-f]{64}$/);
  assert.match(
    await readFile(path.join(result.packageDir, "handoff.md"), "utf8"),
    /# DSH 会话交接/,
  );
  assert.match(await readFile(result.reviewPath, "utf8"), /人工审核卡/);
  assert.match(result.reviewPrompt, /不是自动 Continue 授权/);
  await rm(cwd, { recursive: true, force: true });
});

await test("prepare fails on an empty session", async () => {
  const cwd = await mkdtemp(path.join(tmpdir(), "handoff-prepare-"));
  await assert.rejects(
    () =>
      prepareHandoff({ id: "s", header: { cwd }, deriveMessages: () => [] }),
    /no textual messages/,
  );
  await rm(cwd, { recursive: true, force: true });
});

await test("prepare tool executes and renders", async () => {
  const cwd = await mkdtemp(path.join(tmpdir(), "handoff-prepare-tool-"));
  /** @type {Record<string, any> | undefined} */
  let tool;
  const { apply } = await import("../../packages/dsh-handoff/index.js");
  apply({
    tools: {
      /**
       * @param {Record<string, any>} value Definition.
       * @returns {() => void} Disposer.
       */
      register(value) {
        if (value.name === "handoff_prepare") {
          tool = value;
        }
        return () => {};
      },
    },
  });
  assert.ok(tool);
  const session = {
    id: "session-tool",
    header: { cwd },
    deriveMessages: () => [
      { role: "user", content: [{ type: "text", text: "hello" }] },
    ],
  };
  const result = await tool.execute({}, { agent: { session } });
  assert.match(result.packageHash, /^sha256:/);
  assert.match(tool.output.render({}, result)[0].text, /handoff prepared/);
  await rm(cwd, { recursive: true, force: true });
});

await test("all tool render metadata is callable", async () => {
  const tools = new Map();
  const { apply } = await import("../../packages/dsh-handoff/index.js");
  apply(
    {
      tools: {
        /**
         * @param {Record<string, any>} value Definition.
         * @returns {() => void} Disposer.
         */
        register(value) {
          tools.set(value.name, value);
          return () => {};
        },
      },
    },
    { enableContinue: true },
  );
  assert.deepEqual(tools.get("handoff_preview").output.presentationMeta(), {});
  assert.deepEqual(tools.get("handoff_prepare").output.presentationMeta(), {});
  assert.deepEqual(tools.get("handoff_continue").output.presentationMeta(), {});
  const session = {
    id: "s",
    header: { cwd: "/tmp" },
    snapshotEvents: () => [],
    deriveMessages: () => [
      { role: "user", content: [{ type: "text", text: "hi" }] },
    ],
  };
  const preview = await tools
    .get("handoff_preview")
    .execute({}, { agent: { session } });
  assert.match(
    tools.get("handoff_preview").output.render({}, preview)[0].text,
    /handoff preview/,
  );
});

await test("prepare skips empty messages", async () => {
  const cwd = await mkdtemp(path.join(tmpdir(), "handoff-prepare-empty-"));
  const result = await prepareHandoff(
    {
      id: "s",
      header: { cwd },
      deriveMessages: () => [
        { role: "user", content: [] },
        { role: "assistant", content: [{ type: "text", text: "kept" }] },
      ],
    },
    { maxMessages: 5 },
  );
  assert.match(result.packageHash, /^sha256:/);
  await rm(cwd, { recursive: true, force: true });
});

await test("prepare fails closed without a session cwd", async () => {
  await assert.rejects(
    () =>
      prepareHandoff({
        id: "s",
        header: {},
        deriveMessages: () => [{ content: [] }],
      }),
    /session cwd is unavailable/,
  );
});
