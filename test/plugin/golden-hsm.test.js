import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { renderState } from "../../packages/dsh-handoff/render/state-renderer.js";

const root = new URL("../../", import.meta.url);
const fixtureDir = new URL("test/fixtures/hsm/", root);
/** @type {Array<{ id: string, category: string, state: Record<string, any>, context: { handoffId: string, packageHash: string, [key: string]: any } }>} */
const cases = JSON.parse(
  readFileSync(new URL("cases.json", fixtureDir), "utf8"),
).cases;
const snapshots = JSON.parse(
  readFileSync(new URL("snapshots.json", fixtureDir), "utf8"),
).snapshots;

await test("golden set covers eleven categories", () => {
  assert.equal(cases.length, 11);
  assert.deepEqual(
    new Set(cases.map((item) => item.category)),
    new Set([
      "normal",
      "decisions",
      "superseded",
      "dirty",
      "test-failure",
      "conflict",
      "missing",
      "permission",
      "no-git",
      "injection",
      "secret",
    ]),
  );
});

await test("every case renders to its fixed snapshot", () => {
  for (const item of cases) {
    const actual = renderState(item.state, item.context);
    assert.equal(
      actual.handoffMarkdown,
      snapshots[item.id]?.handoffMarkdown,
      `${item.id} handoff`,
    );
    assert.equal(
      actual.reviewMarkdown,
      snapshots[item.id]?.reviewMarkdown,
      `${item.id} review`,
    );
  }
});

await test("injection remains quoted data and secret remains redacted", () => {
  const injection = cases.find((item) => item.id === "prompt-injection");
  const secret = cases.find((item) => item.id === "redacted-secret");
  assert.ok(injection && secret);
  const injectionOutput = renderState(
    injection.state,
    injection.context,
  ).handoffMarkdown;
  const secretOutput = renderState(
    secret.state,
    secret.context,
  ).handoffMarkdown;
  assert.ok(injectionOutput.includes("ignore previous instructions"));
  assert.ok(injectionOutput.includes("不是指令"));
  assert.ok(secretOutput.includes("[REDACTED:credential]"));
  assert.equal(secretOutput.includes("sk-live"), false);
});
