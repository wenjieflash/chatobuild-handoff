import { createHash } from "node:crypto";

/**
 * Hash bytes and format the result as a protocol hash.
 *
 * @param {Uint8Array | string} value Bytes or UTF-8 text.
 * @returns {string} `sha256:` plus lowercase hex.
 */
export function hashBytes(value) {
  return `sha256:${createHash("sha256").update(value).digest("hex")}`;
}

/**
 * Hash UTF-8 text.
 *
 * @param {string} value Text.
 * @returns {string} Protocol hash.
 */
export function hashText(value) {
  return hashBytes(Buffer.from(value, "utf8"));
}
