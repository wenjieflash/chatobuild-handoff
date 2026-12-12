#!/usr/bin/env node
import { createHash } from "node:crypto";
import { access, readFile } from "node:fs/promises";
import path from "node:path";

const profile = process.env.DSH_PROFILE ?? "g1-test";
const dshHome = process.env.DSH_HOME ?? "";
const root = process.cwd();
const tarball = path.resolve(
  process.argv[2] ?? path.join(root, "build/plugin/dsh-handoff-0.1.0.tar.gz"),
);
const failures = [];
const warnings = [];

/**
 * Record one check.
 *
 * @param {boolean} ok Whether the check passed.
 * @param {string} message Failure message.
 * @returns {void}
 */
function check(ok, message) {
  if (!ok) {
    failures.push(message);
  }
}

check(profile !== "desktop", "refusing desktop/production profile");
check(
  !dshHome.endsWith("/.dsh") || dshHome === "",
  "DSH_HOME points at the production home",
);
try {
  await access(tarball);
  const bytes = await readFile(tarball);
  const hash = createHash("sha256").update(bytes).digest("hex");
  const sums = await readFile(
    path.join(path.dirname(tarball), "SHA256SUMS"),
    "utf8",
  );
  check(sums.includes(hash), "tarball hash does not match SHA256SUMS");
  const profileDir = path.join(dshHome, "profiles", profile);
  await access(
    path.join(
      profileDir,
      "node_modules",
      "@chatobuild",
      "dsh-handoff",
      "index.js",
    ),
  );
} catch (error) {
  failures.push(
    `package/preflight access failed: ${error instanceof Error ? error.message : String(error)}`,
  );
}
if (!process.env.DEEPSEEK_API_KEY) {
  warnings.push(
    "DEEPSEEK_API_KEY is unset; real model/tool dogfood cannot run",
  );
}
process.stdout.write(
  `${JSON.stringify({ profile, dshHome, tarball, failures, warnings }, null, 2)}\n`,
);
process.exitCode = failures.length === 0 ? 0 : 1;
