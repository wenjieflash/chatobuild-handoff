import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { continueFlow } from "../../packages/dsh-handoff/continue-flow.js";
import { reconcileJournal } from "../../packages/dsh-handoff/journal-recovery.js";
import {
  readJournal,
  reduceJournal,
} from "../../packages/dsh-handoff/journal/index.js";

const parent = {
  id: "parent",
  session: { header: { cwd: "/tmp" } },
  model: { current: () => ({ provider: "deepseek", model: "deepseek-chat" }) },
};
const probe = path.join(process.cwd(), "scripts", "crash-probe.mjs");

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
) => ({
  sessions: {
    get: () => session,
    create: () => ({
      append() {},
      snapshotEvents: () => [],
      [Symbol.dispose]: () => {},
    }),
  },
  agents: {
    resume: async () => {
      throw new Error("absent");
    },
  },
  sessionController: { prompt },
});

const run = (/** @type {string} */ dir, /** @type {string} */ stage) => {
  const file = path.join(dir, `${stage}.json`);
  const result = spawnSync(process.execPath, [probe, stage, file], {
    encoding: "utf8",
  });
  assert.equal(result.signal, "SIGKILL");
  const journal = readJournal(file);
  assert.ok(journal);
  return { file, state: reduceJournal(journal) };
};

const options = (/** @type {string} */ dir, /** @type {string} */ file) => ({
  handoffId: "h",
  packageHash: "p",
  childSessionId: "child",
  requestId: "r",
  checkpoint: "summary",
  prompt: "go",
  cwd: dir,
  journalPath: file,
});

await test("process crash at child intent reconciles", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "crash-intent-"));
  try {
    const { file, state } = run(dir, "intent");
    assert.equal(state.stage, "CHILD_INTENT");
    const session = child();
    const reconciled = await reconcileJournal(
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
    assert.equal(reconciled.stage, "CHECKPOINT_COMMITTED");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

await test("process crash after checkpoint prompts once", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "crash-checkpoint-"));
  try {
    const { file, state } = run(dir, "checkpoint");
    assert.equal(state.stage, "CHECKPOINT_COMMITTED");
    let prompts = 0;
    const result = await continueFlow(
      context(child(), async () => {
        prompts += 1;
        return { accepted: true };
      }),
      parent,
      options(dir, file),
    );
    assert.equal(result.stage, "CONTINUATION_READY");
    assert.equal(prompts, 1);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

await test("process crash after prompt accepted does not re-prompt", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "crash-prompt-"));
  try {
    const { file, state } = run(dir, "prompt");
    assert.equal(state.stage, "PROMPT_ACCEPTED");
    let prompts = 0;
    const result = await continueFlow(
      context(child(), async () => {
        prompts += 1;
        return { accepted: true };
      }),
      parent,
      options(dir, file),
    );
    assert.equal(result.stage, "CONTINUATION_READY");
    assert.equal(prompts, 0);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

await test("process crash after ready is a no-op", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "crash-ready-"));
  try {
    const { file, state } = run(dir, "ready");
    assert.equal(state.stage, "CONTINUATION_READY");
    let prompts = 0;
    const result = await continueFlow(
      context(child(), async () => {
        prompts += 1;
        return { accepted: true };
      }),
      parent,
      options(dir, file),
    );
    assert.equal(result.stage, "CONTINUATION_READY");
    assert.equal(prompts, 0);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
