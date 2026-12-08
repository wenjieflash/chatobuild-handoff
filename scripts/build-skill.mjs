#!/usr/bin/env node
import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const source = path.join(root, "skills/handoff-package");
const output = path.resolve(
  process.argv[2] ?? path.join(root, "build/skill/handoff-package"),
);
const core = path.join(root, "packages/handoff-core/src");
const schemaSource = path.join(root, "protocol/v1");

/**
 * Locate a package root from a resolved entry point.
 *
 * @param {string} entry Resolved entry file.
 * @param {string} name Package name.
 * @returns {string} Package directory.
 */
function findPackageRoot(entry, name) {
  let directory = path.dirname(entry);
  while (path.basename(directory) !== name) {
    const parent = path.dirname(directory);
    if (parent === directory) {
      throw new Error(`cannot locate package root: ${name}`);
    }
    directory = parent;
  }
  return directory;
}

/**
 * Copy one package directory into the vendored dependency tree.
 *
 * @param {string} name Package name.
 * @param {string} destination Vendor root.
 * @param {NodeRequire} resolver Resolver rooted at the dependent package.
 * @returns {Promise<void>} Resolves when copied.
 */
async function copyPackage(name, destination, resolver) {
  const packageDir = findPackageRoot(resolver.resolve(name), name);
  const target = path.join(destination, "vendor/node_modules", name);
  await cp(packageDir, target, { recursive: true, dereference: true });
}

/**
 * Vendor Ajv and its runtime dependencies.
 *
 * @param {string} destination Skill root.
 * @returns {Promise<void>} Resolves when copied.
 */
async function vendorAjv(destination) {
  const ajvDir = path.dirname(require.resolve("ajv/package.json"));
  await cp(ajvDir, path.join(destination, "vendor/ajv"), {
    recursive: true,
    dereference: true,
  });
  const ajvPackage = JSON.parse(
    await readFile(path.join(ajvDir, "package.json"), "utf8"),
  );
  const resolver = createRequire(path.join(ajvDir, "package.json"));
  for (const dependency of Object.keys(ajvPackage.dependencies ?? {})) {
    await copyPackage(dependency, destination, resolver);
  }
}

/**
 * Rewrite the one bare Ajv import to the vendored location.
 *
 * @param {string} destination Skill root.
 * @returns {Promise<void>} Resolves when rewritten.
 */
async function rewriteSchemaImport(destination) {
  const file = path.join(destination, "lib/protocol/schema.js");
  const sourceText = await readFile(file, "utf8");
  const rewritten = sourceText.replace(
    'require("ajv/dist/2020")',
    'require("../../vendor/ajv/dist/2020")',
  );
  await writeFile(file, rewritten);
}

/**
 * Build the self-contained Skill tree.
 *
 * @returns {Promise<string>} Output directory.
 */
async function buildSkill() {
  await rm(output, { recursive: true, force: true });
  await mkdir(output, { recursive: true });
  for (const file of ["SKILL.md", "bin", "examples"]) {
    await cp(path.join(source, file), path.join(output, file), {
      recursive: true,
      dereference: true,
    });
  }
  for (const directory of [
    "canonical",
    "evidence",
    "package",
    "protocol",
    "redact",
    "render",
  ]) {
    await cp(path.join(core, directory), path.join(output, "lib", directory), {
      recursive: true,
      dereference: true,
    });
  }
  for (const file of ["index.js", "protocol-version.js"]) {
    await cp(path.join(core, file), path.join(output, "lib", file));
  }
  await cp(schemaSource, path.join(output, "schema"), {
    recursive: true,
    dereference: true,
  });
  await vendorAjv(output);
  await rewriteSchemaImport(output);
  await writeFile(
    path.join(output, "package.json"),
    JSON.stringify(
      {
        name: "handoff-package",
        version: "0.1.0",
        private: true,
        type: "module",
        bin: { "handoff-package": "./bin/handoff-package.mjs" },
      },
      null,
      2,
    ) + "\n",
  );
  return output;
}

const result = await buildSkill();
process.stdout.write(`${result}\n`);
