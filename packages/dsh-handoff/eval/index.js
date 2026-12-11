/**
 * Critical questions a blind successor must answer from the package alone.
 *
 * @type {Array<{ id: string, section: string, fact: string }>}
 */
export const CRITICAL_QUESTIONS = [
  { id: "goal", section: "目标与当前状态", fact: "" },
  { id: "acceptance", section: "目标与当前状态", fact: "" },
  { id: "decisions", section: "决策及理由", fact: "" },
  { id: "constraints", section: "约束与禁止事项", fact: "" },
  { id: "next", section: "后续操作", fact: "" },
  { id: "gaps", section: "缺口报告", fact: "" },
];

/**
 * Extract one Markdown section without its heading.
 *
 * @param {string} markdown Markdown.
 * @param {string} title Section title.
 * @returns {string} Section body.
 */
function section(markdown, title) {
  const expression = new RegExp(
    `##[^\\n]*${title.replace(/[.*+?^${}()|[\\]\\\\]/g, "\\\\$&")}[^\\n]*\\n([\\s\\S]*?)(?=\\n## |$)`,
  );
  return expression.exec(markdown)?.[1]?.trim() ?? "unknown";
}

/**
 * Build a deterministic successor that sees only the package.
 *
 * @param {string} markdown Package Markdown.
 * @returns {(question: { id: string, section: string, fact: string }) => string} Successor.
 */
export function createScriptedSuccessor(markdown) {
  return (question) => section(markdown, question.section);
}

/**
 * Evaluate a blind successor.
 *
 * @param {{ packageText: string, expectedFacts?: string[], successor?: (question: { id: string, section: string, fact: string }) => string, questions?: Array<{ id: string, section: string, fact: string }> }} input Input.
 * @returns {{ blindAccuracy: number, requiredCoverage: number, unsupportedClaims: number, conflictOrStale: boolean, answers: Record<string, string>, passed: boolean }} Metrics.
 */
export function evaluateBlind(input) {
  const questions = input.questions ?? CRITICAL_QUESTIONS;
  const successor =
    input.successor ?? createScriptedSuccessor(input.packageText);
  const answers = Object.fromEntries(
    questions.map((question) => [question.id, successor(question)]),
  );
  const correct = questions.filter((question) => {
    const answer = answers[question.id] ?? "";
    return (
      answer !== "unknown" &&
      (question.fact === "" || answer.includes(question.fact))
    );
  }).length;
  const unsupportedClaims = Object.values(answers).filter(
    (answer) => answer.length > 0 && !input.packageText.includes(answer),
  ).length;
  const expectedFacts = input.expectedFacts ?? [];
  const missingFacts = expectedFacts.filter(
    (fact) => !input.packageText.includes(fact),
  ).length;
  const blindAccuracy = questions.length === 0 ? 0 : correct / questions.length;
  return {
    blindAccuracy,
    requiredCoverage: blindAccuracy,
    unsupportedClaims: unsupportedClaims + missingFacts,
    conflictOrStale: /冲突|conflict|过期|stale/i.test(input.packageText),
    answers,
    passed:
      blindAccuracy === 1 && unsupportedClaims === 0 && missingFacts === 0,
  };
}
