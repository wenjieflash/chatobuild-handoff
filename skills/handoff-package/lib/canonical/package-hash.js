import { hashBytes } from "./hash.js";
import { CanonicalizationError } from "./jcs.js";

const domain = Buffer.from("chatobuild.handoff.package/v1", "utf8");
const artifactOrder = [
  "content.json",
  "evidence.json",
  "handoff.md",
  "manifest.json",
];

/**
 * Encode a 32-bit big-endian length.
 *
 * @param {number} value Length.
 * @returns {Buffer} Four bytes.
 */
function u32(value) {
  const buffer = Buffer.alloc(4);
  buffer.writeUInt32BE(value);
  return buffer;
}

/**
 * Encode a 64-bit big-endian length.
 *
 * @param {number} value Length.
 * @returns {Buffer} Eight bytes.
 */
function u64(value) {
  const buffer = Buffer.alloc(8);
  buffer.writeBigUInt64BE(BigInt(value));
  return buffer;
}

/**
 * Compute the package preimage hash.
 *
 * @param {Record<string, string | Uint8Array>} artifacts Artifact bytes by fixed path.
 * @returns {string} Protocol hash.
 */
export function packageHash(artifacts) {
  const parts = /** @type {Uint8Array[]} */ ([domain, Buffer.from([0])]);
  for (const path of artifactOrder) {
    const body = artifacts[path];
    if (body === undefined) {
      throw new CanonicalizationError(`missing artifact: ${path}`);
    }
    const pathBytes = Buffer.from(path, "utf8");
    const content =
      typeof body === "string" ? Buffer.from(body, "utf8") : Buffer.from(body);
    parts.push(u32(pathBytes.length), pathBytes, u64(content.length), content);
  }
  return hashBytes(/** @type {Uint8Array} */ (Buffer.concat(parts)));
}
