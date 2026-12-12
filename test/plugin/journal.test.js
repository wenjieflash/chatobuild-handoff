import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import {
  JournalError,
  acquireLease,
  appendEvent,
  assertFence,
  ensureJournal,
  readJournal,
  reduceJournal,
  releaseLease,
  renewLease,
} from "../../packages/dsh-handoff/journal/index.js";

const id = "00000000-0000-4000-8000-000000000001";

await test("journal persists and reduces the continue stage", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "journal-"));
  const file = path.join(dir, "journal.json");
  try {
    ensureJournal(file, id);
    appendEvent(file, id, {
      type: "intent/created",
      data: { childSessionId: "child", packageHash: "sha256:x" },
    });
    appendEvent(file, id, { type: "checkpoint/committed", data: {} });
    const journal = readJournal(file);
    assert.ok(journal);
    const state = reduceJournal(journal);
    assert.equal(state.stage, "CHECKPOINT_COMMITTED");
    assert.equal(state.childSessionId, "child");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

await test("lease acquisition, renewal, release and fencing", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "lease-"));
  const file = path.join(dir, "journal.json");
  try {
    const now = Date.parse("2026-12-12T00:00:00.000Z");
    const lease = acquireLease(file, id, { owner: "a", ttlMs: 1000, now });
    assert.equal(lease.fencingToken, 1);
    assert.throws(
      () => acquireLease(file, id, { owner: "b", ttlMs: 1000, now }),
      /lease is held/,
    );
    assert.doesNotThrow(() =>
      assertFence(file, id, lease.fencingToken, now + 100),
    );
    renewLease(file, id, {
      owner: "a",
      fencingToken: lease.fencingToken,
      ttlMs: 1000,
      now: now + 100,
    });
    releaseLease(file, id, { owner: "a", fencingToken: lease.fencingToken });
    assert.throws(
      () => assertFence(file, id, lease.fencingToken, now + 200),
      /stale fencing/,
    );
    const next = acquireLease(file, id, {
      owner: "b",
      ttlMs: 1000,
      now: now + 300,
    });
    assert.equal(next.fencingToken, 2);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

await test("expired lease can be reclaimed with a higher fence", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "lease-expire-"));
  const file = path.join(dir, "journal.json");
  try {
    const now = Date.parse("2026-12-12T00:00:00.000Z");
    const first = acquireLease(file, id, { owner: "a", ttlMs: 10, now });
    const second = acquireLease(file, id, {
      owner: "b",
      ttlMs: 10,
      now: now + 20,
    });
    assert.equal(second.fencingToken, first.fencingToken + 1);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

await test("invalid journal and order fail closed", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "journal-invalid-"));
  const file = path.join(dir, "journal.json");
  try {
    assert.equal(readJournal(file), undefined);
    await writeFile(file, "not json");
    assert.throws(() => readJournal(file), /journal is not valid JSON/);
    const invalidOrder = path.join(dir, "order.json");
    ensureJournal(invalidOrder, id);
    appendEvent(invalidOrder, id, { type: "continuation/ready", data: {} });
    const invalid = readJournal(invalidOrder);
    assert.ok(invalid);
    assert.throws(() => reduceJournal(invalid), /continuation\/ready/);
    assert.throws(
      () =>
        reduceJournal({
          handoffId: id,
          events: [{ seq: 1, type: "lease/released", data: {} }],
        }),
      /expected seq/,
    );
    assert.throws(
      () =>
        reduceJournal({
          handoffId: id,
          events: [{ seq: 0, type: "unknown", data: {} }],
        }),
      JournalError,
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

await test("lease and journal envelope reject stale or malformed input", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "journal-malformed-"));
  const file = path.join(dir, "journal.json");
  try {
    const now = Date.parse("2026-12-12T00:00:00.000Z");
    const lease = acquireLease(file, id, { owner: "a", ttlMs: 1000, now });
    assert.throws(
      () =>
        renewLease(file, id, {
          owner: "b",
          fencingToken: lease.fencingToken,
          ttlMs: 1000,
          now,
        }),
      /fenced/,
    );
    assert.throws(
      () =>
        releaseLease(file, id, {
          owner: "a",
          fencingToken: lease.fencingToken + 1,
        }),
      /fenced/,
    );
    const bad = path.join(dir, "bad.json");
    await writeFile(
      bad,
      JSON.stringify({ formatVersion: 2, handoffId: id, events: [] }),
    );
    assert.throws(() => readJournal(bad), /envelope/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
