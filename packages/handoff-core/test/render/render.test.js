import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { renderHandoff, templateLocale } from "../../src/render/index.js";

/**
 * Read a fixture.
 *
 * @param {string} name Fixture path.
 * @returns {Record<string, any>} Fixture.
 */
const vector = (name) =>
  JSON.parse(
    readFileSync(
      new URL(`../../../../test-vectors/${name}`, import.meta.url),
      "utf8",
    ),
  );

await test("renders the six sections in fixed order", () => {
  const output = renderHandoff({
    content: vector("content/valid-01.json"),
    evidence: vector("evidence/valid-01.json"),
    createdAt: "2026-12-09T00:00:00Z",
  });
  assert.equal((output.match(/^# /gm) ?? []).length, 1);
  assert.equal((output.match(/^## /gm) ?? []).length, 6);
  assert.match(output, /## 1\. 目标与当前状态/);
  assert.match(output, /## 6\. 约束与禁止事项/);
  assert.equal(output.endsWith("\n"), true);
  assert.equal(output.includes("\r"), false);
  assert.equal(
    renderHandoff({
      content: vector("content/valid-01.json"),
      evidence: vector("evidence/valid-01.json"),
      createdAt: "2026-12-09T00:00:00Z",
    }),
    output,
  );
});

await test("renders empty sections with the fixed placeholder", () => {
  const content = vector("content/valid-02.json");
  const output = renderHandoff({
    content,
    evidence: vector("evidence/valid-02.json"),
    createdAt: "2026-12-09T00:00:00Z",
  });
  assert.match(output, /_(?:（本节无记录）|No entries recorded\.)_/);
});

await test("does not let quote text become headings or raw HTML", () => {
  const evidence = vector("evidence/valid-01.json");
  evidence.evidence[0].quote = "# heading\n<script>alert(1)</script>";
  evidence.evidence[0].quoteSha256 = `sha256:${"0".repeat(64)}`;
  const output = renderHandoff({
    content: vector("content/valid-01.json"),
    evidence,
    createdAt: "2026-12-09T00:00:00Z",
  });
  assert.equal(output.includes("<script>"), false);
  assert.equal((output.match(/^## /gm) ?? []).length, 6);
});

await test("template locale fallback is deterministic", () => {
  assert.equal(templateLocale("en-US"), "en");
  assert.equal(templateLocale("zh-CN"), "zh-CN");
  assert.equal(templateLocale("zh-TW"), "en");
  assert.equal(templateLocale("zh-Hant"), "en");
  assert.equal(templateLocale("fr-FR"), "en");
});

await test("matches byte-level golden output", () => {
  for (const name of ["valid-01", "valid-02"]) {
    const output = renderHandoff({
      content: vector(`content/${name}.json`),
      evidence: vector(`evidence/${name}.json`),
      createdAt: "2026-12-09T00:00:00Z",
    });
    const golden = readFileSync(
      new URL(`./golden/${name}.md`, import.meta.url),
      "utf8",
    );
    assert.equal(output, golden, name);
  }
});

await test("quote fences grow beyond embedded backticks", () => {
  const evidence = vector("evidence/valid-01.json");
  evidence.evidence[0].quote = "before ````` after";
  const output = renderHandoff({
    content: vector("content/valid-01.json"),
    evidence,
    createdAt: "2026-12-09T00:00:00Z",
  });
  assert.match(output, /``````text\nbefore ````` after\n``````/);
});

await test("missing required section fails closed", () => {
  const content = vector("content/valid-01.json");
  delete content.sections["constraints"];
  assert.throws(
    () =>
      renderHandoff({
        content,
        evidence: vector("evidence/valid-01.json"),
        createdAt: "2026-12-09T00:00:00Z",
      }),
    /missing section: constraints/,
  );
});

await test("omits rationale or question when absent", () => {
  const content = vector("content/valid-01.json");
  const claims =
    /** @type {Array<{ status: string, rationale?: string, question?: string }>} */ (
      content.claims
    );
  const inferred = claims.find((claim) => claim.status === "inferred");
  const unverified = claims.find((claim) => claim.status === "unverified");
  assert.ok(inferred);
  assert.ok(unverified);
  delete inferred.rationale;
  delete unverified.question;
  const output = renderHandoff({
    content,
    evidence: vector("evidence/valid-01.json"),
    createdAt: "2026-12-09T00:00:00Z",
  });
  assert.equal(output.includes("（理由："), false);
  assert.equal(output.includes("（待确认："), false);
  assert.equal((output.match(/^## /gm) ?? []).length, 6);
});
