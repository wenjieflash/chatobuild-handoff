import { readFile } from "node:fs/promises";
import path from "node:path";
import YAML from "yaml";
import { emptyResult, failure, provenance, statement } from "./common.js";

/**
 * Read plan and workflow.
 *
 * @param {string} cwd Working directory.
 * @returns {Promise<{ plan: Record<string, any>, workflow: Record<string, any> }>} Documents.
 */
async function readPlanning(cwd) {
  return {
    plan: YAML.parse(
      await readFile(path.join(cwd, "plan", "plan.yaml"), "utf8"),
    ),
    workflow: YAML.parse(
      await readFile(path.join(cwd, "workflow.yaml"), "utf8"),
    ),
  };
}

/**
 * Select the next task.
 *
 * @param {Record<string, any>} plan Plan.
 * @param {Record<string, any>} workflow Workflow.
 * @param {string | undefined} preferredPhase Preferred phase.
 * @param {string | undefined} preferredTask Preferred task id.
 * @returns {Record<string, any> | undefined} Task.
 */
function selectNext(plan, workflow, preferredPhase, preferredTask) {
  const statuses = workflow.tasks ?? {};
  /** @type {Array<Record<string, any>>} */
  const tasks = plan.tasks ?? [];
  if (preferredTask !== undefined) {
    const exact = tasks.find((task) => task.id === preferredTask);
    if (exact !== undefined) {
      return exact;
    }
  }
  const scoped =
    preferredPhase === undefined
      ? tasks
      : tasks.filter((task) => task.phase === preferredPhase);
  return (
    scoped.find((task) => statuses[task.id] === "active") ??
    scoped.find((task) => statuses[task.id] === "planned")
  );
}
/**
 * Build the next-action result.
 *
 * @param {Record<string, any>} next Task.
 * @returns {Record<string, any>} Result.
 */
function nextResult(next) {
  const observedAt = new Date().toISOString();
  /** @type {Record<string, any>} */
  const result = emptyResult();
  result.provenance.push(
    provenance({
      id: "p-plan",
      kind: "plan",
      ref: `plan:${next.id}`,
      value: next,
      trust: "system",
      observedAt,
    }),
  );
  result.records.statements.push(
    statement({
      id: "plan-next",
      text: `下一项：${next.title}`,
      provenanceId: "p-plan",
      observedAt,
    }),
  );
  result.records.nextActions.push({
    id: "next-plan",
    action: next.title,
    dependsOn: next.depends_on ?? [],
    doneWhen: next.outputs?.length
      ? `产出 ${next.outputs.join(", ")} 并有 evidence`
      : "DoD 满足",
    status: "pending",
    provenanceIds: ["p-plan"],
  });
  return result;
}

/** @type {{ id: string, priority: number, collect: (context: Record<string, any>) => Promise<Record<string, any>> }} */
export const planAdapter = {
  id: "plan",
  priority: 70,
  async collect(context) {
    const cwd = typeof context.cwd === "string" ? context.cwd : ".";
    try {
      const planning = await readPlanning(cwd);
      const next = selectNext(
        planning.plan,
        planning.workflow,
        context.planPhase,
        context.planTaskId,
      );
      if (next === undefined) {
        /** @type {Record<string, any>} */
        const result = emptyResult();
        result.warnings.push("no active or planned task");
        return result;
      }
      return nextResult(next);
    } catch (error) {
      return failure(
        "PLAN_UNAVAILABLE",
        error instanceof Error ? error.message : String(error),
      );
    }
  },
};
