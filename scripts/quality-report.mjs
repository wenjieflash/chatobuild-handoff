import { execFileSync } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import process from "node:process";
import YAML from "yaml";

const root = process.cwd();
const reportPath = path.join(root, "quality-report.json");
const coveragePath = path.join(root, "coverage", "coverage-summary.json");
const mutationPath = path.join(root, "reports", "mutation", "mutation.json");
const eslintPath = path.join(root, "reports", "eslint.json");
const architecturePath = path.join(root, "reports", "architecture.json");
const duplicationPath = path.join(
  root,
  "reports",
  "jscpd",
  "jscpd-report.json",
);
const qualityConfigPath = path.join(root, "quality", "config.json");
const knipPath = path.join(root, "reports", "knip.json");
const schemaPath = path.join(root, "reports", "schema.json");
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
 * Summarize ESLint JSON without publishing source text.
 *
 * @param {unknown} report ESLint JSON array.
 * @returns {Record<string, number> | null} Error/file/complexity counts.
 */
function summarizeEslint(report) {
  if (!Array.isArray(report)) {
    return null;
  }
  const messages = report.flatMap((entry) =>
    typeof entry === "object" && entry !== null && Array.isArray(entry.messages)
      ? entry.messages
      : [],
  );
  return {
    files: report.length,
    errors: report.reduce(
      (sum, entry) => sum + (Number(entry.errorCount) || 0),
      0,
    ),
    warnings: report.reduce(
      (sum, entry) => sum + (Number(entry.warningCount) || 0),
      0,
    ),
    complexityViolations: messages.filter(
      (message) =>
        message.ruleId === "complexity" ||
        message.ruleId === "sonarjs/cognitive-complexity",
    ).length,
  };
}

/**
 * Summarize dependency-cruiser output.
 *
 * @param {Record<string, unknown> | null} report Dependency-cruiser JSON.
 * @returns {Record<string, number> | null} Violation and module counts.
 */
function summarizeArchitecture(report) {
  if (
    report === null ||
    typeof report.summary !== "object" ||
    report.summary === null
  ) {
    return null;
  }
  const summary = /** @type {Record<string, number>} */ (report.summary);
  return {
    violations: Number(summary.violations) || 0,
    modules: Number(summary.totalCruised) || 0,
    dependencies: Number(summary.totalDependenciesCruised) || 0,
  };
}

/**
 * Summarize jscpd output.
 *
 * @param {Record<string, unknown> | null} report jscpd report.
 * @returns {Record<string, number> | null} Duplicate counts.
 */
function summarizeDuplication(report) {
  if (
    report === null ||
    typeof report.statistics !== "object" ||
    report.statistics === null
  ) {
    return null;
  }
  const statistics = /** @type {Record<string, unknown>} */ (report.statistics);
  const total = /** @type {Record<string, number>} */ (statistics.total ?? {});
  return {
    clones: Number(total.clones) || 0,
    percentage: Number(total.percentage) || 0,
    lines: Number(total.lines) || 0,
  };
}

/**
 * Summarize knip JSON without publishing source text.
 *
 * @param {unknown} report knip JSON.
 * @returns {Record<string, number> | null} Issue counts.
 */
function summarizeKnip(report) {
  if (report === null || typeof report !== "object" || Array.isArray(report)) {
    return null;
  }
  const record = /** @type {Record<string, unknown>} */ (report);
  /** @type {Record<string, number>} */
  const counts = {};
  for (const [key, value] of Object.entries(record)) {
    if (Array.isArray(value)) {
      counts[key] = value.length;
    }
  }
  return counts;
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
  const eslint = await optionalJson(eslintPath);
  const architecture = await optionalJson(architecturePath);
  const duplication = await optionalJson(duplicationPath);
  const tierConfig = await optionalJson(qualityConfigPath);
  const knip = await optionalJson(knipPath);
  const schemas = await optionalJson(schemaPath);
  const waiverText = await readFile(waiverPath, "utf8");
  const waivers = YAML.parse(waiverText);
  const report = {
    schemaVersion: 1,
    commit: commit(),
    generatedAt: new Date().toISOString(),
    toolVersions: pkg.devDependencies,
    coverage: coverage === null ? null : coverage.total,
    eslint: summarizeEslint(eslint),
    architecture: summarizeArchitecture(architecture),
    duplication: summarizeDuplication(duplication),
    deadCode: summarizeKnip(knip),
    schemas,
    mutation: summarizeMutation(mutation),
    waivers: Array.isArray(waivers) ? waivers : [],
    tierConfig,
    notes: "Run `pnpm quality` first; mutation is a release-time gate.",
  };
  await writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`, "utf8");
  console.log(`quality report written: ${reportPath}`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
