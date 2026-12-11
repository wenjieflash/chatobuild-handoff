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
 * Read project identity and a short description.
 *
 * @param {string} cwd Working directory.
 * @returns {Promise<{ name: string, description: string }>} Project.
 */
async function readProject(cwd) {
  try {
    const pkg = JSON.parse(
      await readFile(path.join(cwd, "package.json"), "utf8"),
    );
    let description = "";
    try {
      const readme = await readFile(path.join(cwd, "README.md"), "utf8");
      description =
        readme
          .replace(/^#.*$/gm, "")
          .trim()
          .split(/\n\s*\n/)[0]
          ?.replace(/\s+/g, " ")
          .slice(0, 500) ?? "";
    } catch {
      description = "";
    }
    return { name: String(pkg.name ?? "unknown"), description };
  } catch {
    return { name: "unknown", description: "" };
  }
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
 * Select a milestone for a task.
 *
 * @param {Record<string, any>} plan Plan.
 * @param {Record<string, any>} workflow Workflow.
 * @param {Record<string, any>} next Task.
 * @returns {Record<string, any> | undefined} Milestone.
 */
function selectMilestone(plan, workflow, next) {
  /** @type {Array<Record<string, any>>} */
  const milestones = plan.milestones ?? [];
  const related = milestones.find((item) =>
    (item.requires_phases ?? []).includes(next.phase),
  );
  return (
    related ??
    milestones.find(
      (item) => workflow.milestones?.[item.id]?.status !== "approved",
    )
  );
}

/**
 * Add orientation statements to the result.
 *
 * @param {{ result: Record<string, any>, project: { name: string, description: string }, planning: Record<string, any>, next: Record<string, any>, observedAt: string }} input Input.
 * @returns {void}
 */
function addOrientation(input) {
  const { result, project, planning, next, observedAt } = input;
  const milestone = selectMilestone(planning.plan, planning.workflow, next);
  result.provenance.push(
    provenance({
      id: "p-project",
      kind: "plan",
      ref: `project:${project.name}`,
      value: project,
      trust: "system",
      observedAt,
    }),
  );
  result.records.statements.push(
    statement({
      id: "project-identity",
      text: `项目：${project.name}${project.description ? `。${project.description}` : ""}`,
      provenanceId: "p-project",
      observedAt,
      section: "goal-state",
    }),
  );
  if (milestone !== undefined) {
    result.records.statements.push(
      statement({
        id: "project-milestone",
        text: `当前里程碑：${milestone.title}（${milestone.id}）`,
        provenanceId: "p-plan",
        observedAt,
        section: "goal-state",
      }),
    );
  }
  result.records.statements.push(
    statement({
      id: "project-phase",
      text: `当前阶段：${next.phase}；当前任务：${next.id} — ${next.title}`,
      provenanceId: "p-plan",
      observedAt,
      section: "goal-state",
    }),
  );
}

/**
 * Build the next-action result.
 *
 * @param {Record<string, any>} next Task.
 * @param {Record<string, any>} planning Planning documents.
 * @param {{ name: string, description: string }} project Project.
 * @returns {Record<string, any>} Result.
 */
function nextResult(next, planning, project) {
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
  addOrientation({ result, project, planning, next, observedAt });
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
      const project = await readProject(cwd);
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
      return nextResult(next, planning, project);
    } catch (error) {
      return failure(
        "PLAN_UNAVAILABLE",
        error instanceof Error ? error.message : String(error),
      );
    }
  },
};
