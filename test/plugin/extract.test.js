import assert from "node:assert/strict";
import test from "node:test";
import {
  extractRecords,
  toolSummaries,
} from "../../packages/dsh-handoff/handoff-extract.js";

await test("extract records keeps tool observations in code-state", () => {
  const records = extractRecords(
    {
      id: "s",
      deriveMessages: () => [
        { role: "user", content: [{ type: "text", text: "目标：检查计划。" }] },
        {
          role: "assistant",
          content: [
            {
              type: "tool-call",
              id: "call-1",
              name: "read",
              arguments: { file: "plan/plan.yaml" },
            },
          ],
        },
        { role: "tool", content: [{ type: "text", text: "已完成读取。" }] },
      ],
    },
    10,
  );
  assert.ok(records.evidence.some((item) => item.kind === "tool-observation"));
  assert.ok(
    records.claims.some(
      (item) =>
        item.section === "code-state" && String(item.text).includes("工具观察"),
    ),
  );
  assert.ok(
    records.claims.some(
      (item) =>
        item.section === "code-state" && String(item.text).includes("已完成"),
    ),
  );
});

await test("extract records marks pending work", () => {
  const records = extractRecords(
    {
      id: "s2",
      deriveMessages: () => [
        {
          role: "assistant",
          content: [{ type: "text", text: "下一步重跑。未完成审核。" }],
        },
      ],
    },
    10,
  );
  assert.ok(
    records.claims.some(
      (item) =>
        item.section === "next-actions" && String(item.text).includes("未完成"),
    ),
  );
});

await test("extract records tolerates non-array content and tool variants", () => {
  const records = extractRecords(
    {
      id: "s3",
      deriveMessages: () => [
        { content: null },
        {
          role: "assistant",
          content: [
            { type: "tool-call", toolName: "read", input: "plan" },
            { type: "tool-result", content: { ok: true } },
            { type: "text", text: "继续。" },
          ],
        },
      ],
    },
    10,
  );
  assert.ok(
    records.claims.some((item) => String(item.text).includes("工具调用")),
  );
  assert.ok(
    records.claims.some((item) => String(item.text).includes("工具结果")),
  );
});

await test("tool summaries handle unserializable and missing values", () => {
  const circular = {};
  circular.self = circular;
  const missing = { content: [{ type: "tool-call", arguments: () => {} }] };
  const summaries = toolSummaries({
    content: [
      { type: "tool-call", name: "x", arguments: circular },
      { type: "tool-result", result: undefined },
      { type: "text", text: "ignored" },
    ],
  });
  assert.ok(summaries[0]?.includes("[unserializable]"));
  assert.ok(summaries[1]?.includes("工具结果"));
  assert.deepEqual(toolSummaries(missing).length, 1);
});

await test("user completion words do not become code-state progress", () => {
  const records = extractRecords(
    {
      id: "s4",
      deriveMessages: () => [
        {
          role: "user",
          content: [{ type: "text", text: "已完成设计，下一步实现。" }],
        },
      ],
    },
    10,
  );
  assert.equal(
    records.claims.some((item) => item.section === "code-state"),
    false,
  );
});

await test("tool calls name file changes and failed results", () => {
  const summaries = toolSummaries({
    content: [
      {
        type: "tool-call",
        name: "edit",
        arguments: { path: "plan/plan.yaml" },
      },
      { type: "tool-result", isError: true, content: "not found" },
    ],
  });
  assert.ok(summaries[0]?.includes("文件变更 edit plan/plan.yaml"));
  assert.ok(summaries[1]?.includes("失败"));
});

await test("superseded sentences are extracted", () => {
  const records = extractRecords(
    {
      id: "s5",
      deriveMessages: () => [
        {
          role: "assistant",
          content: [{ type: "text", text: "旧方案已被取代。" }],
        },
      ],
    },
    10,
  );
  assert.ok(records.claims.some((item) => item.section === "superseded"));
});
