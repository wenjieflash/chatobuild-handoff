import { readFile } from "node:fs/promises";
import path from "node:path";
import process from "node:process";
import YAML from "yaml";

const file = process.env.QUALITY_WAIVER_FILE
  ? path.resolve(process.env.QUALITY_WAIVER_FILE)
  : path.resolve("quality/waivers.yaml");

const required = [
  "id",
  "path",
  "rule",
  "current",
  "allowed",
  "reason",
  "owner",
  "issue",
  "expiresAt",
  "mitigation",
];

/**
 * Validate one waiver record.
 *
 * @param {unknown} value Raw YAML value.
 * @param {number} index Record index for diagnostics.
 * @returns {string[]} Errors.
 */
function validate(value, index) {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return [`waiver[${index}] must be an object`];
  }
  const record = /** @type {Record<string, unknown>} */ (value);
  const errors = required
    .filter((key) => record[key] === undefined)
    .map((key) => `waiver[${index}] missing ${key}`);
  if (record.expiresAt !== undefined && typeof record.expiresAt === "string") {
    const expiry = Date.parse(`${record.expiresAt}T23:59:59Z`);
    if (!Number.isFinite(expiry)) {
      errors.push(`waiver[${index}] expiresAt is invalid`);
    } else if (expiry < Date.now()) {
      errors.push(
        `waiver[${index}] (${String(record.id)}) expired at ${record.expiresAt}`,
      );
    }
  }
  return errors;
}

/**
 * Load and validate the waiver file.
 *
 * @returns {Promise<void>} Resolves when all waivers are valid.
 */
async function main() {
  const raw = await readFile(file, "utf8");
  const parsed = YAML.parse(raw);
  if (!Array.isArray(parsed)) {
    throw new Error("waiver file must be a YAML sequence");
  }
  const errors = parsed.flatMap((value, index) => validate(value, index));
  if (errors.length > 0) {
    throw new Error(errors.join("\n"));
  }
  console.log(`waivers OK (${parsed.length})`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
