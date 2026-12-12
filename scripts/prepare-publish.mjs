#!/usr/bin/env node
import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";

const root = process.cwd();
const source = path.join(root, "packages/dsh-handoff");
const output = path.resolve(
  process.argv[2] ?? path.join(root, "build/publish/dsh-handoff"),
);
await rm(output, { recursive: true, force: true });
await mkdir(output, { recursive: true });
await cp(source, output, {
  recursive: true,
  filter: (file) => !file.includes(`${path.sep}node_modules${path.sep}`),
});
const manifest = JSON.parse(
  await readFile(path.join(output, "package.json"), "utf8"),
);
manifest.private = false;
manifest.publishConfig = { access: "public" };
await writeFile(
  path.join(output, "package.json"),
  `${JSON.stringify(manifest, null, 2)}\n`,
);
await writeFile(
  path.join(output, "PUBLISH.md"),
  `# Publish candidate\n\nPackage: ${manifest.name}@${manifest.version}\n\nThis directory is a publish candidate. Publishing is not authorized until the user explicitly approves the target.\n\n\`\`\`sh\nnpm publish --access public\n\`\`\`\n`,
);
process.stdout.write(`${output}\n`);
