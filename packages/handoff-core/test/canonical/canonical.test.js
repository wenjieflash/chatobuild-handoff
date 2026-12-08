import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  canonicalize,
  hashBytes,
  hashText,
  packageHash,
} from "../../src/canonical/index.js";

const root = new URL("../../../../", import.meta.url);
const vectorDir = new URL("test-vectors/canonical/", root);
const vectors = [
  "manifest-01-minimal-l0.json",
  "manifest-02-full-automated.json",
  "manifest-03-unicode-extensions.json",
];

/**
 * Read one canonical vector.
 *
 * @param {string} name File name.
 * @returns {Record<string, any>} Parsed vector.
 */
function readVector(name) {
  return JSON.parse(readFileSync(new URL(name, vectorDir), "utf8"));
}

await test("canonical vectors reproduce exact bytes and hashes", () => {
  for (const name of vectors) {
    const vector = readVector(name);
    const bytes = canonicalize(vector.input);
    assert.equal(bytes, vector.expected.canonicalManifestBytes, name);
    assert.equal(hashText(bytes), vector.expected.manifestSha256, name);
    const artifacts = Object.fromEntries(
      Object.entries(vector.artifactBytes).map(([path, body]) => [path, body]),
    );
    artifacts["manifest.json"] = bytes;
    assert.equal(packageHash(artifacts), vector.expected.packageHash, name);
    for (const [path, body] of Object.entries(artifacts)) {
      assert.equal(
        hashText(body),
        vector.expected.artifactSha256[path],
        `${name}:${path}`,
      );
    }
    assert.equal(
      hashText(canonicalize(vector.sourceDescriptors.fingerprint)),
      vector.input.source.fingerprint.value,
      `${name}:fingerprint`,
    );
  }
});

await test("canonicalizer rejects unsupported JSON values", () => {
  for (const value of [
    1.5,
    Number.NaN,
    Number.POSITIVE_INFINITY,
    -0,
    2 ** 53,
    undefined,
    () => 1,
  ]) {
    assert.throws(() => canonicalize(value), {
      code: "CANONICALIZATION_FAILED",
    });
  }
});

await test("canonicalizer escapes strings and orders keys by UTF-16 units", () => {
  assert.equal(
    canonicalize({ b: '\u0001\n"\\', a: "é", "\u{1F600}": 1, "\uE000": 2 }),
    '{"a":"é","b":"\\u0001\\n\\"\\\\","\u{1F600}":1,"\uE000":2}',
  );
  assert.equal(
    hashBytes(new Uint8Array([0, 1, 2])),
    "sha256:ae4b3280e56e2faf83f414a6e3dabe9d5fbe18976544c05fed121accb85b53fc",
  );
});

await test("escapes all JSON control characters", () => {
  assert.equal(
    canonicalize({ s: '\b\t\n\f\r\u001f"\\' }),
    '{"s":"\\b\\t\\n\\f\\r\\u001f\\"\\\\"}',
  );
  assert.equal(canonicalize({ s: "\u007f" }), '{"s":"\u007f"}');
});
