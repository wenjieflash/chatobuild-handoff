import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import {
  assertReviewApproved,
  writeReview,
} from "../../packages/dsh-handoff/review.js";

await test("missing review blocks Continue", async () => {
  const cwd = await mkdtemp(path.join(tmpdir(), "review-missing-"));
  try {
    await assert.rejects(
      () => assertReviewApproved({ cwd, handoffId: "h", packageHash: "p" }),
      /missing/,
    );
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
});

await test("rejected review blocks Continue", async () => {
  const cwd = await mkdtemp(path.join(tmpdir(), "review-rejected-"));
  try {
    await writeReview({
      cwd,
      handoffId: "h",
      packageHash: "p",
      decision: "rejected",
    });
    await assert.rejects(
      () => assertReviewApproved({ cwd, handoffId: "h", packageHash: "p" }),
      /rejected/,
    );
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
});

await test("package hash mismatch blocks Continue", async () => {
  const cwd = await mkdtemp(path.join(tmpdir(), "review-mismatch-"));
  try {
    await writeReview({
      cwd,
      handoffId: "h",
      packageHash: "p",
      decision: "approved",
    });
    await assert.rejects(
      () => assertReviewApproved({ cwd, handoffId: "h", packageHash: "other" }),
      /mismatch/,
    );
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
});

await test("matching approved review allows Continue", async () => {
  const cwd = await mkdtemp(path.join(tmpdir(), "review-approved-"));
  try {
    await writeReview({
      cwd,
      handoffId: "h",
      packageHash: "p",
      decision: "approved",
    });
    const review = await assertReviewApproved({
      cwd,
      handoffId: "h",
      packageHash: "p",
    });
    assert.equal(review.decision, "approved");
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
});
