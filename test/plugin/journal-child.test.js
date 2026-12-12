import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { createSeededChild } from "../../packages/dsh-handoff/journal-child.js";
import { acquireLease } from "../../packages/dsh-handoff/journal/lease.js";
import {
  readJournal,
  reduceJournal,
} from "../../packages/dsh-handoff/journal/index.js";

const parent = {
  id: "parent",
  session: { header: { cwd: "/tmp" } },
  model: { current: () => ({ provider: "deepseek", model: "deepseek-chat" }) },
};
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
  return {
    sessions: {
      create: () => source,
      get: () => ({ id: "child", header: { cwd: "/tmp" } }),
    },
    agents: {
      create: async () => ({
        agent: {
          id: "child",
          session: { header: { cwd: "/tmp" }, append() {} },
        },
        dispose: async () => {},
      }),
    },
    ...overrides,
  };
};

await test("seeded child is created under a released lease", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "journal-child-"));
  const journalPath = path.join(dir, "journal.json");
  try {
    const result = await createSeededChild(fakeCtx(), parent, {
      handoffId: "h",
      packageHash: "p",
      childSessionId: "child",
      requestId: "r",
      journalPath,
    });
    assert.equal(result.stage, "CHECKPOINT_COMMITTED");
    assert.equal(result.checkpointCommitted, true);
    const journal = readJournal(journalPath);
    assert.ok(journal);
    const state = reduceJournal(journal);
    assert.equal(state.stage, "CHECKPOINT_COMMITTED");
    assert.equal(state.lease, null);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

await test("create failure is journaled as recovery without retry", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "journal-child-fail-"));
  const journalPath = path.join(dir, "journal.json");
  try {
    const result = await createSeededChild(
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
        childSessionId: "child",
        requestId: "r",
        journalPath,
      },
    );
    assert.equal(result.stage, "RECOVERY_REQUIRED");
    assert.equal(result.retryAllowed, false);
    const journal = readJournal(journalPath);
    assert.ok(journal);
    const state = reduceJournal(journal);
    assert.equal(state.stage, "RECOVERY_REQUIRED");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

await test("held lease prevents a second creator", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "journal-child-lease-"));
  const journalPath = path.join(dir, "journal.json");
  try {
    acquireLease(journalPath, "h", { owner: "other", ttlMs: 30_000 });
    await assert.rejects(
      () =>
        createSeededChild(fakeCtx(), parent, {
          handoffId: "h",
          packageHash: "p",
          childSessionId: "child",
          requestId: "r",
          journalPath,
        }),
      /lease is held/,
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
