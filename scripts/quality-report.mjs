import { execFileSync } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import process from "node:process";
import YAML from "yaml";

const root = process.cwd();
const reportPath = path.join(root, "quality-report.json");
const coveragePath = path.join(root, "coverage", "coverage-summary.json");
const mutationPath = path.join(root, "reports", "mutation", "mutation.json");
const waiverPath = path.join(root, "quality", "waivers.yaml");

/**
 * Read optional JSON data.
 *
 * @param {string} file Absolute file path.
 * @returns {Promise<Record<string, unknown> | null>} Parsed object or null.
 */
async function optionalJson(file) {
  try {
    const parsed = JSON.parse(await readFile(file, "utf8"));
    return typeof parsed === "object" && parsed !== null ? parsed : null;
  } catch {
    return null;
  }
}

/**
 * Extract a stable mutation score from a Stryker JSON report.
 *
 * @param {Record<string, unknown> | null} report Stryker report.
 * @returns {Record<string, number> | null} Counts and score, or null.
 */
function summarizeMutation(report) {
  if (
    report === null ||
    typeof report.files !== "object" ||
    report.files === null
  ) {
    return null;
  }
  const counts = {
    killed: 0,
    survived: 0,
    timeout: 0,
    noCoverage: 0,
    error: 0,
  };
  for (const file of Object.values(report.files)) {
    if (typeof file !== "object" || file === null) {
      continue;
    }
    const mutants =
      /** @type {{ mutants?: { status?: string }[] }} */ (file).mutants ?? [];
    for (const mutant of mutants) {
      switch (mutant.status) {
        case "Killed":
          counts.killed += 1;
          break;
        case "Survived":
          counts.survived += 1;
          break;
        case "Timeout":
          counts.timeout += 1;
          break;
        case "NoCoverage":
          counts.noCoverage += 1;
          break;
        default:
          counts.error += 1;
      }
    }
  }
  const total =
    counts.killed + counts.survived + counts.timeout + counts.noCoverage;
  return {
    ...counts,
    score: total === 0 ? 0 : Math.round((counts.killed / total) * 10000) / 100,
  };
}

/**
 * Read current Git commit, if available.
 *
 * @returns {string} Commit SHA or "uncommitted".
 */
function commit() {
  try {
    return execFileSync("git", ["rev-parse", "HEAD"], {
      encoding: "utf8",
    }).trim();
  } catch {
    return "uncommitted";
  }
}

/**
 * Build the machine-readable quality report.
 *
 * @returns {Promise<void>} Resolves after writing quality-report.json.
 */
async function main() {
  const pkg = JSON.parse(
    await readFile(path.join(root, "package.json"), "utf8"),
  );
  const coverage = await optionalJson(coveragePath);
  const mutation = await optionalJson(mutationPath);
  const waiverText = await readFile(waiverPath, "utf8");
  const waivers = YAML.parse(waiverText);
  const report = {
    schemaVersion: 1,
    commit: commit(),
    generatedAt: new Date().toISOString(),
    toolVersions: pkg.devDependencies,
    coverage: coverage === null ? null : coverage.total,
    mutation: summarizeMutation(mutation),
    waivers: Array.isArray(waivers) ? waivers : [],
    notes: "Run `pnpm quality` first; mutation is a release-time gate.",
  };
  await writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`, "utf8");
  console.log(`quality report written: ${reportPath}`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
