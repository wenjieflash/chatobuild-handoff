import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { apply } from "../../packages/dsh-handoff/index.js";

await test("handoff_review writes only after native approval", async () => {
  const cwd = await mkdtemp(path.join(tmpdir(), "review-tool-"));
  /** @type {Record<string, any> | undefined} */
  let tool;
  apply(
    /** @type {any} */ ({
      tools: {
        /**
         * @param {Record<string, any>} value Definition.
         * @returns {() => void} Disposer.
         */
        register(value) {
          if (value.name === "handoff_review") {
            tool = value;
          }
          return () => {};
        },
      },
      approval: { request: async () => "allowed-once" },
    }),
  );
  assert.ok(tool);
  const review = /** @type {any} */ (tool);
  const agent = { id: "a", session: { header: { cwd } } };
  const result = await review.execute(
    { handoffId: "h", packageHash: "sha256:x", decision: "approved" },
    { agent },
  );
  assert.equal(result.written, true);
  const record = JSON.parse(
    await readFile(path.join(cwd, ".handoff", "h.review.json"), "utf8"),
  );
  assert.equal(record.decision, "approved");
  await rm(cwd, { recursive: true, force: true });
});

await test("handoff_review requires a live agent", async () => {
  /** @type {Record<string, any> | undefined} */
  let tool;
  apply(
    /** @type {any} */ ({
      tools: {
        /**
         * @param {Record<string, any>} value Definition.
         * @returns {() => void} Disposer.
         */
        register(value) {
          if (value.name === "handoff_review") {
            tool = value;
          }
          return () => {};
        },
      },
      approval: { request: async () => "allowed-once" },
    }),
  );
  assert.ok(tool);
  await assert.rejects(
    () => /** @type {any} */ (tool).execute({}, {}),
    /live Agent/,
  );
});
