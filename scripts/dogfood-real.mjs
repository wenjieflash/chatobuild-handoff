#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import fs from "node:fs";

const profile = process.env.DSH_PROFILE ?? "g1-headless";
const dshHome = process.env.DSH_HOME ?? "/tmp/dsh-g1-probe2";
const workspace = process.env.DOGFOOD_WORKSPACE ?? "/tmp/dsh-dogfood";
const node = process.env.DSH_NODE_EXECUTABLE;
const install = process.env.DSH_INSTALL_DIR;
const key = process.env.DEEPSEEK_API_KEY;
if (!node || !install) {
  throw new Error("DSH runtime is unavailable");
}
if (!key) {
  throw new Error("DEEPSEEK_API_KEY is required");
}
if (profile === "desktop") {
  throw new Error("refusing production profile");
}
fs.mkdirSync(workspace, { recursive: true });

/**
 * Run one headless task and return its final event.
 *
 * @param {string} task Task.
 * @returns {{ sessionId: string, text: string }} Final event.
 */
function run(task) {
  const result = spawnSync(
    /** @type {string} */ (node),
    [
      /** @type {string} */ (install) + "/lib/bin.js",
      "--profile",
      profile,
      "headless",
      "--json",
      task,
    ],
    {
      cwd: workspace,
      env: { ...process.env, DSH_HOME: dshHome },
      encoding: "utf8",
      timeout: 180000,
    },
  );
  if (result.status !== 0) {
    throw new Error(result.stderr || "headless failed");
  }
  const events = result.stdout
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line));
  const final = events.findLast((event) => event.type === "final");
  if (!final) {
    throw new Error("headless final event is missing");
  }
  return { sessionId: final.sessionId, text: final.text };
}

const prepare = run(
  "Call handoff_prepare with maxMessages=5. Do not call handoff_continue.",
);
const hash = /sha256:[0-9a-f]{64}/.exec(prepare.text)?.[0];
const id = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/.exec(
  prepare.text,
)?.[0];
if (!hash || !id) {
  throw new Error("prepare did not return handoffId/packageHash");
}
const blocked = run(
  `Call handoff_continue with handoffId ${id}, packageHash ${hash}, prompt "continue", childSessionId "dogfood-child", requestId "dogfood-request". Report the exact error.`,
);
if (!blocked.text.includes("handoff review is missing")) {
  throw new Error("continue was not blocked without review");
}
process.stdout.write(
  `${JSON.stringify({ profile, workspace, handoffId: id, packageHash: hash, prepareSession: prepare.sessionId, gateSession: blocked.sessionId, continueError: "handoff review is missing" }, null, 2)}\n`,
);
