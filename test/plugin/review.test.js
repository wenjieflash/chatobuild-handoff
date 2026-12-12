import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import {
  requestReview,
  writeReview,
} from "../../packages/dsh-handoff/review.js";

await test("writeReview writes an approved record", async () => {
  const cwd = await mkdtemp(path.join(tmpdir(), "review-"));
  try {
    const result = await writeReview({
      cwd,
      handoffId: "h",
      packageHash: "sha256:x",
      decision: "approved",
    });
    const record = JSON.parse(await readFile(result.reviewPath, "utf8"));
    assert.equal(record.decision, "approved");
    assert.equal(record.handoffId, "h");
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
});

await test("requestReview writes only after allowed-once", async () => {
  const cwd = await mkdtemp(path.join(tmpdir(), "review-approve-"));
  try {
    const ctx = { approval: { request: async () => "allowed-once" } };
    const result = await requestReview(
      ctx,
      { id: "a" },
      { cwd, handoffId: "h", packageHash: "sha256:x", decision: "approved" },
    );
    assert.equal(result.written, true);
    assert.equal(result.status, "approved");
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
});

await test("requestReview writes a rejection record on native reject", async () => {
  const cwd = await mkdtemp(path.join(tmpdir(), "review-reject-native-"));
  try {
    const result = await requestReview(
      { approval: { request: async () => "rejected" } },
      { id: "a" },
      { cwd, handoffId: "h", packageHash: "sha256:x", decision: "approved" },
    );
    assert.equal(result.written, true);
    assert.equal(result.status, "rejected");
    const reviewPath = /** @type {string} */ (result.reviewPath);
    const record = JSON.parse(await readFile(reviewPath, "utf8"));
    assert.equal(record.decision, "rejected");
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
});

await test("requestReview does not write on cancellation or unavailability", async () => {
  const cwd = await mkdtemp(path.join(tmpdir(), "review-deny-"));
  try {
    for (const outcome of ["cancelled", "unavailable"]) {
      const ctx = { approval: { request: async () => outcome } };
      const result = await requestReview(
        ctx,
        { id: "a" },
        { cwd, handoffId: "h", packageHash: "sha256:x", decision: "approved" },
      );
      assert.equal(result.written, false);
      assert.equal(result.status, "pending");
    }
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
});

await test("rejected decision is written and notes are preserved", async () => {
  const cwd = await mkdtemp(path.join(tmpdir(), "review-reject-"));
  try {
    const result = await requestReview(
      { approval: { request: async () => "allowed-once" } },
      { id: "a" },
      {
        cwd,
        handoffId: "h",
        packageHash: "sha256:x",
        decision: "rejected",
        notes: "not useful",
      },
    );
    assert.equal(result.written, true);
    const reviewPath = /** @type {string} */ (result.reviewPath);
    const record = JSON.parse(await readFile(reviewPath, "utf8"));
    assert.equal(record.decision, "rejected");
    assert.equal(record.notes, "not useful");
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
});
