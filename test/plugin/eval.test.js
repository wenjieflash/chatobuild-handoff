import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  createScriptedSuccessor,
  evaluateBlind,
} from "../../packages/dsh-handoff/eval/index.js";
import { renderState } from "../../packages/dsh-handoff/render/state-renderer.js";

/** @type {Array<{ id: string, state: Record<string, any>, context: { handoffId: string, packageHash: string, [key: string]: any } }>} */
const cases = JSON.parse(
  readFileSync(
    new URL("../../test/fixtures/hsm/cases.json", import.meta.url),
    "utf8",
  ),
).cases;
const normal = cases.find((item) => item.id === "normal");
const conflict = cases.find((item) => item.id === "source-conflict");
const missing = cases.find((item) => item.id === "missing-acceptance");

await test("scripted successor answers critical questions from the package", () => {
  assert.ok(normal);
  const packageText = renderState(normal.state, normal.context).handoffMarkdown;
  const result = evaluateBlind({
    packageText,
    expectedFacts: ["完成交接", "可审核", "继续实现"],
  });
  assert.equal(result.blindAccuracy, 1);
  assert.equal(result.unsupportedClaims, 0);
  assert.equal(result.passed, true);
  assert.ok(result.answers.goal?.includes("目标"));
});

await test("missing facts and hallucinated answers fail", () => {
  assert.ok(conflict);
  const packageText = renderState(
    conflict.state,
    conflict.context,
  ).handoffMarkdown;
  const hallucinated = evaluateBlind({
    packageText,
    expectedFacts: ["this fact was never supplied"],
    successor: (question) =>
      question.id === "goal"
        ? "invented answer"
        : createScriptedSuccessor(packageText)(question),
  });
  assert.ok(hallucinated.unsupportedClaims > 0);
  assert.equal(hallucinated.passed, false);
  assert.equal(hallucinated.conflictOrStale, true);
});

await test("missing acceptance is visible in the gap answer", () => {
  assert.ok(missing);
  const packageText = renderState(
    missing.state,
    missing.context,
  ).handoffMarkdown;
  const result = evaluateBlind({
    packageText,
    expectedFacts: ["intent.acceptance", "补验收"],
  });
  assert.equal(result.passed, true);
});

await test("empty question set and missing sections fail closed", () => {
  const empty = evaluateBlind({ packageText: "", questions: [] });
  assert.equal(empty.blindAccuracy, 0);
  assert.equal(empty.passed, false);
  const missing = evaluateBlind({
    packageText: "# no sections",
    questions: [{ id: "x", section: "missing", fact: "" }],
  });
  assert.equal(missing.answers.x, "unknown");
  assert.equal(missing.passed, false);
});
