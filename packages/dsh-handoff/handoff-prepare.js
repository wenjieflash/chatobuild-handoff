import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  canonicalize,
  hashText,
} from "./vendor/handoff-core/src/canonical/index.js";
import { extractRecords } from "./handoff-extract.js";
import {
  writePackage,
  verifyPackage,
} from "./vendor/handoff-core/src/package/index.js";
import { createSchemaValidator } from "./vendor/handoff-core/src/protocol/index.js";

const schemaDir = fileURLToPath(
  new URL("./vendor/protocol/v1/", import.meta.url),
);

/** @typedef {{ content: { handoffId: string } & Record<string, unknown>, evidence: Record<string, unknown>, manifest: Record<string, unknown> & { createdAt: string } }} BuiltPackage */

/**
 * Read the required session cwd.
 *
 * @param {{ header: { cwd?: string } }} session Session.
 * @returns {string} cwd.
 */
function sessionCwd(session) {
  const cwd = session.header.cwd;
  if (cwd === undefined) {
    throw new Error("session cwd is unavailable");
  }
  return cwd;
}

/**
 * Build the six sections from extracted claims.
 *
 * @param {Array<Record<string, unknown>>} claims Claims.
 * @returns {Record<string, Record<string, unknown>>} Sections.
 */
function buildSections(claims) {
  const ids = (/** @type {string} */ section) =>
    claims
      .filter((claim) => claim.section === section)
      .slice(0, 50)
      .map((claim) => claim.id);
  return {
    "goal-state": {
      body: "从当前 DSH 会话提取的目标与用户指令。",
      claimIds: ids("goal-state"),
    },
    decisions: {
      body: "从会话中识别的决策；以原始引用为准。",
      claimIds: ids("decisions"),
    },
    superseded: {
      body: "从会话中识别的被取代结论。",
      claimIds: ids("superseded"),
    },
    "code-state": {
      body: "从当前 DSH 会话提取的代码/工作区观察。",
      claimIds: ids("code-state"),
    },
    "next-actions": {
      body: "从会话中识别的后续操作；人工审核后确认。",
      claimIds: ids("next-actions"),
    },
    constraints: {
      body: "从会话中识别的约束与禁止事项。",
      claimIds: ids("constraints"),
    },
  };
}

/**
 * Build the portable manifest.
 *
 * @param {{ handoffId: string, createdAt: string, cwd: string, contentText: string, evidenceText: string }} input Manifest input.
 * @returns {Record<string, unknown> & { createdAt: string }} Manifest.
 */
function buildManifest(input) {
  const { handoffId, createdAt, cwd, contentText, evidenceText } = input;
  return {
    formatVersion: 1,
    handoffId,
    createdAt,
    producer: { name: "dsh-handoff", version: "0.1.0" },
    source: {
      capturedAt: createdAt,
      fingerprint: { algorithm: "jcs-sha256-v1", value: hashText(contentText) },
      input: { algorithm: "jcs-sha256-v1", value: hashText(evidenceText) },
    },
    workspace: { rootDisplay: cwd, git: { commit: null, dirty: null } },
    privacy: {
      inputRedaction: { version: 1, findings: 0 },
      outputRedaction: { version: 1, findings: 0 },
    },
    validationProfile: "L0-structural",
  };
}

/**
 * Build a minimal six-section package from a live session.
 *
 * @param {{ id: string, header: { cwd?: string }, deriveMessages: () => Array<Record<string, unknown>> }} session Session.
 * @param {number} maxMessages Limit.
 * @returns {BuiltPackage} Package input.
 */
function buildPackageInput(session, maxMessages) {
  const handoffId = randomUUID();
  const createdAt = new Date().toISOString();
  const cwd = sessionCwd(session);
  const { evidence, claims } = extractRecords(session, maxMessages);
  const content = {
    formatVersion: 1,
    handoffId,
    language: "zh-CN",
    title: `DSH 会话交接 ${handoffId.slice(0, 8)}`,
    sections: buildSections(claims),
    claims,
    supersessions: [],
    limits: {
      maxClaims: 200,
      maxClaimsPerSection: 50,
      maxClaimTextLength: 8000,
      maxEvidenceIdsPerClaim: 16,
      maxSupersessions: 20,
    },
  };
  const evidenceDoc = { formatVersion: 1, handoffId, evidence };
  const contentText = canonicalize(content);
  const evidenceText = canonicalize(evidenceDoc);
  return {
    content,
    evidence: evidenceDoc,
    manifest: buildManifest({
      handoffId,
      createdAt,
      cwd,
      contentText,
      evidenceText,
    }),
  };
}

/**
 * Prepare an immutable package and a fixed human review card.
 *
 * @param {{ id: string, header: { cwd?: string }, deriveMessages: () => Array<Record<string, unknown>> }} session Session.
 * @param {{ maxMessages?: number }} [options] Options.
 * @returns {Promise<{ packageDir: string, packageHash: string, reviewPath: string, reviewPrompt: string }>} Prepare result.
 */
export async function prepareHandoff(session, options = {}) {
  const input = /** @type {BuiltPackage} */ (
    buildPackageInput(session, options.maxMessages ?? 20)
  );
  const cwd = sessionCwd(session);
  const packageDir = path.join(cwd, ".handoff", input.content.handoffId);
  const result = await writePackage({
    directory: packageDir,
    content: input.content,
    evidence: input.evidence,
    manifest: input.manifest,
    validator: createSchemaValidator(schemaDir),
    createdAt: input.manifest.createdAt,
  });
  const verified = await verifyPackage(packageDir);
  const reviewPrompt = [
    "# 人工审核卡",
    "",
    `- handoffId: ${input.content.handoffId}`,
    `- packageHash: ${result.packageHash}`,
    `- 包目录: ${packageDir}`,
    "",
    "请确认目标、决策、代码状态、下一步和约束是否准确。",
    "确认后，才可把 handoffId/packageHash 交给人工续接流程。",
    "本提示不是自动 Continue 授权；不得跳过人工审核。",
  ].join("\n");
  const reviewPath = path.join(
    cwd,
    ".handoff",
    `${input.content.handoffId}.review.md`,
  );
  await mkdir(path.dirname(reviewPath), { recursive: true });
  await writeFile(reviewPath, `${reviewPrompt}\n`);
  return {
    packageDir,
    packageHash: verified.packageHash,
    reviewPath,
    reviewPrompt,
  };
}
