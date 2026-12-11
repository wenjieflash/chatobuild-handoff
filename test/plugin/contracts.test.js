import assert from "node:assert/strict";
import test from "node:test";
import {
  ADAPTER_ERROR_CODES,
  AdapterContractError,
  assertAdapterResult,
  runAdapter,
} from "../../packages/dsh-handoff/contracts.js";

const result = (overrides = {}) => ({
  records: {
    statements: [],
    decisions: [],
    constraints: [],
    openQuestions: [],
    nextActions: [],
  },
  provenance: [],
  warnings: [],
  errors: [],
  ...overrides,
});

await test("valid adapter result is accepted", () => {
  assert.doesNotThrow(() => assertAdapterResult(result()));
});

await test("invalid adapter result fails closed", () => {
  assert.throws(
    () => assertAdapterResult({ records: {} }),
    AdapterContractError,
  );
});

await test("adapter throw becomes a structured error", async () => {
  const value = await runAdapter(
    {
      id: "x",
      priority: 1,
      collect: async () => {
        throw new Error("boom");
      },
    },
    {},
  );
  assert.equal(value.errors[0]?.code, ADAPTER_ERROR_CODES.ADAPTER_THREW);
  assert.deepEqual(value.records.statements, []);
});

await test("adapter timeout becomes a structured error", async () => {
  const value = await runAdapter(
    {
      id: "slow",
      priority: 1,
      collect: ({ signal }) =>
        new Promise((resolve, reject) => {
          const abortSignal = /** @type {AbortSignal} */ (signal);
          abortSignal.addEventListener(
            "abort",
            () => reject(new Error("aborted")),
            {
              once: true,
            },
          );
        }),
    },
    {},
    10,
  );
  assert.equal(value.errors[0]?.code, ADAPTER_ERROR_CODES.ADAPTER_TIMEOUT);
});

await test("source redaction removes secret, header and path material", async () => {
  const { redactSourceText } =
    await import("../../packages/dsh-handoff/contracts.js");
  const result = redactSourceText(
    "Authorization: Bearer abc123\nTOKEN=secret\n/Users/alice/private/file",
  );
  assert.ok(result.total >= 3);
  assert.ok(result.text.includes("[REDACTED:"));
  assert.ok(!result.text.includes("alice"));
});

await test("adapter non-Error throw is normalized", async () => {
  const value = await runAdapter(
    {
      id: "x",
      priority: 1,
      collect: async () => {
        const failure = { code: "plain" };
        throw failure;
      },
    },
    {},
  );
  assert.equal(value.errors[0]?.message, "[object Object]");
});
