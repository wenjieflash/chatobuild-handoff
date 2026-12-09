#!/usr/bin/env node
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const planPath = path.join(root, "docs/probes/G1-T0-plan.md");
const required = [
  "## Scope",
  "## Authorization",
  "## Isolation",
  "## Read-only commands",
  "## T0 observations",
  "## Evidence",
  "## Rollback",
  "## Stop conditions",
];

/**
 * Validate the probe plan without touching DSH.
 *
 * @param {string} file Plan path.
 * @returns {Promise<{ planValid: boolean, missing: string[] }>} Result.
 */
async function checkPlan(file) {
  const text = await readFile(path.resolve(file), "utf8");
  const missing = required.filter((heading) => !text.includes(heading));
  return { planValid: missing.length === 0, missing };
}

/**
 * Run the read-only probe check.
 *
 * @returns {Promise<void>} Resolves on success.
 */
async function main() {
  const args = process.argv.slice(2);
  if (args[0] !== "--check-plan") {
    throw new Error("usage: probe-readonly.mjs --check-plan <file>");
  }
  const file = args[1] ?? planPath;
  const result = await checkPlan(file);
  process.stdout.write(`${JSON.stringify(result)}\n`);
  if (!result.planValid) {
    process.exitCode = 1;
  }
}

await main();
