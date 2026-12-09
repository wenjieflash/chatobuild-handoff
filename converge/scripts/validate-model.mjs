#!/usr/bin/env node
import { readFile } from "node:fs/promises";
import path from "node:path";
import YAML from "yaml";

const root = path.resolve(
  path.dirname(new URL(import.meta.url).pathname),
  "..",
);
const files = [
  "product.yaml",
  "quality.yaml",
  "workflows.yaml",
  "gates.yaml",
  "capabilities.yaml",
  "traceability.yaml",
  "plan.yaml",
];
const errors = [];
const loaded = new Map();
for (const file of files) {
  const value = YAML.parse(
    await readFile(path.join(root, "model", file), "utf8"),
  );
  loaded.set(file, value);
  if (value.version !== 1) {
    errors.push(`${file}: unsupported version`);
  }
}
const workflows = loaded.get("workflows.yaml").workflows;
const workflowIds = new Set(
  workflows.map(
    /**
     * @param {Record<string, unknown>} item Item.
     * @returns {string} Id.
     */
    (item) => String(item.id),
  ),
);
for (const requirement of loaded.get("traceability.yaml").requirements) {
  if (
    requirement.workflow !== "all" &&
    !workflowIds.has(requirement.workflow)
  ) {
    errors.push(`${requirement.id}: unknown workflow`);
  }
}
const tasks = loaded.get("plan.yaml").tasks;
const taskIds = new Set(
  tasks.map(
    /**
     * @param {Record<string, unknown>} item Item.
     * @returns {string} Id.
     */
    (item) => String(item.id),
  ),
);
for (const task of tasks) {
  for (const dependency of task.depends_on) {
    if (!taskIds.has(String(dependency))) {
      errors.push(`${task.id}: unknown dependency ${dependency}`);
    }
  }
}
const gates = loaded.get("gates.yaml").gates;
for (const gate of gates) {
  for (const requirement of gate.requires) {
    if (!requirement) {
      errors.push(`${gate.id}: empty requirement`);
    }
  }
}
if (errors.length > 0) {
  process.stderr.write(`${errors.join("\n")}\n`);
  process.exitCode = 1;
} else {
  process.stdout.write(
    `converge model OK: ${files.length} model files, ${tasks.length} tasks, ${workflows.length} workflows, ${gates.length} gates\n`,
  );
}
