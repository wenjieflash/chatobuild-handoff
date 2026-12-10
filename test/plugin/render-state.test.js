import assert from "node:assert/strict";
import test from "node:test";
import { renderState } from "../../packages/dsh-handoff/render/state-renderer.js";

const state = {
  records: {
    statements: [
      {
        id: "a",
        text: "用户目标",
        status: "observed",
        section: "goal-state",
        provenanceIds: ["p1"],
      },
      {
        id: "b",
        text: "代码观察",
        status: "observed",
        section: "code-state",
        provenanceIds: ["p2"],
      },
      {
        id: "c",
        text: "旧结论",
        status: "superseded",
        section: "code-state",
        provenanceIds: ["p3"],
      },
    ],
    decisions: [
      { id: "d", text: "采用方案 A", status: "active", provenanceIds: ["p4"] },
    ],
    constraints: [
      { id: "e", text: "不得发布", status: "observed", provenanceIds: ["p5"] },
    ],
    openQuestions: [],
    nextActions: [
      {
        id: "f",
        action: "运行 golden",
        status: "pending",
        provenanceIds: ["p6"],
      },
    ],
  },
  provenance: [
    { id: "p1", kind: "text", trust: "assistant", ref: "r1", hash: "sha256:a" },
    { id: "p2", kind: "tool", trust: "tool", ref: "r2", hash: "sha256:b" },
    { id: "p3", kind: "tool", trust: "tool", ref: "r3", hash: "sha256:c" },
    { id: "p4", kind: "text", trust: "assistant", ref: "r4", hash: "sha256:d" },
    { id: "p5", kind: "review", trust: "review", ref: "r5", hash: "sha256:e" },
    { id: "p6", kind: "plan", trust: "system", ref: "r6", hash: "sha256:f" },
  ],
  gaps: [
    {
      field: "intent.acceptance",
      status: "unknown",
      blocking: true,
      reason: "missing",
    },
  ],
  blocking: true,
};
const context = {
  handoffId: "00000000-0000-4000-8000-000000000001",
  packageHash:
    "sha256:1111111111111111111111111111111111111111111111111111111111111111",
  goal: "目标",
};

await test("renders all six sections, provenance and gaps", () => {
  const output = renderState(state, context).handoffMarkdown;
  for (const title of [
    "目标与当前状态",
    "决策及理由",
    "已被取代",
    "代码/工作区观察",
    "后续操作",
    "约束与禁止事项",
    "证据附录",
    "缺口报告",
  ]) {
    assert.ok(output.includes(title), title);
  }
  assert.ok(output.includes("采用方案 A"));
  assert.ok(output.includes("旧结论"));
  assert.ok(output.includes("sha256:a"));
});

await test("review card binds package hash and does not authorize Continue", () => {
  const review = renderState(state, context).reviewMarkdown;
  assert.ok(review.includes(context.packageHash));
  assert.ok(review.includes("不是自动 Continue 授权"));
  assert.ok(review.includes("阻断：是"));
});

await test("render is deterministic", () => {
  assert.equal(
    renderState(state, context).handoffMarkdown,
    renderState(state, context).handoffMarkdown,
  );
});

await test("renders empty state and minimal records deterministically", () => {
  const minimal = {
    records: {
      statements: [
        { id: "x" },
        { id: "y", text: "sectioned", section: "decisions" },
        { id: "z", text: "old", status: "superseded", section: "code-state" },
      ],
    },
    provenance: [],
    gaps: [],
    blocking: false,
  };
  const output = renderState(minimal, {
    handoffId: "00000000-0000-4000-8000-000000000002",
    packageHash:
      "sha256:2222222222222222222222222222222222222222222222222222222222222222",
  });
  assert.ok(output.handoffMarkdown.includes("_（无证据）_"));
  assert.ok(output.handoffMarkdown.includes("_（无已知缺口）_"));
  assert.ok(output.reviewMarkdown.includes("阻断：否"));
  assert.equal(
    output.handoffMarkdown,
    renderState(minimal, {
      handoffId: "00000000-0000-4000-8000-000000000002",
      packageHash:
        "sha256:2222222222222222222222222222222222222222222222222222222222222222",
    }).handoffMarkdown,
  );
});

await test("renders acceptance and non-goals with a custom title", () => {
  const output = renderState(
    { records: {}, provenance: [], gaps: [], blocking: false },
    {
      handoffId: "00000000-0000-4000-8000-000000000003",
      packageHash:
        "sha256:3333333333333333333333333333333333333333333333333333333333333333",
      title: "Custom",
      goal: "Goal",
      acceptance: ["Accept"],
      nonGoals: ["Reject"],
    },
  );
  assert.ok(output.handoffMarkdown.includes("# Custom"));
  assert.ok(output.handoffMarkdown.includes("**验收**：Accept"));
  assert.ok(output.handoffMarkdown.includes("**非目标**：Reject"));
});
