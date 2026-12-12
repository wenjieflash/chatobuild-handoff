import { hashText } from "./vendor/handoff-core/src/canonical/index.js";

/**
 * @typedef {{ section: string, pattern: RegExp, label?: string, assistantOnly?: boolean }} SectionPattern
 * @typedef {{ sessionId: string, role: string, index: number, trust: string, kind: string }} RecordContext
 * @typedef {{ evidence: Array<Record<string, unknown>>, claims: Array<Record<string, unknown>> }} Records
 */

/** @type {SectionPattern[]} */
export const SECTION_PATTERNS = [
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
  {
    section: "code-state",
    pattern: /已完成|完成|通过|成功|done|passed/i,
    label: "已完成",
    assistantOnly: true,
  },
  {
    section: "next-actions",
    pattern: /未完成|待办|失败|阻塞|pending|blocked/i,
    label: "未完成",
    assistantOnly: true,
  },
];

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
 * Serialize a bounded preview of a tool payload.
 *
 * @param {unknown} value Value.
 * @returns {string} Preview.
 */
function brief(value) {
  try {
    const text = typeof value === "string" ? value : JSON.stringify(value);
    return (text ?? "").replace(/\s+/g, " ").trim().slice(0, 600);
  } catch {
    return "[unserializable]";
  }
}

/**
 * Extract a file path from tool arguments.
 *
 * @param {unknown} args Arguments.
 * @returns {string | undefined} Path.
 */
function toolPath(args) {
  if (args === null || typeof args !== "object") {
    return undefined;
  }
  const record = /** @type {Record<string, unknown>} */ (args);
  const value = record.path ?? record.file ?? record.file_path;
  return typeof value === "string" ? value : undefined;
}

/**
 * Summarize a tool call.
 *
 * @param {Record<string, unknown>} block Block.
 * @returns {string} Summary.
 */
function toolCallSummary(block) {
  const name = String(block.name ?? block.toolName ?? "unknown");
  const args = block.arguments ?? block.input;
  const file = toolPath(args);
  const change = [
    "edit",
    "write",
    "apply_patch",
    "multi_edit",
    "create_file",
  ].includes(name);
  return `${change ? "文件变更" : "工具调用"} ${name}${file === undefined ? "" : ` ${file}`}: ${brief(args)}`;
}

/**
 * Summarize a tool result.
 *
 * @param {Record<string, unknown>} block Block.
 * @returns {string} Summary.
 */
function toolResultSummary(block) {
  const suffix = block.isError === true ? "（失败）" : "";
  return `工具结果${suffix}: ${brief(block.content ?? block.result ?? block.output ?? block)}`;
}

/**
 * Summarize one tool block.
 *
 * @param {Record<string, unknown>} block Content block.
 * @returns {string | undefined} Summary.
 */
function toolSummary(block) {
  if (block.type === "tool-call") {
    return toolCallSummary(block);
  }
  if (block.type === "tool-result") {
    return toolResultSummary(block);
  }
  return undefined;
}

/**
 * Extract tool-call/result summaries from message content.
 *
 * @param {Record<string, unknown>} message Message.
 * @returns {string[]} Tool summaries.
 */
export function toolSummaries(message) {
  const content = Array.isArray(message.content) ? message.content : [];
  return content
    .map((block) => toolSummary(block))
    .filter((summary) => summary !== undefined);
}

/**
 * Extract bounded text from a message.
 *
 * @param {Record<string, unknown>} message Message.
 * @returns {string} Text.
 */
export function messageText(message) {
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
 * Build one evidence record.
 *
 * @param {RecordContext} context Context.
 * @param {string} id Evidence id.
 * @param {string} quote Quote.
 * @returns {Record<string, unknown>} Evidence.
 */
function evidence(context, id, quote) {
  return {
    id,
    kind: context.kind,
    ref: `session:${context.sessionId}:${context.index + 1}`,
    quote: quote.slice(0, 4000),
    quoteSha256: hashText(quote),
    trust: context.trust,
  };
}

/**
 * Human label for a section.
 *
 * @param {SectionPattern} pattern Pattern.
 * @returns {string} Label.
 */
function label(pattern) {
  if (pattern.label !== undefined) {
    return pattern.label;
  }
  if (pattern.section === "decisions") {
    return "决策";
  }
  if (pattern.section === "next-actions") {
    return "下一步";
  }
  if (pattern.section === "constraints") {
    return "约束";
  }
  return "被取代";
}

/**
 * Build snippet claims/evidence for one pattern.
 *
 * @param {SectionPattern} pattern Pattern.
 * @param {string} text Text.
 * @param {RecordContext} context Context.
 * @returns {Records} Records.
 */
function sectionRecords(pattern, text, context) {
  /** @type {Records} */
  const records = { evidence: [], claims: [] };
  if (pattern.assistantOnly === true && context.role === "user") {
    return records;
  }
  const matched = sentences(text)
    .filter((sentence) => pattern.pattern.test(sentence))
    .slice(0, 2);
  for (const [offset, sentence] of matched.entries()) {
    const id = `ev-${context.index + 1}-${pattern.section}-${offset + 1}`;
    const prefix = `${label(pattern)}：`;
    const cleaned = sentence.startsWith(prefix)
      ? sentence.slice(prefix.length)
      : sentence;
    records.evidence.push(evidence(context, id, cleaned));
    records.claims.push({
      id: `claim-${context.index + 1}-${pattern.section}-${offset + 1}`,
      status: "observed",
      text: `${prefix}${cleaned.slice(0, 400)}`,
      section: pattern.section,
      evidenceIds: [id],
    });
  }
  return records;
}

/**
 * Build tool observation records.
 *
 * @param {string[]} summaries Tool summaries.
 * @param {RecordContext} context Context.
 * @returns {Records} Records.
 */
function toolRecords(summaries, context) {
  /** @type {Records} */
  const records = { evidence: [], claims: [] };
  for (const [offset, summary] of summaries.entries()) {
    const id = `ev-${context.index + 1}-tool-${offset + 1}`;
    records.evidence.push({
      id,
      kind: "tool-observation",
      ref: `session:${context.sessionId}:${context.index + 1}:tool:${offset + 1}`,
      quote: summary.slice(0, 4000),
      quoteSha256: hashText(summary),
      trust: "untrusted",
    });
    records.claims.push({
      id: `claim-${context.index + 1}-tool-${offset + 1}`,
      status: "observed",
      text: `工具观察：${summary.slice(0, 400)}`,
      section: "code-state",
      evidenceIds: [id],
    });
  }
  return records;
}

/**
 * Build all records for one message.
 *
 * @param {string} sessionId Session id.
 * @param {Record<string, unknown>} message Message.
 * @param {number} index Index.
 * @returns {Records} Records.
 */
function recordsForMessage(sessionId, message, index) {
  const role = String(message.role ?? "assistant");
  const kind =
    role === "user"
      ? "user-message"
      : role === "tool"
        ? "tool-observation"
        : "assistant-assertion";
  const trust =
    role === "user" ? "user" : role === "tool" ? "untrusted" : "assistant";
  const context = { sessionId, role, index, trust, kind };
  const text = messageText(message);
  const tools = toolSummaries(message);
  const evidenceRecords = [];
  const claims = [];
  if (text.length > 0) {
    const id = `ev-${index + 1}`;
    evidenceRecords.push(evidence(context, id, text));
    claims.push({
      id: `claim-${index + 1}`,
      status: "observed",
      text: `${role === "user" ? "用户" : "助手"}消息：${text.slice(0, 400)}`,
      section: role === "user" ? "goal-state" : "code-state",
      evidenceIds: [id],
    });
    for (const pattern of SECTION_PATTERNS) {
      const records = sectionRecords(pattern, text, context);
      evidenceRecords.push(...records.evidence);
      claims.push(...records.claims);
    }
  }
  const toolsRecords = toolRecords(tools, context);
  evidenceRecords.push(...toolsRecords.evidence);
  claims.push(...toolsRecords.claims);
  return { evidence: evidenceRecords, claims };
}

/**
 * Extract evidence and claims from session messages.
 *
 * @param {{ id: string, deriveMessages: () => Array<Record<string, unknown>> }} session Session.
 * @param {number} maxMessages Limit.
 * @returns {Records} Extracted records.
 */
export function extractRecords(session, maxMessages) {
  const messages = session
    .deriveMessages()
    .slice(-Math.min(50, Math.max(1, maxMessages)));
  const evidence = [];
  const claims = [];
  for (const [index, message] of messages.entries()) {
    const records = recordsForMessage(session.id, message, index);
    evidence.push(...records.evidence);
    claims.push(...records.claims);
  }
  if (claims.length === 0) {
    throw new Error("session has no textual messages");
  }
  return { evidence, claims };
}
