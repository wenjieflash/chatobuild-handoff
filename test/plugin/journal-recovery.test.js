import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { reconcileJournal } from "../../packages/dsh-handoff/journal-recovery.js";
import {
  appendEvent,
  ensureJournal,
  readJournal,
  reduceJournal,
} from "../../packages/dsh-handoff/journal/index.js";

const journal = async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "recovery-"));
  const file = path.join(dir, "journal.json");
  ensureJournal(file, "h");
  appendEvent(file, "h", {
    type: "intent/created",
    data: { childSessionId: "child", packageHash: "p" },
  });
  return { dir, file };
};

await test("live child is reconciled to checkpoint", async () => {
  const { dir, file } = await journal();
  try {
    const state = await reconcileJournal(
      {
        sessions: { get: () => ({ seq: 2 }) },
        agents: {
          resume: async () => {
            throw new Error("no");
          },
        },
      },
      { cwd: dir, handoffId: "h", journalPath: file },
    );
    assert.equal(state.stage, "CHECKPOINT_COMMITTED");
    const after = readJournal(file);
    assert.ok(after);
    assert.equal(reduceJournal(after).lastError, null);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

await test("cold child is reconciled", async () => {
  const { dir, file } = await journal();
  let resumed = false;
  try {
    const state = await reconcileJournal(
      {
        sessions: { get: () => (resumed ? { seq: 3 } : undefined) },
        agents: {
          resume: async () => {
            resumed = true;
            return { agent: { id: "child" }, dispose: async () => {} };
          },
        },
      },
      { cwd: dir, handoffId: "h", journalPath: file },
    );
    assert.equal(state.stage, "CHECKPOINT_COMMITTED");
    assert.equal(state.lastError, null);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

await test("absent child fails closed without retry", async () => {
  const { dir, file } = await journal();
  try {
    const state = await reconcileJournal(
      {
        sessions: { get: () => undefined },
        agents: {
          resume: async () => {
            throw new Error("absent");
          },
        },
      },
      { cwd: dir, handoffId: "h", journalPath: file },
    );
    assert.equal(state.stage, "RECOVERY_REQUIRED");
    assert.match(String(state.lastError), /absent/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

await test("ready state is returned unchanged", async () => {
  const { dir, file } = await journal();
  try {
    appendEvent(file, "h", { type: "checkpoint/committed", data: {} });
    appendEvent(file, "h", { type: "prompt/accepted", data: {} });
    appendEvent(file, "h", { type: "continuation/ready", data: {} });
    const state = await reconcileJournal(
      {
        sessions: { get: () => ({ seq: 1 }) },
        agents: {
          resume: async () => {
            throw new Error("no");
          },
        },
      },
      { cwd: dir, handoffId: "h", journalPath: file },
    );
    assert.equal(state.stage, "CONTINUATION_READY");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

await test("missing journal and cwd fail closed", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "recovery-missing-"));
  try {
    await assert.rejects(
      () =>
        reconcileJournal(
          {
            sessions: { get: () => undefined },
            agents: {
              resume: async () => {
                throw new Error("no");
              },
            },
          },
          /** @type {any} */ ({ handoffId: "h" }),
        ),
      /cwd is required/,
    );
    await assert.rejects(
      () =>
        reconcileJournal(
          {
            sessions: { get: () => undefined },
            agents: {
              resume: async () => {
                throw new Error("no");
              },
            },
          },
          { cwd: dir, handoffId: "h" },
        ),
      /journal is missing/,
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

await test("missing child id and abandoned state fail safely", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "recovery-edge-"));
  const file = path.join(dir, "journal.json");
  try {
    ensureJournal(file, "h");
    appendEvent(file, "h", {
      type: "intent/created",
      data: { packageHash: "p" },
    });
    const missing = await reconcileJournal(
      {
        sessions: { get: () => undefined },
        agents: {
          resume: async () => {
            throw new Error("no");
          },
        },
      },
      { cwd: dir, handoffId: "h", journalPath: file },
    );
    assert.equal(missing.stage, "RECOVERY_REQUIRED");
    const dir2 = await mkdtemp(path.join(tmpdir(), "recovery-abandoned-"));
    const file2 = path.join(dir2, "journal.json");
    ensureJournal(file2, "h");
    appendEvent(file2, "h", { type: "continuation/abandoned", data: {} });
    const abandoned = await reconcileJournal(
      {
        sessions: { get: () => undefined },
        agents: {
          resume: async () => {
            throw new Error("no");
          },
        },
      },
      { cwd: dir2, handoffId: "h", journalPath: file2 },
    );
    assert.equal(abandoned.stage, "ABANDONED");
    await rm(dir2, { recursive: true, force: true });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
