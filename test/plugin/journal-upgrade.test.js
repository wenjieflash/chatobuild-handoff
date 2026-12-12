import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import {
  readJournal,
  reduceJournal,
} from "../../packages/dsh-handoff/journal/index.js";

const write = async (/** @type {Record<string, any>} */ value) => {
  const dir = await mkdtemp(path.join(tmpdir(), "journal-upgrade-"));
  const file = path.join(dir, "journal.json");
  await writeFile(file, JSON.stringify(value), "utf8");
  return { dir, file };
};

await test("v1 journal with optional extra metadata still reduces", async () => {
  const { dir, file } = await write({
    formatVersion: 1,
    handoffId: "h",
    producer: "older-plugin",
    events: [
      {
        type: "intent/created",
        data: { childSessionId: "child", packageHash: "p" },
        seq: 0,
        time: "2026-01-01T00:00:00.000Z",
      },
      {
        type: "checkpoint/committed",
        data: {},
        seq: 1,
        time: "2026-01-01T00:00:01.000Z",
      },
    ],
  });
  try {
    const journal = readJournal(file);
    assert.ok(journal);
    assert.equal(reduceJournal(journal).stage, "CHECKPOINT_COMMITTED");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

await test("future journal format fails closed instead of guessing", async () => {
  const { dir, file } = await write({
    formatVersion: 2,
    handoffId: "h",
    events: [],
  });
  try {
    assert.throws(() => readJournal(file), /journal envelope is invalid/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

await test("duplicate or skipped sequence fails closed", async () => {
  const { dir, file } = await write({
    formatVersion: 1,
    handoffId: "h",
    events: [
      {
        type: "intent/created",
        data: { childSessionId: "child", packageHash: "p" },
        seq: 0,
        time: "2026-01-01T00:00:00.000Z",
      },
      {
        type: "checkpoint/committed",
        data: {},
        seq: 0,
        time: "2026-01-01T00:00:01.000Z",
      },
    ],
  });
  try {
    const journal = readJournal(file);
    assert.ok(journal);
    assert.throws(() => reduceJournal(journal), /expected seq/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
