import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { continueFlow } from "../../packages/dsh-handoff/continue-flow.js";
import { reconcileJournal } from "../../packages/dsh-handoff/journal-recovery.js";
import {
  acquireLease,
  assertFence,
} from "../../packages/dsh-handoff/journal/lease.js";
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

const context = (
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
      resume: async () => {
        throw new Error("absent");
      },
    },
    sessionController: { prompt },
  };
};

const setup = async (/** @type {string} */ dir) => {
  const file = path.join(dir, "journal.json");
  ensureJournal(file, "h");
  return file;
};

await test("matrix: CHILD_INTENT live child reconciles then prompts once", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "crash-matrix-"));
  try {
    const file = await setup(dir);
    appendEvent(file, "h", {
      type: "intent/created",
      data: { childSessionId: "child", packageHash: "p" },
    });
    const session = child();
    const state = await reconcileJournal(
      {
        sessions: { get: () => session },
        agents: {
          resume: async () => {
            throw new Error("no");
          },
        },
      },
      { cwd: dir, handoffId: "h", journalPath: file },
    );
    assert.equal(state.stage, "CHECKPOINT_COMMITTED");
    let prompts = 0;
    const result = await continueFlow(
      context(session, async () => {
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
        journalPath: file,
      },
    );
    assert.equal(result.stage, "CONTINUATION_READY");
    assert.equal(prompts, 1);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

await test("matrix: absent child stays recovery and never prompts", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "crash-matrix-absent-"));
  try {
    const file = await setup(dir);
    appendEvent(file, "h", {
      type: "intent/created",
      data: { childSessionId: "child", packageHash: "p" },
    });
    const ctx = context(child(), async () => {
      throw new Error("prompt must not run");
    });
    /** @type {any} */ (ctx).sessions.get = () => undefined;
    const state = await reconcileJournal(ctx, {
      cwd: dir,
      handoffId: "h",
      journalPath: file,
    });
    assert.equal(state.stage, "RECOVERY_REQUIRED");
    let prompts = 0;
    const result = await continueFlow(
      context(child(), async () => {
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
        journalPath: file,
      },
    );
    assert.equal(result.stage, "RECOVERY_REQUIRED");
    assert.equal(prompts, 0);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

await test("matrix: PROMPT_ACCEPTED and CONTINUATION_READY do not re-prompt", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "crash-matrix-ready-"));
  try {
    const file = await setup(dir);
    appendEvent(file, "h", {
      type: "intent/created",
      data: { childSessionId: "child", packageHash: "p" },
    });
    appendEvent(file, "h", { type: "checkpoint/committed", data: {} });
    appendEvent(file, "h", { type: "prompt/accepted", data: {} });
    let prompts = 0;
    const first = await continueFlow(
      context(child(), async () => {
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
        journalPath: file,
      },
    );
    assert.equal(first.stage, "CONTINUATION_READY");
    const second = await continueFlow(
      context(child(), async () => {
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
        journalPath: file,
      },
    );
    assert.equal(second.stage, "CONTINUATION_READY");
    assert.equal(prompts, 0);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

await test("matrix: expired lease is fenced and a new owner gets a higher token", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "crash-matrix-lease-"));
  try {
    const file = await setup(dir);
    const old = acquireLease(file, "h", { owner: "old", ttlMs: 10, now: 0 });
    const next = acquireLease(file, "h", {
      owner: "new",
      ttlMs: 1000,
      now: 11,
    });
    assert.ok(next.fencingToken > old.fencingToken);
    assert.throws(
      () => assertFence(file, "h", old.fencingToken, 12),
      /stale fencing token/,
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

await test("matrix: corrupt journal fails closed before any action", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "crash-matrix-corrupt-"));
  try {
    const file = path.join(dir, "journal.json");
    await writeFile(file, "{not-json", "utf8");
    let prompts = 0;
    await assert.rejects(
      () =>
        continueFlow(
          context(child(), async () => {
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
            journalPath: file,
          },
        ),
      /journal is not valid JSON/,
    );
    assert.equal(prompts, 0);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
