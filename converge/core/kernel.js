/**
 * Validate a plan DAG and status references.
 *
 * @param {{ tasks: Array<{ id: string, depends_on: string[] }>, statuses: Record<string, string> }} plan Plan.
 * @returns {{ valid: boolean, errors: string[] }} Result.
 */
export function validatePlan(plan) {
  const errors = [];
  const ids = new Set(plan.tasks.map((task) => task.id));
  for (const task of plan.tasks) {
    if (new Set(task.depends_on).size !== task.depends_on.length) {
      errors.push(`${task.id}: duplicate dependency`);
    }
    for (const dependency of task.depends_on) {
      if (!ids.has(dependency)) {
        errors.push(`${task.id}: unknown dependency ${dependency}`);
      }
    }
    if (!Object.hasOwn(plan.statuses, task.id)) {
      errors.push(`${task.id}: missing status`);
    }
  }
  const visiting = new Set();
  const visited = new Set();
  function visit(/** @type {string} */ id) {
    if (visiting.has(id)) {
      errors.push(`cycle at ${id}`);
      return;
    }
    if (visited.has(id)) {
      return;
    }
    visiting.add(id);
    const task = plan.tasks.find((item) => item.id === id);
    for (const dependency of task?.depends_on ?? []) {
      if (ids.has(dependency)) {
        visit(dependency);
      }
    }
    visiting.delete(id);
    visited.add(id);
  }
  for (const task of plan.tasks) {
    visit(task.id);
  }
  return { valid: errors.length === 0, errors };
}

/**
 * Select planned units whose dependencies are verified.
 *
 * @param {Array<{ id: string, depends_on: string[], status: string }>} tasks Tasks.
 * @returns {Array<{ id: string, depends_on: string[], status: string }>} Ready tasks.
 */
export function readyWorkUnits(tasks) {
  const statuses = new Map(tasks.map((task) => [task.id, task.status]));
  return tasks.filter(
    (task) =>
      task.status === "planned" &&
      task.depends_on.every((id) => statuses.get(id) === "verified"),
  );
}

/**
 * Mark evidence stale when any binding changes.
 *
 * @param {{ commit: string, planDigest: string, definitionDigest: string }} expected Expected binding.
 * @param {{ commit: string, planDigest: string, definitionDigest: string }} actual Evidence binding.
 * @returns {{ status: "verified" | "stale", reasons: string[] }} Result.
 */
export function invalidateEvidence(expected, actual) {
  const reasons = [];
  for (const key of ["commit", "planDigest", "definitionDigest"]) {
    const field = /** @type {"commit" | "planDigest" | "definitionDigest"} */ (
      key
    );
    if (expected[field] !== actual[field]) {
      reasons.push(`${key} changed`);
    }
  }
  return { status: reasons.length === 0 ? "verified" : "stale", reasons };
}

/**
 * Compute a conservative next state for one work unit.
 *
 * @param {string} current Current state.
 * @param {string} event Event.
 * @returns {string} Next state.
 */
export function transition(current, event) {
  const transitions = {
    planned: { ready: "ready", cancel: "cancelled" },
    ready: { start: "executing", block: "blocked", cancel: "cancelled" },
    executing: {
      verify: "verifying",
      fail: "failed-closed",
      recover: "recovery-required",
    },
    verifying: { pass: "verified", stale: "stale", fail: "failed-closed" },
    verified: { accept: "accepted", stale: "stale" },
    accepted: { deliver: "delivered", stale: "stale" },
    blocked: { retry: "ready", cancel: "cancelled" },
    stale: { replan: "ready", cancel: "cancelled" },
    "recovery-required": {
      reconcile: "ready",
      abandon: "failed-closed",
      fail: "failed-closed",
    },
    "failed-closed": { replan: "ready", cancel: "cancelled" },
    delivered: {},
    cancelled: {},
  };
  const next = /** @type {Record<string, Record<string, string>>} */ (
    transitions
  )[current]?.[event];
  if (next === undefined) {
    throw new Error(`invalid transition: ${current} + ${event}`);
  }
  return next;
}
