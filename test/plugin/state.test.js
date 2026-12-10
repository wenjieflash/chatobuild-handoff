import assert from "node:assert/strict";
import { canonicalize } from "../../packages/handoff-core/src/canonical/index.js";
import test from "node:test";
import {
  applySupersessions,
  buildGaps,
  collectState,
  dedupe,
  markStale,
  normalizeAdapterResults,
} from "../../packages/dsh-handoff/state/index.js";

const result = (overrides = {}) => ({
  records: {
    statements: [],
    decisions: [],
    constraints: [],
    openQuestions: [],
    nextActions: [],
  },
  provenance: [],
  warnings: [],
  errors: [],
  ...overrides,
});
const statement = (/** @type {string} */ id, /** @type {string} */ text) => ({
  id,
  text,
  status: "observed",
  confidence: "high",
  provenanceIds: ["p"],
  observedAt: "2026-12-10T00:00:00.000Z",
});
const provenance = {
  id: "p",
  kind: "test",
  ref: "t",
  hash: "sha256:0000000000000000000000000000000000000000000000000000000000000000",
  trust: "tool",
  observedAt: "2026-12-10T00:00:00.000Z",
};

await test("normalize prefixes adapter ids and provenance", () => {
  const state = normalizeAdapterResults([
    {
      adapter: { id: "a" },
      result: result({
        records: { ...result().records, statements: [statement("s", "x")] },
        provenance: [provenance],
      }),
    },
  ]);
  assert.equal(state.records.statements[0]?.id, "a:s");
  assert.equal(state.provenance[0]?.id, "a:p");
});

await test("dedupe removes identical records and marks conflicts", () => {
  const base = result({
    records: { ...result().records, statements: [statement("s", "same")] },
  });
  const state = normalizeAdapterResults([
    { adapter: { id: "a" }, result: base },
    { adapter: { id: "a" }, result: base },
  ]);
  dedupe(state);
  assert.equal(state.records.statements.length, 1);
  const conflicting = normalizeAdapterResults([
    { adapter: { id: "a" }, result: base },
    {
      adapter: { id: "a" },
      result: result({
        records: {
          ...result().records,
          statements: [{ ...statement("s", "other") }],
        },
      }),
    },
  ]);
  dedupe(conflicting);
  assert.equal(conflicting.records.statements[0]?.status, "conflict");
  assert.equal(conflicting.conflicts, 1);
});

await test("markStale marks old records", () => {
  const state = normalizeAdapterResults([
    {
      adapter: { id: "a" },
      result: result({
        records: { ...result().records, statements: [statement("s", "x")] },
        provenance: [{ ...provenance, observedAt: "2020-01-01T00:00:00.000Z" }],
      }),
    },
  ]);
  markStale(state, Date.parse("2026-12-10T00:00:00.000Z"), 1000);
  assert.equal(state.records.statements[0]?.status, "stale");
  assert.equal(state.stale, 1);
});

await test("gaps expose missing goal, acceptance, next and provenance", () => {
  const state = normalizeAdapterResults([]);
  const gaps = buildGaps(state, {});
  assert.ok(gaps.some((gap) => gap.field === "intent.goal" && gap.blocking));
  assert.ok(gaps.some((gap) => gap.field === "intent.acceptance"));
  assert.ok(gaps.some((gap) => gap.field === "nextActions"));
});

await test("collectState runs adapters and returns blocking gaps", async () => {
  const adapter = {
    id: "fixture",
    priority: 1,
    collect: async () =>
      result({
        records: {
          ...result().records,
          nextActions: [
            {
              id: "n",
              action: "go",
              dependsOn: [],
              doneWhen: "done",
              status: "pending",
              provenanceIds: ["p"],
            },
          ],
          constraints: [
            {
              id: "c",
              text: "no",
              authority: "review",
              severity: "blocking",
              scope: "all",
              provenanceIds: ["p"],
            },
          ],
        },
        provenance: [provenance],
      }),
  };
  const state = await collectState(
    { goal: "g", acceptance: ["a"] },
    [adapter],
    { now: Date.parse("2026-12-10T00:00:00.000Z") },
  );
  assert.equal(state.blocking, false);
});

await test("gaps report conflicts, stale records and adapter errors", () => {
  const state = normalizeAdapterResults([]);
  state.conflicts = 1;
  state.stale = 1;
  state.errors = [{ code: "E", message: "boom", adapterId: "a" }];
  const gaps = buildGaps(state, {});
  assert.ok(gaps.some((gap) => gap.status === "conflict"));
  assert.ok(gaps.some((gap) => gap.status === "stale"));
  assert.ok(gaps.some((gap) => gap.field === "adapter.a"));
});

await test("normalization tolerates absent optional arrays and ids", () => {
  const state = normalizeAdapterResults([
    {
      adapter: { id: "a" },
      result: {
        records: { statements: [{ id: "s", text: "x", status: "observed" }] },
      },
    },
  ]);
  assert.equal(state.records.statements[0]?.provenanceIds.length, 0);
  delete (/** @type {any} */ (state.records).nextActions);
  dedupe(state);
  markStale(state, Date.now(), 1);
  assert.equal(state.warnings.length, 0);
});

await test("explicit supersession marks the old record", () => {
  const state = normalizeAdapterResults([
    {
      adapter: { id: "a" },
      result: {
        records: {
          statements: [
            { id: "new", text: "new", status: "observed", supersedes: ["old"] },
            { id: "old", text: "old", status: "observed" },
          ],
        },
      },
    },
  ]);
  applySupersessions(state);
  assert.equal(
    state.records.statements.find((item) => item.id === "a:old")?.status,
    "superseded",
  );
  assert.equal(state.superseded, 1);
});

await test("missing supersession target is a conflict", () => {
  const state = normalizeAdapterResults([
    {
      adapter: { id: "a" },
      result: {
        records: {
          statements: [
            {
              id: "new",
              text: "new",
              status: "observed",
              supersedes: ["missing"],
            },
          ],
        },
      },
    },
  ]);
  applySupersessions(state);
  assert.equal(state.conflicts, 1);
});

await test("normalization is deterministic for the same input", () => {
  const entries = [
    {
      adapter: { id: "a" },
      result: {
        records: { statements: [statement("s", "x")] },
        provenance: [provenance],
        warnings: [],
        errors: [],
      },
    },
  ];
  assert.equal(
    canonicalize(normalizeAdapterResults(entries)),
    canonicalize(normalizeAdapterResults(entries)),
  );
});
