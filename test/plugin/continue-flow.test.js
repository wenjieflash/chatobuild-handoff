import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import {
  abandonContinue,
  continueFlow,
} from "../../packages/dsh-handoff/continue-flow.js";
import {
  appendEvent,
  ensureJournal,
} from "../../packages/dsh-handoff/journal/index.js";

const parent = {
  id: "parent",
  session: { header: { cwd: "/tmp" } },
  model: { current: () => ({ provider: "deepseek", model: "deepseek-chat" }) },
};

const child = () => {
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

const ctx = (
  /** @type {Record<string, any>} */ session,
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
    sessions: { create: () => source, get: () => session },
    agents: {
      create: async () => ({
        agent: { id: "child", session },
        dispose: async () => {},
      }),
    },
    sessionController: { prompt },
  };
};

await test("continue flow linearizes once and is idempotent when ready", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "continue-flow-"));
  const session = child();
  let prompts = 0;
  try {
    const options = {
      handoffId: "h",
      packageHash: "p",
      childSessionId: "child",
      requestId: "r",
      checkpoint: "summary",
      prompt: "go",
      cwd: dir,
      journalPath: path.join(dir, "journal.json"),
    };
    const first = await continueFlow(
      ctx(session, async () => {
        prompts += 1;
        return { accepted: true };
      }),
      parent,
      options,
    );
    assert.equal(first.stage, "CONTINUATION_READY");
    const second = await continueFlow(
      ctx(session, async () => {
        prompts += 1;
        return { accepted: true };
      }),
      parent,
      options,
    );
    assert.equal(second.stage, "CONTINUATION_READY");
    assert.equal(prompts, 1);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

await test("rejected prompt does not become ready", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "continue-flow-reject-"));
  try {
    const result = await continueFlow(
      ctx(child(), async () => ({ accepted: false })),
      parent,
      {
        handoffId: "h",
        packageHash: "p",
        childSessionId: "child",
        requestId: "r",
        checkpoint: "summary",
        prompt: "go",
        cwd: dir,
        journalPath: path.join(dir, "journal.json"),
      },
    );
    assert.equal(result.stage, "RECOVERY_REQUIRED");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

await test("abandon is idempotent and blocks prompt", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "continue-flow-abandon-"));
  const journalPath = path.join(dir, "journal.json");
  let prompts = 0;
  try {
    ensureJournal(journalPath, "h");
    const abandoned = abandonContinue({
      handoffId: "h",
      cwd: dir,
      journalPath,
      reason: "test",
    });
    assert.equal(abandoned.stage, "ABANDONED");
    assert.equal(
      abandonContinue({ handoffId: "h", cwd: dir, journalPath }).stage,
      "ABANDONED",
    );
    const result = await continueFlow(
      ctx(child(), async () => {
        prompts += 1;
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
        cwd: dir,
        journalPath,
      },
    );
    assert.equal(result.stage, "ABANDONED");
    assert.equal(prompts, 0);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

await test("child intent without reconciliation fails closed", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "continue-flow-intent-"));
  const journalPath = path.join(dir, "journal.json");
  try {
    appendEvent(journalPath, "h", {
      type: "intent/created",
      data: { childSessionId: "child", packageHash: "p" },
    });
    const result = await continueFlow(
      ctx(child(), async () => ({ accepted: true })),
      parent,
      {
        handoffId: "h",
        packageHash: "p",
        childSessionId: "child",
        requestId: "r",
        checkpoint: "summary",
        prompt: "go",
        cwd: dir,
        journalPath,
      },
    );
    assert.equal(result.stage, "RECOVERY_REQUIRED");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

await test("abandon rejects a ready continuation", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "continue-flow-ready-"));
  const journalPath = path.join(dir, "journal.json");
  try {
    ensureJournal(journalPath, "h");
    appendEvent(journalPath, "h", { type: "prompt/accepted", data: {} });
    appendEvent(journalPath, "h", { type: "continuation/ready", data: {} });
    assert.throws(
      () => abandonContinue({ handoffId: "h", cwd: dir, journalPath }),
      /cannot abandon/,
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

await test("accepted prompt resumes to ready without re-prompting", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "continue-flow-accepted-"));
  const journalPath = path.join(dir, "journal.json");
  let prompts = 0;
  try {
    appendEvent(journalPath, "h", {
      type: "intent/created",
      data: { childSessionId: "child", packageHash: "p" },
    });
    appendEvent(journalPath, "h", { type: "checkpoint/committed", data: {} });
    appendEvent(journalPath, "h", { type: "prompt/accepted", data: {} });
    const result = await continueFlow(
      ctx(child(), async () => {
        prompts += 1;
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
        cwd: dir,
        journalPath,
      },
    );
    assert.equal(result.stage, "CONTINUATION_READY");
    assert.equal(prompts, 0);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

await test("committed state with absent child requires recovery", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "continue-flow-absent-"));
  const journalPath = path.join(dir, "journal.json");
  try {
    appendEvent(journalPath, "h", {
      type: "intent/created",
      data: { childSessionId: "child", packageHash: "p" },
    });
    appendEvent(journalPath, "h", { type: "checkpoint/committed", data: {} });
    const missing = {
      ...ctx(child(), async () => ({ accepted: true })),
      sessions: {
        get: () => undefined,
        create: () => ({
          append() {},
          snapshotEvents: () => [],
          [Symbol.dispose]: () => {},
        }),
      },
    };
    const result = await continueFlow(missing, parent, {
      handoffId: "h",
      packageHash: "p",
      childSessionId: "child",
      requestId: "r",
      checkpoint: "summary",
      prompt: "go",
      cwd: dir,
      journalPath,
    });
    assert.equal(result.stage, "RECOVERY_REQUIRED");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

await test("continue and abandon require cwd", async () => {
  await assert.rejects(
    () =>
      continueFlow(
        ctx(child(), async () => ({ accepted: true })),
        { ...parent, session: { header: {} } },
        {
          handoffId: "h",
          packageHash: "p",
          childSessionId: "child",
          requestId: "r",
          checkpoint: "summary",
          prompt: "go",
        },
      ),
    /source cwd/,
  );
  assert.throws(() => abandonContinue({ handoffId: "h" }), /cwd is required/);
});

await test("committed checkpoint with a live child prompts and becomes ready", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "continue-flow-committed-"));
  const journalPath = path.join(dir, "journal.json");
  const session = child();
  let prompts = 0;
  try {
    appendEvent(journalPath, "h", {
      type: "intent/created",
      data: { childSessionId: "child", packageHash: "p" },
    });
    appendEvent(journalPath, "h", { type: "checkpoint/committed", data: {} });
    const result = await continueFlow(
      ctx(session, async () => {
        prompts += 1;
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
        cwd: dir,
        journalPath,
      },
    );
    assert.equal(result.stage, "CONTINUATION_READY");
    assert.equal(prompts, 1);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
