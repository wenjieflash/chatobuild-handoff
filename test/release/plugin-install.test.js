import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtemp, mkdir, rm, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { pathToFileURL } from "node:url";

await test("packed plugin imports outside the monorepo", async () => {
  const staging = await mkdtemp(path.join(tmpdir(), "plugin-install-"));
  const output = await mkdtemp(path.join(tmpdir(), "plugin-install-out-"));
  try {
    const pack = spawnSync(
      process.execPath,
      ["scripts/pack-plugin.mjs", output],
      {
        encoding: "utf8",
      },
    );
    assert.equal(pack.status, 0, pack.stderr);
    const tarball = path.join(output, "dsh-handoff-0.1.12.tar.gz");
    const extract = spawnSync("tar", ["-xzf", tarball, "-C", staging], {
      encoding: "utf8",
    });
    assert.equal(extract.status, 0, extract.stderr);
    const modules = path.join(staging, "package", "node_modules");
    await mkdir(modules, { recursive: true });
    for (const name of ["ajv", "yaml"]) {
      await symlink(
        path.join(process.cwd(), "node_modules", name),
        path.join(modules, name),
        "dir",
      );
    }
    const plugin = await import(
      pathToFileURL(path.join(staging, "package", "index.js")).href
    );
    assert.equal(plugin.name, "dsh-handoff");
    assert.equal(typeof plugin.apply, "function");
    assert.ok(plugin.inject.includes("tools"));
  } finally {
    await rm(staging, { recursive: true, force: true });
    await rm(output, { recursive: true, force: true });
  }
});
