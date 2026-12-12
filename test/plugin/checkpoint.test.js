import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { continueWithCheckpoint } from "../../packages/dsh-handoff/checkpoint.js";

const parent = {
  id: "parent",
  session: { header: { cwd: "/tmp" } },
  model: { current: () => ({ provider: "deepseek", model: "deepseek-chat" }) },
};

const ctx = (
  /** @type {Record<string, any>} */ child,
  /** @type {Function} */ prompt,
) => {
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
  return {
    sessions: { create: () => source, get: () => child },
    agents: {
      create: async () => ({
        agent: { id: "child", session: child },
        dispose: async () => {},
      }),
    },
    sessionController: { prompt },
  };
};

const childWithCheckpoint = () => {
  /** @type {Array<Record<string, any>>} */
  const messages = [];
  return {
    id: "child",
    append(
      /** @type {string} */ _type,
      /** @type {Record<string, any>} */ data,
    ) {
      messages.push(data);
    },
    deriveMessages: () => messages,
  };
};

await test("checkpoint is written and prompt is queued only after validation", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "checkpoint-"));
  const child = childWithCheckpoint();
  /** @type {Array<Array<any>>} */
  const calls = [];
  try {
    const result = await continueWithCheckpoint(
      ctx(child, async (/** @type {Array<any>} */ ...args) => {
        calls.push(args);
        return { accepted: true };
      }),
      parent,
      {
        handoffId: "h",
        packageHash: "p",
        childSessionId: "child",
        requestId: "r",
        checkpoint: "summary",
        prompt: "go",
        journalPath: path.join(dir, "journal.json"),
      },
    );
    assert.equal(result.stage, "PROMPT_ACCEPTED");
    assert.equal(calls.length, 1);
    assert.equal(
      child.deriveMessages().filter((message) => message.id === "checkpoint-r")
        .length,
      1,
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

await test("checkpoint mismatch blocks prompt", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "checkpoint-fail-"));
  const child = { id: "child", append() {}, deriveMessages: () => [] };
  let prompted = false;
  try {
    const result = await continueWithCheckpoint(
      ctx(child, async () => {
        prompted = true;
        return { accepted: true };
      }),
      parent,
      {
        handoffId: "h",
        packageHash: "p",
        childSessionId: "child",
        requestId: "r",
        checkpoint: "summary",
        prompt: "go",
        journalPath: path.join(dir, "journal.json"),
      },
    );
    assert.equal(result.stage, "RECOVERY_REQUIRED");
    assert.equal(prompted, false);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

await test("rejected prompt is recovery", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "checkpoint-reject-"));
  const child = childWithCheckpoint();
  try {
    const result = await continueWithCheckpoint(
      ctx(child, async () => ({ accepted: false })),
      parent,
      {
        handoffId: "h",
        packageHash: "p",
        childSessionId: "child",
        requestId: "r",
        checkpoint: "summary",
        prompt: "go",
        journalPath: path.join(dir, "journal.json"),
      },
    );
    assert.equal(result.stage, "RECOVERY_REQUIRED");
    assert.equal(result.promptAccepted, false);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

await test("missing checkpoint is rejected before child creation", async () => {
  let created = false;
  const base = ctx(childWithCheckpoint(), async () => ({ accepted: true }));
  base.agents.create = async () => {
    created = true;
    return {
      agent: { id: "child", session: childWithCheckpoint() },
      dispose: async () => {},
    };
  };
  await assert.rejects(
    () =>
      continueWithCheckpoint(base, parent, {
        handoffId: "h",
        packageHash: "p",
        childSessionId: "child",
        requestId: "r",
        checkpoint: "",
        prompt: "go",
      }),
    /checkpoint is required/,
  );
  assert.equal(created, false);
});

await test("checkpoint hash mismatch blocks prompt", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "checkpoint-tamper-"));
  const child = {
    id: "child",
    append(
      /** @type {string} */ _type,
      /** @type {Record<string, any>} */ data,
    ) {
      if (Array.isArray(data.content)) {
        data.content[0].text = "tampered";
      }
    },
    deriveMessages: () => [
      { id: "checkpoint-r", content: [{ type: "text", text: "tampered" }] },
    ],
  };
  let prompted = false;
  try {
    const result = await continueWithCheckpoint(
      ctx(child, async () => {
        prompted = true;
        return { accepted: true };
      }),
      parent,
      {
        handoffId: "h",
        packageHash: "p",
        childSessionId: "child",
        requestId: "r",
        checkpoint: "summary",
        prompt: "go",
        journalPath: path.join(dir, "journal.json"),
      },
    );
    assert.equal(result.stage, "RECOVERY_REQUIRED");
    assert.equal(prompted, false);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

await test("existing valid checkpoint is reused without duplication", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "checkpoint-existing-"));
  let appended = false;
  const child = {
    id: "child",
    append(
      /** @type {string} */ _type,
      /** @type {Record<string, any>} */ data,
    ) {
      if (data.id === "checkpoint-r") {
        appended = true;
      }
    },
    deriveMessages: () => [
      { id: "checkpoint-r", content: [{ type: "text", text: "summary" }] },
    ],
  };
  try {
    const result = await continueWithCheckpoint(
      ctx(child, async () => ({ accepted: true })),
      parent,
      {
        handoffId: "h",
        packageHash: "p",
        childSessionId: "child",
        requestId: "r",
        checkpoint: "summary",
        prompt: "go",
        journalPath: path.join(dir, "journal.json"),
      },
    );
    assert.equal(result.stage, "PROMPT_ACCEPTED");
    assert.equal(appended, false);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

await test("checkpoint works without a journal path for isolated use", async () => {
  const child = childWithCheckpoint();
  const result = await continueWithCheckpoint(
    ctx(child, async () => ({ accepted: true })),
    parent,
    {
      handoffId: "h",
      packageHash: "p",
      childSessionId: "child",
      requestId: "r",
      checkpoint: "summary",
      prompt: "go",
    },
  );
  assert.equal(result.stage, "PROMPT_ACCEPTED");
});
