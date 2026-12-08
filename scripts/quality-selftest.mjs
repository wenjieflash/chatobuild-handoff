import { spawnSync } from "node:child_process";
import path from "node:path";
import process from "node:process";

const root = process.cwd();
const node = process.execPath;

const tools = {
  eslint: path.join(root, "node_modules/eslint/bin/eslint.js"),
  jscpd: path.join(root, "node_modules/jscpd/run-jscpd.js"),
  depcruise: path.join(
    root,
    "node_modules/dependency-cruiser/bin/dependency-cruiser.mjs",
  ),
};

/**
 * Run a command and assert a non-zero exit plus a diagnostic fragment.
 *
 * @param {string} name Case name.
 * @param {string[]} args Node arguments.
 * @param {string} fragment Expected diagnostic fragment.
 * @returns {void}
 */
function expectFailure(name, args, fragment) {
  const result = spawnSync(node, args, { cwd: root, encoding: "utf8" });
  const output = `${result.stdout ?? ""}\n${result.stderr ?? ""}`;
  if (result.status === 0) {
    throw new Error(`${name}: expected failure, got exit 0`);
  }
  if (!output.toLowerCase().includes(fragment.toLowerCase())) {
    throw new Error(`${name}: missing diagnostic "${fragment}"\n${output}`);
  }
  console.log(`OK ${name}`);
}

expectFailure(
  "complexity gate",
  [
    tools.eslint,
    "--no-ignore",
    "--format",
    "json",
    "packages/handoff-core/src/quality-fixtures/complex.js",
  ],
  "complexity",
);
expectFailure(
  "empty catch gate",
  [
    tools.eslint,
    "--no-ignore",
    "--format",
    "json",
    "packages/handoff-core/src/quality-fixtures/empty-catch.js",
  ],
  "no-empty",
);
expectFailure(
  "unhandled promise gate",
  [
    tools.eslint,
    "--no-ignore",
    "--format",
    "json",
    "packages/handoff-core/src/quality-fixtures/floating-promise.js",
  ],
  "promise/catch-or-return",
);
expectFailure(
  "duplication gate",
  [
    tools.jscpd,
    "quality/selftest/dup",
    "--config",
    "quality/selftest/jscpd.json",
  ],
  "duplicates",
);
expectFailure(
  "circular dependency gate",
  [
    tools.depcruise,
    "quality/selftest/cycle",
    "--config",
    ".dependency-cruiser.cjs",
    "--output-type",
    "err",
  ],
  "cycle",
);
const waiver = spawnSync(node, [path.join(root, "scripts/check-waivers.mjs")], {
  cwd: root,
  encoding: "utf8",
  env: { ...process.env, QUALITY_WAIVER_FILE: "quality/selftest/waivers.yaml" },
});
if (waiver.status === 0 || !`${waiver.stderr}`.includes("expired")) {
  throw new Error(
    `expired waiver gate failed\n${waiver.stdout}\n${waiver.stderr}`,
  );
}
console.log("OK expired waiver gate");
console.log("quality selftest passed: every deliberate violation was rejected");
