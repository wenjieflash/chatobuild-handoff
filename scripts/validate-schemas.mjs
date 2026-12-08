import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import process from "node:process";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const Ajv2020 = /** @type {new (options: Record<string, unknown>) => {
  addSchema: (schema: object, key?: string) => void;
  getSchema: (key: string) => ((doc: unknown) => boolean) | undefined;
  compile: (schema: object) => (doc: unknown) => boolean;
}} */ (/** @type {unknown} */ (require("ajv/dist/2020")));

const root = process.cwd();
const vectorDir = path.join(root, "test-vectors");
const reportDir = path.join(root, "reports");
const reportPath = path.join(reportDir, "schema.json");
mkdirSync(reportDir, { recursive: true });

const index = JSON.parse(
  readFileSync(path.join(vectorDir, "index.json"), "utf8"),
);
const ajv = new Ajv2020({
  strict: false,
  validateFormats: false,
  allErrors: true,
});
const validators = new Map();
const failures = [];

for (const [name, relativePath] of Object.entries(index.schemas)) {
  const schema = JSON.parse(
    readFileSync(path.resolve(vectorDir, relativePath), "utf8"),
  );
  ajv.addSchema(schema, name);
  validators.set(name, ajv.getSchema(name));
}

let schemaVectors = 0;
for (const vector of index.vectors) {
  if (vector.kind !== "schema") {
    continue;
  }
  schemaVectors += 1;
  const validator = validators.get(vector.schema);
  if (validator === undefined) {
    failures.push(`${vector.id}: unknown schema ${String(vector.schema)}`);
    continue;
  }
  const document = JSON.parse(
    readFileSync(path.join(vectorDir, vector.file), "utf8"),
  );
  const actual = validator(document);
  const expected = vector.expect === "pass";
  if (actual !== expected) {
    failures.push(
      `${vector.id}: expected ${String(vector.expect)}, got ${actual ? "pass" : "fail"}: ${JSON.stringify(validator.errors?.[0] ?? null)}`,
    );
  }
}

const validateManifest = validators.get("manifest");
if (validateManifest === undefined) {
  throw new Error("manifest schema was not compiled");
}
let canonicalManifests = 0;
for (const vector of index.vectors) {
  if (vector.kind !== "canonical-manifest") {
    continue;
  }
  canonicalManifests += 1;
  const document = JSON.parse(
    readFileSync(path.join(vectorDir, vector.file), "utf8"),
  );
  if (!validateManifest(document.input)) {
    failures.push(
      `${vector.id}: canonical input does not satisfy manifest schema: ${JSON.stringify(validateManifest.errors?.[0] ?? null)}`,
    );
  }
}

const report = {
  schemaVersion: 1,
  compiledSchemas: validators.size,
  schemaVectors,
  canonicalManifests,
  failures,
};
writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`, "utf8");

if (failures.length > 0) {
  throw new Error(failures.join("\n"));
}
console.log(
  `schema validation OK: ${validators.size} schemas, ${schemaVectors} schema vectors, ${canonicalManifests} canonical manifests`,
);
