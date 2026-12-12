import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";

await test("publish candidate is public and keeps runtime files", async () => {
  const output = await mkdtemp(path.join(tmpdir(), "publish-candidate-"));
  try {
    const result = spawnSync(
      process.execPath,
      ["scripts/prepare-publish.mjs", output],
      { encoding: "utf8" },
    );
    assert.equal(result.status, 0, result.stderr);
    const manifest = JSON.parse(
      await readFile(path.join(output, "package.json"), "utf8"),
    );
    assert.equal(manifest.private, false);
    assert.equal(manifest.publishConfig.access, "public");
    assert.equal(manifest.name, "@chatobuild/dsh-handoff");
    const index = await readFile(path.join(output, "index.js"), "utf8");
    assert.match(index, /handoff_review/);
  } finally {
    await rm(output, { recursive: true, force: true });
  }
});
