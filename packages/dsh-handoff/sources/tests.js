import { emptyResult, provenance, statement } from "./common.js";

/** @type {{ id: string, priority: number, collect: (context: Record<string, any>) => Promise<Record<string, any>> }} */
export const testsAdapter = {
  id: "tests",
  priority: 80,
  async collect(context) {
    /** @type {Record<string, any>} */
    const result = emptyResult();
    const observations = Array.isArray(context.tests) ? context.tests : [];
    if (observations.length === 0) {
      result.warnings.push("no test observations supplied");
      return result;
    }
    const observedAt = new Date().toISOString();
    for (const [index, observation] of observations.entries()) {
      const id = `test-${index + 1}`;
      const text = `${String(observation.command ?? "test")} exit=${String(observation.exitCode ?? "unknown")} passed=${String(observation.passed ?? 0)} failed=${String(observation.failed ?? 0)}`;
      result.provenance.push(
        provenance({
          id: `p-${id}`,
          kind: "test",
          ref: `test:${index + 1}`,
          value: observation,
          trust: "tool",
          observedAt,
        }),
      );
      result.records.statements.push(
        statement({ id, text, provenanceId: `p-${id}`, observedAt }),
      );
      if (observation.failed > 0 || observation.exitCode !== 0) {
        result.warnings.push(`${id} did not pass`);
      }
    }
    return result;
  },
};
