import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { ProtocolValidationError } from "./errors.js";

const require = createRequire(import.meta.url);
const Ajv2020 = /** @type {new (options: Record<string, unknown>) => {
  addSchema: (schema: object, key?: string) => void;
  getSchema: (key: string) => ((doc: unknown) => boolean) | undefined;
}} */ (/** @type {unknown} */ (require("../../vendor/ajv/dist/2020")));
const schemaFiles = {
  content: "content.schema.json",
  evidence: "evidence.schema.json",
  manifest: "manifest.schema.json",
  committed: "committed.schema.json",
  journal: "journal.schema.json",
  "handoff-state": "handoff-state.schema.json",
  review: "review.schema.json",
};

/**
 * Create a schema validator for the protocol documents.
 *
 * @param {string | URL} schemaDirectory Directory containing protocol/v1 schemas.
 * @returns {{ validate: (kind: string, document: unknown) => { valid: boolean, errors: unknown[] } }} Validator.
 */
export function createSchemaValidator(schemaDirectory) {
  const directory =
    schemaDirectory instanceof URL
      ? fileURLToPath(schemaDirectory)
      : path.resolve(schemaDirectory);
  const ajv = new Ajv2020({
    strict: false,
    validateFormats: false,
    allErrors: true,
  });
  for (const [kind, filename] of Object.entries(schemaFiles)) {
    const schema = JSON.parse(
      readFileSync(path.join(directory, filename), "utf8"),
    );
    ajv.addSchema(schema, kind);
  }

  return {
    /**
     * Validate one document against its schema.
     *
     * @param {string} kind Schema name.
     * @param {unknown} document Parsed JSON document.
     * @returns {{ valid: boolean, errors: unknown[] }} Result.
     */
    validate(kind, document) {
      const validate =
        /** @type {(((doc: unknown) => boolean) & { errors?: unknown[] }) | undefined} */ (
          ajv.getSchema(kind)
        );
      if (validate === undefined) {
        throw new ProtocolValidationError(
          "PACKAGE_INVALID",
          `unknown schema: ${kind}`,
          { kind },
        );
      }
      const valid = validate(document);
      return {
        valid: Boolean(valid),
        errors: valid ? [] : [...(validate.errors ?? [])],
      };
    },
  };
}
