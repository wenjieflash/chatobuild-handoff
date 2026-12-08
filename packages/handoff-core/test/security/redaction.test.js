import assert from "node:assert/strict";
import test from "node:test";
import { redact, scannerVersion } from "../../src/redact/index.js";

await test("redacts required secret classes and is idempotent", () => {
  const input = [
    "Authorization: Bearer sk-live-1234567890abcdef",
    "API_TOKEN=supersecret",
    "-----BEGIN PRIVATE KEY-----\\nMIIBVwIBADANBgkq\\n-----END PRIVATE KEY-----",
    "/Users/alice/private/project",
    "gaia_ABCDEFGHIJKLMNOPQRSTUVWX1234567890",
  ].join("\\n");
  const first = redact(input);
  assert.equal(first.total > 0, true);
  assert.equal(
    /** @type {string} */ (first.value).includes("Bearer sk-live"),
    false,
  );
  assert.equal(
    /** @type {string} */ (first.value).includes("supersecret"),
    false,
  );
  assert.equal(
    /** @type {string} */ (first.value).includes("PRIVATE KEY"),
    false,
  );
  assert.equal(
    /** @type {string} */ (first.value).includes("/Users/alice"),
    false,
  );
  assert.equal(redact(first.value).total, 0);
  assert.equal(redact(first.value).value, first.value);
});

await test("redacts nested objects and preserves structure", () => {
  const result = redact({
    message: "Authorization: Bearer abcdefghijklmnop",
    ok: true,
  });
  assert.equal(/** @type {{ ok: boolean }} */ (result.value).ok, true);
  assert.equal(
    /** @type {{ message: string }} */ (result.value).message,
    "Authorization: Bearer abcdefghijklmnop".replace(
      /authorization: bearer .*/i,
      "[REDACTED:cookie-auth]",
    ),
  );
});

await test("exposes scanner version and rejects oversized input", () => {
  assert.equal(scannerVersion, "chatobuild.redact/1");
  assert.throws(() => redact("x".repeat(1_000_001)), {
    code: "CANONICALIZATION_FAILED",
  });
});

await test("emits exact markers and findings per class", () => {
  /** @type {Array<[string, string, string]>} */
  const cases = [
    ["Authorization: Bearer abc", "[REDACTED:cookie-auth]", "cookie-auth"],
    ["API_TOKEN=secret123", "[REDACTED:env-assignment]", "env-assignment"],
    [
      "-----BEGIN PRIVATE KEY-----\nMIIBVw\n-----END PRIVATE KEY-----",
      "[REDACTED:private-key]",
      "private-key",
    ],
    ["/Users/alice/private", "[REDACTED:absolute-path]", "absolute-path"],
    [
      "gaia_ABCDEFGHIJKLMNOPQRSTUVWX1234567890",
      "[REDACTED:high-entropy]",
      "high-entropy",
    ],
    ["sk-live-1234567890abcdef", "[REDACTED:credential]", "credential"],
  ];
  for (const [input, output, name] of cases) {
    assert.deepEqual(redact(input), {
      value: output,
      findings: { [name]: 1 },
      total: 1,
    });
  }
  assert.deepEqual(redact({ message: "API_TOKEN=secret123", ok: true }), {
    value: { message: "[REDACTED:env-assignment]", ok: true },
    findings: { "env-assignment": 1 },
    total: 1,
  });
});

await test("covers provider tokens and env/path variants", () => {
  const cases = [
    ["xoxb-1234567890abcdef", "credential"],
    ["github_pat_1234567890abcdef", "credential"],
    ["ghp_1234567890abcdef", "credential"],
    ["PASSWORD=letmein", "env-assignment"],
    ["SECRET_KEY=abc123", "env-assignment"],
    ["C:\\Users\\alice\\secret", "absolute-path"],
  ];
  for (const [input, name] of cases) {
    const result = redact(input);
    assert.equal(result.value, `[REDACTED:${name}]`, input);
    assert.equal(result.total, 1, input);
  }
});
