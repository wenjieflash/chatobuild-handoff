import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";

const run = promisify(execFile);
const root = new URL("../../", import.meta.url);
const repo = fileURLToPath(root);

/**
 * Build the Skill into a temporary directory.
 *
 * @returns {Promise<{ skill: string, scratch: string }>} Paths.
 */
async function build() {
  const scratch = path.join(
    tmpdir(),
    `handoff-skill-${process.pid}-${Date.now()}`,
  );
  const skill = path.join(scratch, "handoff-package");
  await run(
    process.execPath,
    [path.join(repo, "scripts/build-skill.mjs"), skill],
    { cwd: repo },
  );
  return { skill, scratch };
}

await test("self-contained Skill authors and validates offline", async () => {
  const { skill, scratch } = await build();
  const out = path.join(scratch, "package");
  const cli = path.join(skill, "bin/handoff-package.mjs");
  const author = await run(process.execPath, [
    cli,
    "author",
    "--content",
    path.join(skill, "examples/content.json"),
    "--evidence",
    path.join(skill, "examples/evidence.json"),
    "--manifest",
    path.join(skill, "examples/manifest.json"),
    "--out",
    out,
  ]);
  assert.match(author.stdout, /"writeOrder"/);
  const validate = await run(process.execPath, [cli, "validate", out]);
  assert.match(validate.stdout, /"packageHash"/);
  await assert.rejects(
    run(process.execPath, [
      cli,
      "author",
      "--content",
      path.join(skill, "examples/content.json"),
      "--evidence",
      path.join(skill, "examples/evidence.json"),
      "--manifest",
      path.join(skill, "examples/manifest.json"),
      "--out",
      out,
    ]),
    (error) => {
      const caught = /** @type {{ stderr?: string }} */ (error);
      return (caught.stderr ?? "").includes("already exists");
    },
  );
  await rm(scratch, { recursive: true, force: true });
});

await test("generated tree has no monorepo runtime import", async () => {
  const { skill, scratch } = await build();
  const files = [
    "bin/handoff-package.mjs",
    "lib/index.js",
    "lib/protocol/schema.js",
    "lib/package/writer.js",
  ];
  for (const file of files) {
    const text = await readFile(path.join(skill, file), "utf8");
    assert.equal(text.includes("packages/handoff-core"), false, file);
    assert.equal(text.includes("../../../../"), false, file);
  }
  assert.match(
    await readFile(path.join(skill, "SKILL.md"), "utf8"),
    /self-contained|自身的|includes its own/i,
  );
  await rm(scratch, { recursive: true, force: true });
});
