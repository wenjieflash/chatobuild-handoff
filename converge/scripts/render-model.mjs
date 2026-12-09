#!/usr/bin/env node
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import YAML from "yaml";

const root = path.resolve(
  path.dirname(new URL(import.meta.url).pathname),
  "..",
);
const model = path.join(root, "model");
const out = path.join(root, "docs/generated");
const check = process.argv.includes("--check");

/**
 * Load a model file.
 * @param {string} name File name.
 * @returns {Promise<Record<string, unknown>>} Model.
 */
async function load(name) {
  return YAML.parse(await readFile(path.join(model, name), "utf8"));
}

/**
 * Render human design index from models.
 * @returns {Promise<string>} Markdown.
 */
async function renderIndex() {
  const product =
    /** @type {{ product: Record<string, unknown>, objectives: Array<Record<string, unknown>> }} */ (
      await load("product.yaml")
    );
  const quality =
    /** @type {{ profiles: Record<string, Record<string, unknown>> }} */ (
      await load("quality.yaml")
    );
  const workflows =
    /** @type {{ workflows: Array<Record<string, unknown>> }} */ (
      await load("workflows.yaml")
    );
  const capabilities =
    /** @type {{ capabilities: Array<Record<string, unknown>> }} */ (
      await load("capabilities.yaml")
    );
  const trace =
    /** @type {{ requirements: Array<Record<string, unknown>> }} */ (
      await load("traceability.yaml")
    );
  const gateModel = /** @type {{ gates: Array<Record<string, unknown>> }} */ (
    await load("gates.yaml")
  );
  return `# Converge Generated Design Index

> 自动生成，请勿手改。事实源位于 \`model/*.yaml\`。

## 产品

- 名称：**${product.product.name}**
- 状态：**${product.product.status}**
- 首个宿主：**${product.product.firstHost}**
- 目标：${product.objectives.map((x) => `\`${x.id}\` ${x.text}`).join("；")}

## 质量 Profiles

${Object.entries(quality.profiles)
  .map(([id, p]) => `- **${id}**：${p.purpose}`)
  .join("\n")}

## 工作流

${workflows.workflows.map((w) => `- **${w.id} v${w.version}**：${w.purpose}；质量 ${w.qualityProfile}`).join("\n")}

## Capability

${capabilities.capabilities.map((c) => `- \`${c.id}\`：${c.risk}；验证：${c.verification}`).join("\n")}

## Gates

${gateModel.gates.map((g) => `- **${g.id}**（${g.kind}）：${String(g.requires)}`).join("\n")}

## Traceability

${trace.requirements
  .map(
    /**
     * @param {Record<string, unknown>} r Requirement.
     * @returns {string} Markdown row.
     */
    (r) => `- \`${r.id}\` → ${r.workflow} → ${r.quality} → ${r.evidence}`,
  )
  .join("\n")}
`;
}

await mkdir(out, { recursive: true });
const output = path.join(out, "DESIGN_INDEX.md");
const content = await renderIndex();
if (check) {
  const current = await readFile(output, "utf8");
  if (current !== content) {
    process.stderr.write(`stale generated view: ${output}\n`);
    process.exitCode = 1;
  } else {
    process.stdout.write("converge generated views OK\n");
  }
} else {
  await writeFile(output, content);
  process.stdout.write("converge model rendered\n");
}
