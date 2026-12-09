/**
 * @typedef {{ id: string, phase: string, stream: string, title: string, depends_on: string[], owner: string, estimate: [number, number], human_estimate?: [number, number], outputs: string[], evidence: string, dod?: string[] }} Task
 * @typedef {{ id: string, title: string, human: boolean, after: string[] }} Gate
 * @typedef {{ id: string, title: string, design_ref: string, human: boolean, requires_phases?: string[], requires_tasks?: string[], requires_gates: string[], evidence: string }} Milestone
 * @typedef {{ tasks: Task[], gates: Gate[], milestones?: Milestone[], updated: string, version: number, unit: string, principles: string[] }} Plan
 */

import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import process from "node:process";
import YAML from "yaml";

const root = process.cwd();
const planPath = path.join(root, "plan", "plan.yaml");
const workflowPath = path.join(root, "workflow.yaml");
/** @type {Record<string, string>} */
const outputs = {
  plan: path.join(root, "docs", "EXECUTION_PLAN.md"),
  dashboard: path.join(root, "docs", "PLAN-DASHBOARD.md"),
  gates: path.join(root, "docs", "GATES.md"),
  roadmap: path.join(root, "docs", "ROADMAP.md"),
  milestones: path.join(root, "docs", "MILESTONES.md"),
};
/** @type {string[]} */
const phases = ["S0", "P0", "Q0", "P1", "P2", "T0", "D1", "A1", "A2", "A3"];
/** @type {Record<string, string>} */
const phaseTitles = {
  S0: "规格冻结",
  P0: "产品与追溯",
  Q0: "质量与 CI 基线",
  P1: "Portable core",
  P2: "Skill 与公开 RC",
  T0: "DSH 运行时探针",
  D1: "DSH Preview/Prepare",
  A1: "Continue/恢复/Client",
  A2: "崩溃与真实 dogfood",
  A3: "发布身份与最终发布",
};

const plan = /** @type {Plan} */ (YAML.parse(readFileSync(planPath, "utf8")));
const workflow = YAML.parse(readFileSync(workflowPath, "utf8"));
const tasks = plan.tasks;
const milestones = plan.milestones ?? [];
const statuses = workflow.tasks ?? {};
const byId = new Map();
const errors = [];

for (const task of tasks) {
  if (byId.has(task.id)) {
    errors.push(`duplicate task ${task.id}`);
  }
  byId.set(task.id, task);
  const status = statuses[task.id] ?? "planned";
  if (!["done", "active", "planned", "blocked", "cancelled"].includes(status)) {
    errors.push(`${task.id}: unknown status ${status}`);
  }
  if (
    !Array.isArray(task.estimate) ||
    task.estimate.length !== 2 ||
    task.estimate[0] > task.estimate[1]
  ) {
    errors.push(`${task.id}: invalid estimate`);
  }
}
for (const task of tasks) {
  if (
    task.dod !== undefined &&
    (!Array.isArray(task.dod) || task.dod.length === 0)
  ) {
    errors.push(`${task.id}: invalid dod`);
  }
}
for (const task of tasks) {
  if (
    task.phase === "D1" &&
    (!Array.isArray(task.dod) || task.dod.length === 0)
  ) {
    errors.push(`${task.id}: D1 task requires dod`);
  }
}
for (const task of tasks) {
  for (const dep of task.depends_on) {
    if (!byId.has(dep)) {
      errors.push(`${task.id}: unknown dependency ${dep}`);
    }
  }
}
for (const milestone of milestones) {
  for (const phase of milestone.requires_phases ?? []) {
    if (!phases.includes(phase)) {
      errors.push(`${milestone.id}: unknown phase ${phase}`);
    }
  }
  for (const id of milestone.requires_tasks ?? []) {
    if (!byId.has(id)) {
      errors.push(`${milestone.id}: unknown task ${id}`);
    }
  }
  for (const id of milestone.requires_gates) {
    if (!(plan.gates ?? []).some((gate) => gate.id === id)) {
      errors.push(`${milestone.id}: unknown gate ${id}`);
    }
  }
  if (
    (milestone.requires_phases ?? []).length === 0 &&
    (milestone.requires_tasks ?? []).length === 0
  ) {
    errors.push(`${milestone.id}: no tasks or phases`);
  }
}
const visiting = new Set();
const visited = new Set();
/** @type {string[]} */
const order = [];
function visit(/** @type {string} */ id) {
  if (visiting.has(id)) {
    errors.push(`cycle at ${id}`);
    return;
  }
  if (visited.has(id)) {
    return;
  }
  visiting.add(id);
  for (const dep of byId.get(id).depends_on) {
    if (byId.has(dep)) {
      visit(dep);
    }
  }
  visiting.delete(id);
  visited.add(id);
  order.push(id);
}
for (const task of tasks) {
  visit(task.id);
}

const dp = new Map();
for (const id of order) {
  const task = byId.get(id);
  let best = 0;
  let bestMin = 0;
  let predecessor = null;
  for (const dep of task.depends_on) {
    const candidate = dp.get(dep);
    if (candidate !== undefined && candidate.max > best) {
      best = candidate.max;
      bestMin = candidate.min;
      predecessor = dep;
    }
  }
  dp.set(id, {
    min: bestMin + task.estimate[0],
    max: best + task.estimate[1],
    predecessor,
  });
}
const endId = [...dp.entries()].sort(
  (a, b) => b[1].max - a[1].max || a[0].localeCompare(b[0]),
)[0]?.[0];
const critical = [];
for (
  let cursor = endId;
  cursor !== null;
  cursor = dp.get(cursor)?.predecessor ?? null
) {
  critical.push(cursor);
  if (critical.length > tasks.length + 1) {
    break;
  }
}
critical.reverse();

function statusOf(/** @type {string} */ id) {
  return statuses[id] ?? "planned";
}
function gatePassed(/** @type {string} */ id) {
  const status = workflow.gates?.[id]?.status;
  return status === "passed" || status === "approved";
}
function milestoneTaskList(/** @type {Milestone} */ milestone) {
  const phases = new Set(milestone.requires_phases ?? []);
  const ids = new Set(milestone.requires_tasks ?? []);
  return tasks.filter((task) => phases.has(task.phase) || ids.has(task.id));
}
function milestoneInfo(/** @type {Milestone} */ milestone) {
  const scoped = milestoneTaskList(milestone);
  const missingTasks = scoped
    .filter((task) => statusOf(task.id) !== "done")
    .map((task) => task.id);
  const missingGates = milestone.requires_gates.filter((id) => !gatePassed(id));
  const approved = workflow.milestones?.[milestone.id]?.status === "approved";
  if (missingTasks.length === 0 && missingGates.length === 0) {
    if (milestone.human && !approved) {
      return { status: "awaiting-human", missingTasks, missingGates, scoped };
    }
    return { status: "complete", missingTasks, missingGates, scoped };
  }
  return { status: "pending", missingTasks, missingGates, scoped };
}
function phaseRange(/** @type {string} */ phase) {
  const scoped = tasks.filter((task) => task.phase === phase);
  return {
    min: scoped.reduce((sum, task) => sum + task.estimate[0], 0),
    max: scoped.reduce((sum, task) => sum + task.estimate[1], 0),
    humanMin: scoped.reduce(
      (sum, task) => sum + (task.human_estimate?.[0] ?? 0),
      0,
    ),
    humanMax: scoped.reduce(
      (sum, task) => sum + (task.human_estimate?.[1] ?? 0),
      0,
    ),
    done: scoped.filter((task) => statusOf(task.id) === "done").length,
    total: scoped.length,
  };
}
function readyTasks() {
  return tasks.filter(
    (task) =>
      statusOf(task.id) === "planned" &&
      task.depends_on.every((dep) => statusOf(dep) === "done"),
  );
}
function tableFor(/** @type {string} */ phase) {
  const rows = tasks.filter((task) => task.phase === phase);
  return [
    "| 任务 | Owner | 估算 | 依赖 | 状态 | 输出 / 证据 |",
    "|---|---|---:|---|---|---|",
    ...rows.map(
      (task) =>
        `| \`${task.id}\` ${task.title} | ${task.owner} | ${task.estimate[0]}–${task.estimate[1]}h | ${task.human_estimate ? `${task.human_estimate[0]}–${task.human_estimate[1]}h` : "—"} | ${task.depends_on.length ? task.depends_on.map((x) => `\`${x}\``).join(", ") : "—"} | **${statusOf(task.id)}** | ${task.outputs.join(", ")}；\`${task.evidence}\` |`,
    ),
  ];
}

const dodTasks = tasks.filter((task) => task.dod !== undefined);
const dodTable = `## 6.1 Definition of Done

| 任务 | DoD |
|---|---|
${dodTasks.map((task) => `| \`${task.id}\` | ${(task.dod ?? []).join("<br>")} |`).join("\n")}
`;

const done = tasks.filter((task) => statusOf(task.id) === "done").length;
const active = tasks.filter((task) => statusOf(task.id) === "active").length;
const ready = readyTasks();
const totalMin = tasks.reduce((sum, task) => sum + task.estimate[0], 0);
const totalMax = tasks.reduce((sum, task) => sum + task.estimate[1], 0);
const humanMin = tasks.reduce(
  (sum, task) => sum + (task.human_estimate?.[0] ?? 0),
  0,
);
const humanMax = tasks.reduce(
  (sum, task) => sum + (task.human_estimate?.[1] ?? 0),
  0,
);
const criticalMin = dp.get(endId).min;
const criticalMax = dp.get(endId).max;
const milestoneRows = milestones.map((milestone) => {
  const info = milestoneInfo(milestone);
  return `| ${milestone.id} | ${milestone.title} | ${info.status} | ${info.missingTasks.length ? info.missingTasks.map((id) => `\`${id}\``).join(", ") : "—"} | ${info.missingGates.length ? info.missingGates.map((id) => `\`${id}\``).join(", ") : "—"} | \`${milestone.evidence}\` |`;
});
const milestoneMarkdown = `# 里程碑

> 自动生成。来源：\`plan/plan.yaml\` + \`workflow.yaml\`。任务完成不等于里程碑完成；人工里程碑必须由 \`workflow.milestones.<id>.status: approved\` 显式批准。

| 里程碑 | DESIGN | 状态 | 未完成任务 | 未通过门禁 | 证据 |
|---|---|---|---|---|---|
${milestoneRows.join("\n")}

## 状态规则

- \`pending\`：仍有任务或门禁未完成。
- \`awaiting-human\`：任务与门禁已完成，等待人工里程碑批准。
- \`complete\`：任务、门禁、人工批准均满足。
`;

const header = `# 执行计划

> **自动生成，请勿手改。** 来源：[\`plan/plan.yaml\`](../plan/plan.yaml) + [\`workflow.yaml\`](../workflow.yaml)。运行 \`pnpm plan:build\` 重新生成；CI 用 \`pnpm plan:check\` 阻止漂移。
> 更新时间：${plan.updated} 计划版本：v${plan.version} 单位：${plan.unit}

## 1. 第一性原理

${plan.principles.map((item) => `- ${item}`).join("\n")}

## 2. 当前状态

- 完成：**${done}/${tasks.length}**
- 进行中：**${active}**
- 可立即开始：${ready.length ? ready.map((task) => `\`${task.id}\``).join("、") : "无"}
- 计划总估算：**${totalMin}–${totalMax} AI 小时**；人工主动参与：**${humanMin}–${humanMax} 小时**
- 关键路径：**${criticalMin}–${criticalMax} AI 小时**
- 当前阶段：**${workflow.current_stage}**；${workflow.status}
- 下一动作：${workflow.next_action}

| Phase | 目标 | 完成 | AI 估算 | 人工 |
|---|---|---:|---:|---:|
${phases
  .map((phase) => {
    const range = phaseRange(phase);
    return `| ${phase} | ${phaseTitles[phase]} | ${range.done}/${range.total} | ${range.min}–${range.max}h | ${range.humanMin}–${range.humanMax}h |`;
  })
  .join("\n")}

## 3. 里程碑

| 里程碑 | 状态 | 未完成任务 | 未通过门禁 |
|---|---|---|---|
${milestones
  .map((milestone) => {
    const info = milestoneInfo(milestone);
    return `| ${milestone.title} | **${info.status}** | ${info.missingTasks.length ? info.missingTasks.map((id) => `\`${id}\``).join(", ") : "—"} | ${info.missingGates.length ? info.missingGates.map((id) => `\`${id}\``).join(", ") : "—"} |`;
  })
  .join("\n")}

## 4. 阶段依赖

\`\`\`mermaid
flowchart LR
  S0 --> P0 --> Q0 --> P1 --> P2 --> T0 --> D1 --> A1 --> A2 --> A3
\`\`\`

## 5. 门禁

| Gate | 内容 | 人工 | 前置任务 | 当前状态 |
|---|---|---:|---|---|
${(plan.gates ?? [])
  .map((gate) => {
    const complete = gate.after.every((id) => statusOf(id) === "done");
    return `| ${gate.id} | ${gate.title} | ${gate.human ? "是" : "否"} | ${gate.after.map((x) => `\`${x}\``).join(", ")} | ${complete ? "可申请" : "未就绪"} |`;
  })
  .join("\n")}

## 6. 任务

${phases.map((phase) => `### ${phase} — ${phaseTitles[phase]}\n\n${tableFor(phase).join("\n")}`).join("\n\n")}

${dodTable}

## 7. 关键路径

\`\`\`text
${critical.map((id) => `${id} (${byId.get(id).estimate[0]}–${byId.get(id).estimate[1]}h)`).join("\n  ↓\n")}
\`\`\`

## 8. 计划纪律

- 状态只在 \`workflow.yaml\` 更新；任务、依赖、估算只在 \`plan/plan.yaml\` 更新。
- 完成任务必须提交对应 evidence；没有 evidence 的 done 由 \`pnpm plan:check\` 和代码审查阻断。
- 估算变化必须更新 \`plan/plan.yaml\` 并重新生成，不接受手改本文。
- 外部等待、账户升级、凭据获取不计入 AI 小时；它们作为 gate/阻塞记录。
- 任何阶段的范围变化先改 DESIGN/Work Order，再改计划模型。
`;

const dashboard = `# 计划仪表盘

> 自动生成。来源：\`plan/plan.yaml\` + \`workflow.yaml\`。

- 阶段：**${workflow.current_stage}**
- 状态：**${workflow.status}**
- 完成：**${done}/${tasks.length}**
- 下一动作：${workflow.next_action}
- 计划估算：**${totalMin}–${totalMax} AI 小时**；人工：**${humanMin}–${humanMax}h**
- 关键路径：**${criticalMin}–${criticalMax}h**
- 可开始任务：${ready.length ? ready.map((task) => `\`${task.id}\``).join("、") : "无"}
- 里程碑：${milestones.map((milestone) => `**${milestone.id}** ${milestoneInfo(milestone).status}`).join("；")}

## 门禁

${(plan.gates ?? []).map((gate) => `- **${gate.id}** ${gate.title}：${gate.after.every((id) => statusOf(id) === "done") ? "可申请" : "未就绪"}`).join("\n")}
`;

const gates = `# 门禁清单

> 自动生成。人工门禁不能由 AI 自签。

| Gate | 内容 | 前置任务 | 状态 |
|---|---|---|---|
${(plan.gates ?? []).map((gate) => `| ${gate.id} | ${gate.title} | ${gate.after.map((x) => `\`${x}\``).join(", ")} | ${gate.after.every((id) => statusOf(id) === "done") ? "可申请" : "未就绪"} |`).join("\n")}

## 规则

- 人工门禁必须记录批准人、日期、范围与不可逆动作。
- 技术门禁必须有 commit-bound evidence。
- 门禁失败只允许修复、缩范围或停止，不允许用“已完成”状态绕过。
`;

const roadmap = `# 路线图

> 自动生成。详细任务见 [EXECUTION_PLAN.md](./EXECUTION_PLAN.md)。

| 阶段 | 目标 | 估算 |
|---|---|---:|
${phases
  .map((phase) => {
    const range = phaseRange(phase);
    return `| ${phase} | ${phaseTitles[phase]} | ${range.min}–${range.max}h |`;
  })
  .join("\n")}

## 价值顺序

Portable L0 → DSH Prepare → Automated Continue。不得用自动化完成度替代 Portable 价值验证。
`;

for (const [key, content] of Object.entries({
  plan: header,
  dashboard,
  gates,
  roadmap,
  milestones: milestoneMarkdown,
})) {
  const outputPath = /** @type {string} */ (outputs[key]);
  if (process.argv.includes("--check")) {
    const current = readFileSync(outputPath, "utf8");
    if (current !== content) {
      errors.push(`${outputPath} is stale; run pnpm plan:build`);
    }
  } else {
    writeFileSync(outputPath, content, "utf8");
  }
}

if (errors.length > 0) {
  console.error(errors.join("\n"));
  process.exitCode = 1;
} else {
  console.log(
    process.argv.includes("--check") ? "plan check OK" : "plan generated",
  );
}
