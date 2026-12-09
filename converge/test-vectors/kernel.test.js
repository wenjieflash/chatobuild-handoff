import assert from "node:assert/strict";
import test from "node:test";
/** @typedef {{ id: string, depends_on: string[], status: string }} TestTask */
import {
  invalidateEvidence,
  readyWorkUnits,
  validatePlan,
} from "../core/index.js";

await test("plan validation rejects cycles and unknown dependencies", () => {
  const result = validatePlan(
    /** @type {{ tasks: Array<{ id: string, depends_on: string[], status: string }>, statuses: Record<string, string> }} */ ({
      tasks: [
        { id: "A", depends_on: ["B"], status: "planned" },
        { id: "B", depends_on: ["A"], status: "planned" },
        { id: "C", depends_on: ["MISSING"], status: "planned" },
      ],
      statuses: { A: "planned", B: "planned", C: "planned" },
    }),
  );
  assert.equal(result.valid, false);
  assert.equal(
    result.errors.some((error) => error.includes("cycle")),
    true,
  );
  assert.equal(
    result.errors.some((error) => error.includes("unknown")),
    true,
  );
});

await test("ready units require verified dependencies", () => {
  /** @type {TestTask[]} */
  const tasks = [
    { id: "A", depends_on: [], status: "verified" },
    { id: "B", depends_on: ["A"], status: "planned" },
    { id: "C", depends_on: [], status: "planned" },
  ];
  assert.deepEqual(
    readyWorkUnits(tasks).map((task) => task.id),
    ["B", "C"],
  );
});

await test("evidence becomes stale when a binding changes", () => {
  assert.deepEqual(
    invalidateEvidence(
      { commit: "a", planDigest: "b", definitionDigest: "c" },
      { commit: "a", planDigest: "x", definitionDigest: "c" },
    ),
    { status: "stale", reasons: ["planDigest changed"] },
  );
});

await test("plan validation catches duplicate dependencies and missing status", () => {
  const result = validatePlan(
    /** @type {{ tasks: Array<{ id: string, depends_on: string[], status: string }>, statuses: Record<string, string> }} */ ({
      tasks: [{ id: "A", depends_on: ["B", "B"], status: "planned" }],
      statuses: {},
    }),
  );
  assert.equal(result.valid, false);
  assert.equal(
    result.errors.some((error) => error.includes("duplicate")),
    true,
  );
  assert.equal(
    result.errors.some((error) => error.includes("missing status")),
    true,
  );
});

await test("state transitions fail closed on invalid edges", async () => {
  const { transition } = await import("../core/index.js");
  assert.equal(transition("planned", "ready"), "ready");
  assert.equal(transition("executing", "recover"), "recovery-required");
  assert.throws(() => transition("delivered", "start"), /invalid transition/);
});
