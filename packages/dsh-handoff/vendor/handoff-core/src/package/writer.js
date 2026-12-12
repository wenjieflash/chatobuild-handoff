import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { canonicalize } from "../canonical/jcs.js";
import { hashText } from "../canonical/hash.js";
import { packageHash } from "../canonical/package-hash.js";
import { renderHandoff } from "../render/render-handoff.js";
import { assertValidPackage } from "../protocol/validate-package.js";
import { ProtocolValidationError } from "../protocol/errors.js";

/**
 * @typedef {{ content: string, evidence: string, handoff: string, manifest: string, committed: string }} PackageBytes
 */

const fileNames = {
  content: "content.json",
  evidence: "evidence.json",
  handoff: "handoff.md",
  manifest: "manifest.json",
  committed: "COMMITTED.json",
};

/**
 * Write a file only when it does not already exist.
 *
 * @param {string} file Absolute file path.
 * @param {string} data Text bytes.
 * @returns {Promise<void>} Resolves when written.
 */
async function writeExclusive(file, data) {
  await writeFile(file, data, { flag: "wx" });
}

/**
 * Build a manifest with artifact hashes.
 *
 * @param {Record<string, unknown>} base Caller manifest metadata.
 * @param {{ content: string, evidence: string, handoff: string }} artifactData Artifact text.
 * @returns {Record<string, unknown>} Manifest.
 */
function buildManifest(base, artifactData) {
  const artifacts = [
    {
      path: fileNames.content,
      role: "structured-content",
      sha256: hashText(artifactData.content),
    },
    {
      path: fileNames.evidence,
      role: "evidence",
      sha256: hashText(artifactData.evidence),
    },
    {
      path: fileNames.handoff,
      role: "human-readable",
      sha256: hashText(artifactData.handoff),
    },
  ];
  return { ...base, artifacts };
}

/**
 * Build all package bytes in memory before touching the filesystem.
 *
 * @param {{ content: Record<string, unknown>, evidence: Record<string, unknown>, manifest: Record<string, unknown>, validator: { validate: (kind: string, document: unknown) => { valid: boolean, errors: unknown[] } }, createdAt?: string }} input Input.
 * @returns {{ content: string, evidence: string, handoff: string, manifest: string, committed: string, packageHash: string, manifestSha256: string }} Bytes.
 */
function buildPackage(input) {
  const createdAt = input.createdAt ?? String(input.manifest.createdAt);
  const content = canonicalize(input.content);
  const evidence = canonicalize(input.evidence);
  const handoff = renderHandoff({
    content: input.content,
    evidence: input.evidence,
    createdAt,
  });
  const manifestObject = buildManifest(input.manifest, {
    content,
    evidence,
    handoff,
  });
  if (input.content.handoffId !== manifestObject.handoffId) {
    throw new ProtocolValidationError("PACKAGE_INVALID", "handoffId mismatch");
  }
  assertValidPackage(input.validator, {
    content: input.content,
    evidence: input.evidence,
    manifest: manifestObject,
  });
  const manifest = canonicalize(manifestObject);
  const manifestSha256 = hashText(manifest);
  const hash = packageHash({
    "content.json": content,
    "evidence.json": evidence,
    "handoff.md": handoff,
    "manifest.json": manifest,
  });
  const committed = canonicalize({
    formatVersion: 1,
    handoffId: manifestObject.handoffId,
    manifestSha256,
    packageHash: hash,
  });
  return {
    content,
    evidence,
    handoff,
    manifest,
    committed,
    packageHash: hash,
    manifestSha256,
  };
}

/**
 * Persist package files in the fixed order, with COMMITTED last.
 *
 * @param {string} packageDir Directory.
 * @param {{ content: string, evidence: string, handoff: string, manifest: string, committed: string }} bytes Bytes.
 * @returns {Promise<string[]>} Write order.
 */
async function persistPackage(packageDir, bytes) {
  /** @type {Array<[string, string]>} */
  const entries = [
    [fileNames.content, bytes.content],
    [fileNames.evidence, bytes.evidence],
    [fileNames.handoff, bytes.handoff],
    [fileNames.manifest, bytes.manifest],
    [fileNames.committed, bytes.committed],
  ];
  for (const [name, body] of entries) {
    await writeExclusive(path.join(packageDir, name), body);
  }
  return entries.map(([name]) => name);
}

/**
 * Write an immutable package and return its identity.
 *
 * @param {{ directory: string, content: Record<string, unknown>, evidence: Record<string, unknown>, manifest: Record<string, unknown>, validator: { validate: (kind: string, document: unknown) => { valid: boolean, errors: unknown[] } }, createdAt?: string }} input Package input.
 * @returns {Promise<{ packageHash: string, manifestSha256: string, writeOrder: string[] }>} Identity.
 */
export async function writePackage(input) {
  const bytes = buildPackage(input);
  const packageDir = path.resolve(input.directory);
  await mkdir(path.dirname(packageDir), { recursive: true });
  try {
    await mkdir(packageDir);
  } catch (error) {
    const code = /** @type {{ code?: string }} */ (error).code;
    throw new ProtocolValidationError(
      "PACKAGE_CONFLICT",
      "package directory already exists",
      { code },
    );
  }
  const writeOrder = await persistPackage(packageDir, bytes);
  return {
    packageHash: bytes.packageHash,
    manifestSha256: bytes.manifestSha256,
    writeOrder,
  };
}

/**
 * Read all package files.
 *
 * @param {string} packageDir Directory.
 * @returns {Promise<{ content: string, evidence: string, handoff: string, manifest: string, committed: string }>} Bytes.
 */
async function readPackage(packageDir) {
  const values = await Promise.all([
    readFile(path.join(packageDir, fileNames.content), "utf8"),
    readFile(path.join(packageDir, fileNames.evidence), "utf8"),
    readFile(path.join(packageDir, fileNames.handoff), "utf8"),
    readFile(path.join(packageDir, fileNames.manifest), "utf8"),
    readFile(path.join(packageDir, fileNames.committed), "utf8"),
  ]);
  return {
    content: values[0],
    evidence: values[1],
    handoff: values[2],
    manifest: values[3],
    committed: values[4],
  };
}

/**
 * Verify a package from cold bytes.
 *
 * @param {string} directory Package directory.
 * @returns {Promise<{ packageHash: string, manifestSha256: string }>} Identity.
 */
export async function verifyPackage(directory) {
  const packageDir = path.resolve(directory);
  const bytes = await readPackage(packageDir);
  /** @type {Array<[string, string]>} */
  const canonicalInputs = [
    ["content", bytes.content],
    ["evidence", bytes.evidence],
    ["manifest", bytes.manifest],
  ];
  for (const [key, value] of canonicalInputs) {
    if (canonicalize(JSON.parse(value)) !== value) {
      throw new ProtocolValidationError(
        "PACKAGE_INVALID",
        `${key} is not canonical`,
      );
    }
  }
  const manifest = JSON.parse(bytes.manifest);
  const committed = JSON.parse(bytes.committed);
  const manifestSha256 = hashText(bytes.manifest);
  const hash = packageHash({
    "content.json": bytes.content,
    "evidence.json": bytes.evidence,
    "handoff.md": bytes.handoff,
    "manifest.json": bytes.manifest,
  });
  if (
    manifestSha256 !== committed.manifestSha256 ||
    hash !== committed.packageHash
  ) {
    throw new ProtocolValidationError(
      "PACKAGE_HASH_MISMATCH",
      "package identity mismatch",
    );
  }
  if (manifest.handoffId !== committed.handoffId) {
    throw new ProtocolValidationError("PACKAGE_INVALID", "handoffId mismatch");
  }
  for (const artifact of manifest.artifacts) {
    const body = await readFile(path.join(packageDir, artifact.path), "utf8");
    if (hashText(body) !== artifact.sha256) {
      throw new ProtocolValidationError(
        "PACKAGE_HASH_MISMATCH",
        "artifact hash mismatch",
        {
          path: artifact.path,
        },
      );
    }
  }
  return { packageHash: hash, manifestSha256 };
}
