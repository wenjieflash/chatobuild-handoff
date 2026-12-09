import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import test from "node:test";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";

const run = promisify(execFile);
const root = fileURLToPath(new URL("../../", import.meta.url));

await test("probe plan passes read-only validation", async () => {
  const result = await run(process.execPath, [
    `${root}scripts/probe-readonly.mjs`,
    "--check-plan",
    `${root}docs/probes/G1-T0-plan.md`,
  ]);
  assert.deepEqual(JSON.parse(result.stdout), { planValid: true, missing: [] });
});
