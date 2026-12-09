import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { canonicalize, hashText } from "../handoff-core/src/canonical/index.js";
import {
  writePackage,
  verifyPackage,
} from "../handoff-core/src/package/index.js";
import { createSchemaValidator } from "../handoff-core/src/protocol/index.js";

const schemaDir = fileURLToPath(new URL("../../protocol/v1/", import.meta.url));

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
 * Extract bounded text from a message.
 *
 * @param {Record<string, unknown>} message Message.
 * @returns {string} Text.
 */
function messageText(message) {
  const content = Array.isArray(message.content) ? message.content : [];
  return content
    .filter((block) => block?.type === "text" && typeof block.text === "string")
    .map((block) => block.text)
    .join(" ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 4000);
}

/**
 * Split text into bounded sentences.
 *
 * @param {string} text Text.
 * @returns {string[]} Sentences.
 */
function sentences(text) {
  return text
    .split(/(?<=[。！？!?;；\n])/)
    .map((value) => value.trim())
    .filter((value) => value.length > 0)
    .slice(0, 20);
}

/**
 * Section patterns for deterministic extraction.
 *
 * @type {Array<{ section: string, pattern: RegExp }>}
 */
const SECTION_PATTERNS = [
  {
    section: "decisions",
    pattern: /决定|采用|选择|方案是|改为|确定用|decided|we will use|chosen/i,
  },
  {
    section: "next-actions",
    pattern: /下一步|接下来|待办|TODO|需要继续|下一步做|next step|follow-up/i,
  },
  {
    section: "constraints",
    pattern:
      /不得|禁止|不要|必须|只能|不能|不可|constraint|must not|must|only/i,
  },
  {
    section: "superseded",
    pattern: /取代|废弃|不再使用|回滚|superseded|replaced/i,
  },
];

/**
 * Human label for a section.
 *
 * @param {string} section Section.
 * @returns {string} Label.
 */
function sectionLabel(section) {
  if (section === "decisions") {
    return "决策";
  }
  if (section === "next-actions") {
    return "下一步";
  }
  if (section === "constraints") {
    return "约束";
  }
  return "被取代";
}

/**
 * Build matched claims for one section.
 *
 * @param {{ section: string, pattern: RegExp, text: string, evidenceId: string, index: number }} input Input.
 * @returns {Array<Record<string, unknown>>} Claims.
 */
function sectionClaims(input) {
  const { section, pattern, text, evidenceId, index } = input;
  return sentences(text)
    .filter((sentence) => pattern.test(sentence))
    .slice(0, 2)
    .map((sentence, offset) => ({
      id: `claim-${index + 1}-${section}-${offset + 1}`,
      status: "observed",
      text: `${sectionLabel(section)}：${sentence.slice(0, 400)}`,
      section,
      evidenceIds: [evidenceId],
    }));
}

/**
 * Build claims for one message.
 *
 * @param {string} role Message role.
 * @param {string} text Message text.
 * @param {string} evidenceId Evidence id.
 * @param {number} index Message index.
 * @returns {Array<Record<string, unknown>>} Claims.
 */
function claimsForMessage(role, text, evidenceId, index) {
  const baseSection = role === "user" ? "goal-state" : "code-state";
  const base = {
    id: `claim-${index + 1}`,
    status: "observed",
    text: `${role === "user" ? "用户" : "助手"}消息：${text.slice(0, 400)}`,
    section: baseSection,
    evidenceIds: [evidenceId],
  };
  const extra = SECTION_PATTERNS.flatMap(({ section, pattern }) =>
    sectionClaims({ section, pattern, text, evidenceId, index }),
  );
  return [base, ...extra];
}

/**
 * Build evidence and claims from session messages.
 *
 * @param {{ id: string, deriveMessages: () => Array<Record<string, unknown>> }} session Session.
 * @param {number} maxMessages Limit.
 * @returns {{ evidence: Array<Record<string, unknown>>, claims: Array<Record<string, unknown>> }} Extracted records.
 */
function extractRecords(session, maxMessages) {
  const messages = session
    .deriveMessages()
    .slice(-Math.min(50, Math.max(1, maxMessages)));
  const evidence = [];
  const claims = [];
  for (const [index, message] of messages.entries()) {
    const text = messageText(message);
    if (text.length === 0) {
      continue;
    }
    const id = `ev-${index + 1}`;
    const role = String(message.role ?? "assistant");
    evidence.push({
      id,
      kind: role === "user" ? "user-message" : "assistant-assertion",
      ref: `session:${session.id}:${index + 1}`,
      quote: text,
      quoteSha256: hashText(text),
      trust: role === "user" ? "user" : "assistant",
    });
    claims.push(...claimsForMessage(role, text, id, index));
  }
  if (claims.length === 0) {
    throw new Error("session has no textual messages");
  }
  return { evidence, claims };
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
