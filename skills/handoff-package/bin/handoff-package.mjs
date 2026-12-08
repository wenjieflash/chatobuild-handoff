#!/usr/bin/env node
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createSchemaValidator } from "../lib/protocol/index.js";
import { writePackage, verifyPackage } from "../lib/package/index.js";

const skillRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);

/**
 * Parse `--key value` pairs and one positional command.
 *
 * @param {string[]} argv Arguments after the script name.
 * @returns {{ command: string, positionals: string[], options: Record<string, string> }} Parsed arguments.
 */
function parseArguments(argv) {
  const positionals = [];
  const options = {};
  for (let index = 0; index < argv.length; index += 1) {
    const value = argv[index];
    if (value.startsWith("--")) {
      const next = argv[index + 1];
      if (next === undefined || next.startsWith("--")) {
        throw new Error(`missing value for ${value}`);
      }
      options[value.slice(2)] = next;
      index += 1;
    } else {
      positionals.push(value);
    }
  }
  return { command: positionals.shift() ?? "", positionals, options };
}

/**
 * Read a JSON file.
 *
 * @param {string} file File path.
 * @returns {Promise<Record<string, unknown>>} Parsed JSON.
 */
async function readJson(file) {
  return JSON.parse(await readFile(path.resolve(file), "utf8"));
}

/**
 * Execute the author command.
 *
 * @param {Record<string, string>} options CLI options.
 * @returns {Promise<void>} Resolves when written.
 */
async function author(options) {
  for (const required of ["content", "evidence", "manifest", "out"]) {
    if (options[required] === undefined) {
      throw new Error(`missing --${required}`);
    }
  }
  const result = await writePackage({
    directory: path.resolve(options.out),
    content: await readJson(options.content),
    evidence: await readJson(options.evidence),
    manifest: await readJson(options.manifest),
    validator: createSchemaValidator(
      path.resolve(options["schema-dir"] ?? path.join(skillRoot, "schema")),
    ),
    createdAt: options["created-at"],
  });
  process.stdout.write(`${JSON.stringify(result)}\n`);
}

/**
 * Execute the validate command.
 *
 * @param {string[]} positionals Positional arguments.
 * @returns {Promise<void>} Resolves when verified.
 */
async function validate(positionals) {
  const directory = positionals[0];
  if (directory === undefined) {
    throw new Error("missing package directory");
  }
  const result = await verifyPackage(path.resolve(directory));
  process.stdout.write(`${JSON.stringify(result)}\n`);
}

/**
 * Run the CLI.
 *
 * @returns {Promise<void>} Resolves on success.
 */
async function main() {
  const args = parseArguments(process.argv.slice(2));
  if (args.command === "author") {
    await author(args.options);
  } else if (args.command === "validate") {
    await validate(args.positionals);
  } else {
    throw new Error("usage: handoff-package author|validate");
  }
}

main().catch((error) => {
  process.stderr.write(
    `${error instanceof Error ? error.message : String(error)}\n`,
  );
  process.exitCode = 1;
});
