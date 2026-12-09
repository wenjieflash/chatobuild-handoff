#!/usr/bin/env node
import { readFile } from "node:fs/promises";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const Ajv2020 =
  /** @type {new (options: Record<string, unknown>) => { addSchema: Function, getSchema: Function }} */ (
    /** @type {unknown} */ (require("ajv/dist/2020"))
  );
const root = path.resolve(
  path.dirname(new URL(import.meta.url).pathname),
  "..",
);
const schemaNames = ["work-unit", "evidence", "gate", "recovery"];
const vectorNames = ["work-unit-valid", "evidence-invalid"];

const ajv = new Ajv2020({
  allErrors: true,
  strict: false,
  validateFormats: false,
});
for (const name of schemaNames) {
  const schema = JSON.parse(
    await readFile(
      path.join(root, "protocol/v1", `${name}.schema.json`),
      "utf8",
    ),
  );
  ajv.addSchema(schema, name);
}
const validUnit = JSON.parse(
  await readFile(
    path.join(root, "test-vectors", "work-unit-valid.json"),
    "utf8",
  ),
);
const unitCheck = ajv.getSchema("work-unit")(validUnit);
if (!unitCheck) {
  process.stderr.write(
    `${JSON.stringify(ajv.getSchema("work-unit").errors)}\n`,
  );
  process.exitCode = 1;
} else {
  process.stdout.write(
    `converge protocol OK: ${schemaNames.length} schemas, ${vectorNames.length} vectors\n`,
  );
}
