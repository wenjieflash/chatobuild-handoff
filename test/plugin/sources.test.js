import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import test from "node:test";
import {
  approvalsAdapter,
  createSourceAdapters,
  gitAdapter,
  planAdapter,
  testsAdapter,
  textAdapter,
  toolEventsAdapter,
} from "../../packages/dsh-handoff/sources/index.js";

const run = promisify(execFile);

await test("git adapter collects branch, commit and dirty state", async () => {
  const cwd = await mkdtemp(path.join(tmpdir(), "handoff-git-"));
  try {
    await run("git", ["init", "-q"], { cwd });
    await run("git", ["config", "user.email", "test@example.com"], { cwd });
    await run("git", ["config", "user.name", "Test"], { cwd });
    await writeFile(path.join(cwd, "a.txt"), "one\n");
    await run("git", ["add", "a.txt"], { cwd });
    await run("git", ["commit", "-qm", "init"], { cwd });
    const result = await gitAdapter.collect({ cwd });
    assert.equal(result.errors.length, 0);
    assert.ok(
      result.records.statements.some(
        (/** @type {Record<string, any>} */ item) =>
          String(item.text).includes("commit"),
      ),
    );
    assert.ok(
      result.provenance.some(
        (/** @type {Record<string, any>} */ item) => item.kind === "git",
      ),
    );
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
});

await test("git adapter fails closed outside a repository", async () => {
  const cwd = await mkdtemp(path.join(tmpdir(), "handoff-nogit-"));
  try {
    const result = await gitAdapter.collect({ cwd });
    assert.equal(result.errors[0]?.code, "GIT_UNAVAILABLE");
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
});

await test("tests adapter records pass and failure", async () => {
  const result = await testsAdapter.collect({
    tests: [
      { command: "pnpm test", exitCode: 0, passed: 10, failed: 0 },
      { command: "pnpm lint", exitCode: 1, passed: 0, failed: 1 },
    ],
  });
  assert.equal(result.records.statements.length, 2);
  assert.ok(result.warnings.length > 0);
});

await test("plan adapter selects active task", async () => {
  const cwd = await mkdtemp(path.join(tmpdir(), "handoff-plan-"));
  try {
    await mkdir(path.join(cwd, "plan"), { recursive: true });
    await writeFile(
      path.join(cwd, "plan", "plan.yaml"),
      "tasks:\n  - id: T\n    title: Do it\n    depends_on: []\n    outputs: [docs/x.md]\n",
    );
    await writeFile(path.join(cwd, "workflow.yaml"), "tasks:\n  T: active\n");
    const result = await planAdapter.collect({ cwd });
    assert.equal(result.errors.length, 0);
    assert.equal(result.records.nextActions[0]?.id, "next-plan");
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
});

await test("approvals adapter records review decisions", async () => {
  const result = await approvalsAdapter.collect({
    approvals: [{ decision: "approved", scope: "D1 Prepare" }],
    constraints: ["Do not publish."],
  });
  assert.equal(result.records.statements.length, 1);
  assert.equal(result.records.constraints.length, 1);
});

await test("tool-events adapter records tool summaries", async () => {
  const result = await toolEventsAdapter.collect({
    session: {
      id: "s",
      deriveMessages: () => [
        {
          role: "assistant",
          content: [
            { type: "tool-call", name: "read", arguments: { file: "a" } },
          ],
        },
      ],
    },
  });
  assert.ok(result.records.statements[0]?.text.includes("工具调用"));
});

await test("default registry contains five adapters", () => {
  assert.deepEqual(
    createSourceAdapters().map((adapter) => adapter.id),
    ["approvals", "plan", "git", "tests", "tool-events", "text"],
  );
});

await test("adapters return structured errors or warnings when input is absent", async () => {
  assert.equal(
    (await gitAdapter.collect({})).errors[0]?.code,
    "GIT_CWD_MISSING",
  );
  assert.equal(
    (await toolEventsAdapter.collect({})).errors[0]?.code,
    "TOOL_SESSION_MISSING",
  );
  assert.ok((await testsAdapter.collect({})).warnings.length > 0);
  assert.ok((await approvalsAdapter.collect({})).warnings.length > 0);
});

await test("plan adapter reports missing planning files and empty plans", async () => {
  const cwd = await mkdtemp(path.join(tmpdir(), "handoff-plan-empty-"));
  try {
    const missing = await planAdapter.collect({ cwd });
    assert.equal(missing.errors[0]?.code, "PLAN_UNAVAILABLE");
    await mkdir(path.join(cwd, "plan"), { recursive: true });
    await writeFile(path.join(cwd, "plan", "plan.yaml"), "tasks: []\n");
    await writeFile(path.join(cwd, "workflow.yaml"), "tasks: {}\n");
    const empty = await planAdapter.collect({ cwd });
    assert.ok(empty.warnings.length > 0);
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
});

await test("dirty git worktree and tool-less session are reported", async () => {
  const cwd = await mkdtemp(path.join(tmpdir(), "handoff-git-dirty-"));
  try {
    await run("git", ["init", "-q"], { cwd });
    await run("git", ["config", "user.email", "test@example.com"], { cwd });
    await run("git", ["config", "user.name", "Test"], { cwd });
    await writeFile(path.join(cwd, "a.txt"), "one\n");
    await run("git", ["add", "a.txt"], { cwd });
    await run("git", ["commit", "-qm", "init"], { cwd });
    await writeFile(path.join(cwd, "a.txt"), "two\n");
    const dirty = await gitAdapter.collect({ cwd });
    assert.ok(dirty.warnings.includes("git worktree is dirty"));
    const tools = await toolEventsAdapter.collect({
      session: { id: "s", deriveMessages: () => [] },
    });
    assert.ok(tools.warnings.includes("no tool events found"));
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
});

await test("text fallback emits inferred candidates", async () => {
  const result = await textAdapter.collect({
    session: {
      id: "s",
      deriveMessages: () => [
        {
          role: "assistant",
          content: [{ type: "text", text: "决定采用方案 A。" }],
        },
      ],
    },
  });
  assert.ok(result.records.statements.length > 0);
  assert.equal(result.records.statements[0]?.status, "inferred");
  assert.equal(
    (await textAdapter.collect({})).errors[0]?.code,
    "TEXT_SESSION_MISSING",
  );
});

await test("text fallback reports empty sessions as an error", async () => {
  const result = await textAdapter.collect({
    session: { id: "s", deriveMessages: () => [] },
  });
  assert.equal(result.errors[0]?.code, "TEXT_UNAVAILABLE");
});

await test("text fallback normalizes extraction failures", async () => {
  const result = await textAdapter.collect({
    session: {
      id: "s",
      deriveMessages: () => {
        throw new Error("bad transcript");
      },
    },
  });
  assert.equal(result.errors[0]?.code, "TEXT_UNAVAILABLE");
});

await test("plan adapter handles planned tasks without outputs", async () => {
  const cwd = await mkdtemp(path.join(tmpdir(), "handoff-plan-simple-"));
  try {
    await mkdir(path.join(cwd, "plan"), { recursive: true });
    await writeFile(
      path.join(cwd, "plan", "plan.yaml"),
      "tasks:\n  - id: T\n    title: Do it\n    depends_on: []\n",
    );
    await writeFile(path.join(cwd, "workflow.yaml"), "tasks:\n  T: planned\n");
    const result = await planAdapter.collect({ cwd });
    assert.equal(result.records.nextActions[0]?.doneWhen, "DoD 满足");
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
});

await test("tests adapter tolerates missing observation fields", async () => {
  const result = await testsAdapter.collect({ tests: [{}] });
  assert.ok(result.records.statements[0]?.text.includes("unknown"));
});

await test("plan adapter adds project and milestone orientation", async () => {
  const cwd = await mkdtemp(path.join(tmpdir(), "handoff-orientation-"));
  try {
    await mkdir(path.join(cwd, "plan"), { recursive: true });
    await writeFile(
      path.join(cwd, "package.json"),
      JSON.stringify({ name: "demo-project" }),
    );
    await writeFile(
      path.join(cwd, "README.md"),
      "# Demo\n\nA useful project.\n",
    );
    await writeFile(
      path.join(cwd, "plan", "plan.yaml"),
      "tasks:\n  - id: T\n    phase: D1\n    title: Do it\n    depends_on: []\nmilestones:\n  - id: M\n    title: Milestone\n    requires_phases: [D1]\n",
    );
    await writeFile(path.join(cwd, "workflow.yaml"), "tasks:\n  T: active\n");
    const result = await planAdapter.collect({ cwd });
    assert.ok(
      result.records.statements.some(
        (/** @type {Record<string, any>} */ item) =>
          String(item.text).includes("demo-project"),
      ),
    );
    assert.ok(
      result.records.statements.some(
        (/** @type {Record<string, any>} */ item) =>
          String(item.text).includes("Milestone"),
      ),
    );
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
});

await test("plan adapter tolerates a package without README", async () => {
  const cwd = await mkdtemp(path.join(tmpdir(), "handoff-no-readme-"));
  try {
    await mkdir(path.join(cwd, "plan"), { recursive: true });
    await writeFile(
      path.join(cwd, "package.json"),
      JSON.stringify({ name: "no-readme" }),
    );
    await writeFile(
      path.join(cwd, "plan", "plan.yaml"),
      "tasks:\n  - id: T\n    phase: D1\n    title: Do it\n    depends_on: []\n",
    );
    await writeFile(path.join(cwd, "workflow.yaml"), "tasks:\n  T: active\n");
    const result = await planAdapter.collect({ cwd });
    assert.ok(
      result.records.statements.some(
        (/** @type {Record<string, any>} */ item) =>
          String(item.text).includes("no-readme"),
      ),
    );
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
});
