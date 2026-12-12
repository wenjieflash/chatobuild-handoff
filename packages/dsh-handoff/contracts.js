import { redact } from "./vendor/handoff-core/src/redact/index.js";

export const ADAPTER_CONTRACT_VERSION = 1;
export const ADAPTER_TIMEOUT_MS = 5_000;
export const ADAPTER_ERROR_CODES = Object.freeze({
  ADAPTER_THREW: "ADAPTER_THREW",
  ADAPTER_TIMEOUT: "ADAPTER_TIMEOUT",
  INVALID_RESULT: "INVALID_RESULT",
});
export const SOURCE_PRIORITY = Object.freeze({
  review: 100,
  goal: 90,
  approval: 90,
  git: 80,
  test: 80,
  plan: 70,
  tool: 60,
  text: 10,
});

/**
 * @typedef {{ statements: unknown[], decisions: unknown[], constraints: unknown[], openQuestions: unknown[], nextActions: unknown[] }} AdapterRecords
 * @typedef {{ code: string, message: string }} AdapterError
 * @typedef {{ records: AdapterRecords, provenance: unknown[], warnings: string[], errors: AdapterError[] }} AdapterResult
 * @typedef {{ id: string, priority: number, collect: (context: Record<string, unknown>) => Promise<AdapterResult> }} SourceAdapter
 */

/** Contract violation raised by an adapter implementation. */
export class AdapterContractError extends Error {
  /**
   * @param {string} code Error code.
   * @param {string} message Message.
   */
  constructor(code, message) {
    super(message);
    this.name = "AdapterContractError";
    this.code = code;
  }
}

/**
 * Assert the stable adapter result shape.
 *
 * @param {unknown} value Result.
 * @returns {AdapterResult} Validated result.
 */
export function assertAdapterResult(value) {
  if (value === null || typeof value !== "object") {
    throw new AdapterContractError(
      ADAPTER_ERROR_CODES.INVALID_RESULT,
      "adapter result must be an object",
    );
  }
  const result = /** @type {Record<string, unknown>} */ (value);
  const records = /** @type {Record<string, unknown>} */ (result.records);
  if (records === null || typeof records !== "object") {
    throw new AdapterContractError(
      ADAPTER_ERROR_CODES.INVALID_RESULT,
      "adapter result.records is required",
    );
  }
  for (const key of [
    "statements",
    "decisions",
    "constraints",
    "openQuestions",
    "nextActions",
  ]) {
    if (!Array.isArray(records[key])) {
      throw new AdapterContractError(
        ADAPTER_ERROR_CODES.INVALID_RESULT,
        `adapter result.records.${key} must be an array`,
      );
    }
  }
  if (
    !Array.isArray(result.provenance) ||
    !Array.isArray(result.warnings) ||
    !Array.isArray(result.errors)
  ) {
    throw new AdapterContractError(
      ADAPTER_ERROR_CODES.INVALID_RESULT,
      "adapter result arrays are required",
    );
  }
  return /** @type {AdapterResult} */ (result);
}

/**
 * Run one adapter with a timeout; failures become adapter errors.
 *
 * @param {SourceAdapter} adapter Adapter.
 * @param {Record<string, unknown>} context Context.
 * @param {number} [timeoutMs] Timeout.
 * @returns {Promise<AdapterResult>} Result.
 */
export async function runAdapter(
  adapter,
  context,
  timeoutMs = ADAPTER_TIMEOUT_MS,
) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const result = await adapter.collect({
      ...context,
      signal: controller.signal,
    });
    return assertAdapterResult(result);
  } catch (error) {
    const timedOut = controller.signal.aborted;
    const code = timedOut
      ? ADAPTER_ERROR_CODES.ADAPTER_TIMEOUT
      : ADAPTER_ERROR_CODES.ADAPTER_THREW;
    const message = timedOut
      ? `adapter ${adapter.id} timed out`
      : error instanceof Error
        ? error.message
        : String(error);
    return {
      records: {
        statements: [],
        decisions: [],
        constraints: [],
        openQuestions: [],
        nextActions: [],
      },
      provenance: [],
      warnings: [],
      errors: [{ code, message }],
    };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Redact one source snippet before it can enter HSM.
 *
 * @param {string} text Source text.
 * @returns {{ text: string, findings: Record<string, number>, total: number }} Redacted text.
 */
export function redactSourceText(text) {
  const result = redact(text);
  return {
    text: String(result.value),
    findings: result.findings,
    total: result.total,
  };
}
