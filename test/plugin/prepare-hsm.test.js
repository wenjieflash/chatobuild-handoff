import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { prepareHsm } from "../../packages/dsh-handoff/prepare-hsm.js";

const adapter = {
  id: "fixture",
  priority: 1,
  collect: async () => ({
    records: {
      statements: [
        {
          id: "s",
          text: "状态",
          status: "observed",
          section: "code-state",
          provenanceIds: ["p"],
        },
      ],
      decisions: [],
      constraints: [
        { id: "c", text: "限制", status: "observed", provenanceIds: ["p"] },
      ],
      openQuestions: [],
      nextActions: [
        { id: "n", action: "下一步", status: "pending", provenanceIds: ["p"] },
      ],
    },
    provenance: [
      {
        id: "p",
        kind: "test",
        ref: "r",
        hash: "sha256:0000000000000000000000000000000000000000000000000000000000000000",
        trust: "tool",
        observedAt: new Date().toISOString(),
      },
    ],
    warnings: [],
    errors: [],
  }),
};

await test("prepareHsm writes state, handoff and review artifacts", async () => {
  const cwd = await mkdtemp(path.join(tmpdir(), "hsm-prepare-"));
  try {
    const result = await prepareHsm(
      {
        cwd,
        goal: "目标",
        acceptance: ["验收"],
        constraints: ["限制"],
        providers: [],
      },
      { adapters: [adapter] },
    );
    assert.match(result.packageHash, /^sha256:/);
    assert.match(result.handoffMarkdown, /目标/);
    assert.match(result.reviewMarkdown, /人工审核卡/);
    assert.equal(result.state.blocking, false);
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
});
