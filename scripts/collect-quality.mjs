import { mkdirSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import path from "node:path";
import process from "node:process";

const root = process.cwd();
const reports = path.join(root, "reports");
mkdirSync(reports, { recursive: true });

const node = process.execPath;
const eslint = path.join(root, "node_modules/eslint/bin/eslint.js");
const depcruise = path.join(
  root,
  "node_modules/dependency-cruiser/bin/dependency-cruiser.mjs",
);
const jscpd = path.join(root, "node_modules/jscpd/run-jscpd.js");
const knip = path.join(root, "node_modules/knip/bin/knip.js");

/**
 * Run a command and fail closed with captured output.
 *
 * @param {string[]} args Node arguments.
 * @param {string} name Human-readable check name.
 * @returns {void}
 */
function run(args, name) {
  const result = spawnSync(node, args, { cwd: root, encoding: "utf8" });
  if (result.status !== 0) {
    throw new Error(
      `${name} failed\n${result.stdout ?? ""}\n${result.stderr ?? ""}`,
    );
  }
}

run(
  [eslint, ".", "--format", "json", "--output-file", "reports/eslint.json"],
  "eslint report",
);
run(
  [
    depcruise,
    "packages",
    "--config",
    ".dependency-cruiser.cjs",
    "--output-type",
    "json",
    "--output-to",
    "reports/architecture.json",
  ],
  "architecture report",
);
run(
  [
    jscpd,
    "--config",
    ".jscpd.json",
    "--reporters",
    "json",
    "--output",
    "reports/jscpd",
  ],
  "duplication report",
);
const knipResult = spawnSync(node, [knip, "--reporter", "json"], {
  cwd: root,
  encoding: "utf8",
});
if (knipResult.status !== 0) {
  throw new Error(
    `knip report failed\n${knipResult.stdout ?? ""}\n${knipResult.stderr ?? ""}`,
  );
}
writeFileSync(
  path.join(reports, "knip.json"),
  knipResult.stdout ?? "{}",
  "utf8",
);
console.log("quality artifacts written to reports/");
