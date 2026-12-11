import { CanonicalizationError } from "../canonical/jcs.js";

export const scannerVersion = "chatobuild.redact/1";
const maxInputLength = 1_000_000;
/**
 * Build a deterministic redaction marker.
 *
 * @param {string} name Class name.
 * @returns {string} Marker.
 */
const marker = (name) => `[REDACTED:${name}]`;

const patterns = [
  {
    name: "private-key",
    expression:
      /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g,
  },
  {
    name: "cookie-auth",
    expression:
      /(?:authorization|proxy-authorization|cookie|set-cookie)\s*:\s*[^\r\n]+/gi,
  },
  {
    name: "credential",
    expression: /\b(?:sk|ghp|github_pat|xox[baprs])[-_][A-Za-z0-9_-]{12,}\b/g,
  },
  {
    name: "env-assignment",
    expression:
      /\b(?:[A-Z][A-Z0-9_]*(?:TOKEN|KEY|SECRET|PASSWORD|PASS|CREDENTIAL)[A-Z0-9_]*|PASSWORD|PASS|SECRET|TOKEN)\s*=\s*[^\s"'`]+/g,
  },
  {
    name: "absolute-path",
    expression: /(?:\/Users\/|\/home\/|[A-Za-z]:\\Users\\)[^\s"'`]+/g,
  },
  {
    name: "high-entropy",
    expression:
      /\b(?=[A-Za-z0-9+/=_-]{32,}\b)(?=.*[A-Z])(?=.*[a-z])(?=.*\d)[A-Za-z0-9+/=_-]+\b/g,
  },
];

/**
 * Redact one string deterministically.
 *
 * @param {string} value Input text.
 * @returns {{ value: string, findings: Record<string, number>, total: number }} Redacted result.
 */
function redactString(value) {
  if (value.length > maxInputLength) {
    throw new CanonicalizationError("redaction input exceeds limit");
  }
  let output = value;
  /** @type {Record<string, number>} */
  const findings = {};
  for (const pattern of patterns) {
    output = output.replace(pattern.expression, () => {
      findings[pattern.name] = (findings[pattern.name] ?? 0) + 1;
      return marker(pattern.name);
    });
  }
  const total = Object.values(findings).reduce((sum, count) => sum + count, 0);
  return { value: output, findings, total };
}

/**
 * Recursively redact string values in JSON-compatible data.
 *
 * @param {unknown} value Input data.
 * @param {{ findings?: Record<string, number>, total?: number }} [state] Accumulator.
 * @returns {{ value: unknown, findings: Record<string, number>, total: number }} Redacted data.
 */
/**
 * Redact an array.
 *
 * @param {unknown[]} value Array.
 * @param {Record<string, number>} findings Findings.
 * @param {number} total Current total.
 * @returns {{ value: unknown[], findings: Record<string, number>, total: number }} Result.
 */
function redactArray(value, findings, total) {
  const results = value.map((item) => redact(item, { findings, total }));
  const finalTotal =
    results.length === 0 ? total : (results.at(-1)?.total ?? total);
  return {
    value: results.map((item) => item.value),
    findings,
    total: finalTotal,
  };
}

/**
 * Redact an object's values.
 *
 * @param {Record<string, unknown>} value Object.
 * @param {Record<string, number>} findings Findings.
 * @param {number} total Current total.
 * @returns {{ value: Record<string, unknown>, findings: Record<string, number>, total: number }} Result.
 */
function redactObject(value, findings, total) {
  /** @type {Record<string, unknown>} */
  const result = {};
  let current = total;
  for (const [key, item] of Object.entries(value)) {
    const redacted = redact(item, { findings, total: current });
    result[key] = redacted.value;
    current = redacted.total;
  }
  return { value: result, findings, total: current };
}

/**
 * Recursively redact string values in JSON-compatible data.
 *
 * @param {unknown} value Input data.
 * @param {{ findings?: Record<string, number>, total?: number }} [state] Accumulator.
 * @returns {{ value: unknown, findings: Record<string, number>, total: number }} Redacted data.
 */
export function redact(value, state = { findings: {}, total: 0 }) {
  const findings = /** @type {Record<string, number>} */ (state.findings ?? {});
  const total = state.total ?? 0;
  if (typeof value === "string") {
    const result = redactString(value);
    for (const [key, count] of Object.entries(result.findings)) {
      findings[key] = (findings[key] ?? 0) + count;
    }
    return { value: result.value, findings, total: total + result.total };
  }
  if (Array.isArray(value)) {
    return redactArray(value, findings, total);
  }
  if (typeof value === "object" && value !== null) {
    return redactObject(
      /** @type {Record<string, unknown>} */ (value),
      findings,
      total,
    );
  }
  return { value, findings, total };
}
