import assert from "node:assert/strict";
import test from "node:test";
import { renderHumanState } from "../../packages/dsh-handoff/render/human-renderer.js";

const state = {
  records: {
    statements: [
      {
        id: "plan:project-identity",
        text: "项目：demo",
        status: "observed",
        section: "goal-state",
      },
      {
        id: "plan:project-milestone",
        text: "当前里程碑：M1",
        status: "observed",
        section: "goal-state",
      },
      {
        id: "plan:project-phase",
        text: "当前阶段：D1",
        status: "observed",
        section: "goal-state",
      },
      {
        id: "a",
        text: "代码已更新。",
        status: "inferred",
        section: "code-state",
      },
      {
        id: "b",
        text: "代码已更新。",
        status: "inferred",
        section: "code-state",
      },
    ],
    decisions: [],
    constraints: [],
    nextActions: [
      { id: "n", action: "跑测试", doneWhen: "全绿", status: "pending" },
    ],
  },
  provenance: [{ id: "p", kind: "tool", ref: "r", hash: "sha256:x" }],
  gaps: [
    {
      field: "intent.acceptance",
      status: "unknown",
      blocking: true,
      reason: "缺验收",
    },
  ],
  blocking: true,
};
const context = {
  handoffId: "00000000-0000-4000-8000-000000000001",
  packageHash:
    "sha256:1111111111111111111111111111111111111111111111111111111111111111",
  goal: "完成 D1",
};

await test("human renderer starts with a readable summary and deduplicates", () => {
  const output = renderHumanState(state, context).handoffMarkdown;
  assert.ok(output.startsWith("# 交接说明"));
  assert.ok(output.includes("## 30 秒摘要"));
  assert.ok(output.includes("项目：demo"));
  assert.equal((output.match(/代码已更新/g) ?? []).length, 1);
  assert.ok(output.includes("（推测）代码已更新"));
  assert.ok(output.includes("完成标准：全绿"));
});

await test("human renderer moves evidence to appendix and explains gaps", () => {
  const output = renderHumanState(state, context).handoffMarkdown;
  assert.ok(
    output.indexOf("## 审计信息（可选）") > output.indexOf("## 还不确定的事"),
  );
  assert.ok(output.includes("需要先解决"));
  assert.ok(!output.includes("p1"));
});

await test("human review card is actionable and not an automatic approval", () => {
  const review = renderHumanState(state, context).reviewMarkdown;
  assert.ok(review.includes("请先确认"));
  assert.ok(review.includes("不通过"));
  assert.ok(review.includes("不是自动 Continue 授权"));
});

await test("human renderer handles empty state and status markers", () => {
  const empty = renderHumanState(
    { records: {}, provenance: [], gaps: [], blocking: false },
    {
      handoffId: "00000000-0000-4000-8000-000000000002",
      packageHash:
        "sha256:2222222222222222222222222222222222222222222222222222222222222222",
    },
  );
  assert.ok(empty.handoffMarkdown.includes("当前项目"));
  assert.ok(empty.handoffMarkdown.includes("下一步**：未记录"));
  assert.ok(empty.handoffMarkdown.includes("本次没有记录"));
  assert.ok(empty.handoffMarkdown.includes("没有已知阻断缺口"));
  const marked = renderHumanState(
    {
      records: {
        statements: [
          { id: "a", text: "冲突", status: "conflict" },
          { id: "b", text: "过期", status: "stale" },
          { id: "c", text: "旧", status: "superseded" },
          { id: "d", text: "事实", status: "observed" },
        ],
      },
      provenance: [],
      gaps: [],
      blocking: false,
    },
    {
      handoffId: "00000000-0000-4000-8000-000000000003",
      packageHash:
        "sha256:3333333333333333333333333333333333333333333333333333333333333333",
    },
  );
  assert.ok(marked.handoffMarkdown.includes("⚠️ 冲突"));
  assert.ok(marked.handoffMarkdown.includes("⚠️ 已过期"));
  assert.ok(marked.handoffMarkdown.includes("（已取代）"));
});

await test("human renderer reads next action text fallback", () => {
  const output = renderHumanState(
    {
      records: {
        nextActions: [{ id: "n", text: "文本动作", status: "pending" }],
      },
      provenance: [],
      gaps: [],
      blocking: false,
    },
    {
      handoffId: "00000000-0000-4000-8000-000000000004",
      packageHash:
        "sha256:4444444444444444444444444444444444444444444444444444444444444444",
    },
  );
  assert.ok(output.handoffMarkdown.includes("文本动作"));
});

await test("human renderer routes text candidates into readable sections", () => {
  const output = renderHumanState(
    {
      records: {
        statements: [
          {
            id: "a",
            text: "决策：采用 A",
            status: "inferred",
            section: "code-state",
          },
          {
            id: "b",
            text: "下一步：跑测试",
            status: "inferred",
            section: "code-state",
          },
          {
            id: "c",
            text: "约束：不得发布",
            status: "inferred",
            section: "code-state",
          },
          {
            id: "d",
            text: "用户消息：目标",
            status: "inferred",
            section: "code-state",
          },
          {
            id: "plan:plan-next",
            text: "下一项：X",
            status: "observed",
            section: "code-state",
          },
        ],
      },
      provenance: [],
      gaps: [],
      blocking: false,
    },
    {
      handoffId: "00000000-0000-4000-8000-000000000005",
      packageHash:
        "sha256:5555555555555555555555555555555555555555555555555555555555555555",
    },
  );
  assert.ok(output.handoffMarkdown.includes("采用 A"));
  assert.ok(output.handoffMarkdown.includes("跑测试"));
  assert.ok(output.handoffMarkdown.includes("不得发布"));
  assert.ok(output.handoffMarkdown.includes("下一项"));
  assert.equal(output.handoffMarkdown.includes("用户消息"), false);
});

await test("human renderer shows advisory gaps", () => {
  const output = renderHumanState(
    {
      records: {},
      provenance: [],
      gaps: [
        { field: "x", status: "unknown", blocking: false, reason: "advisory" },
      ],
      blocking: false,
    },
    {
      handoffId: "00000000-0000-4000-8000-000000000006",
      packageHash:
        "sha256:6666666666666666666666666666666666666666666666666666666666666666",
    },
  );
  assert.ok(output.handoffMarkdown.includes("提示"));
});
