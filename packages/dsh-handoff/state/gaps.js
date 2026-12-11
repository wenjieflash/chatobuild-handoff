/**
 * Required intent/next/provenance gaps.
 *
 * @param {Record<string, any>} normalized State.
 * @param {{ goal?: string, acceptance?: string[] }} context Context.
 * @returns {Array<Record<string, any>>} Gaps.
 */
function requiredGaps(normalized, context) {
  const gaps = [];
  if (typeof context.goal !== "string" || context.goal.length === 0) {
    gaps.push({
      field: "intent.goal",
      status: "missing",
      blocking: true,
      reason: "no goal supplied",
    });
  }
  if (!Array.isArray(context.acceptance) || context.acceptance.length === 0) {
    gaps.push({
      field: "intent.acceptance",
      status: "unknown",
      blocking: true,
      reason: "no acceptance criteria supplied",
    });
  }
  if (normalized.records.nextActions.length === 0) {
    gaps.push({
      field: "nextActions",
      status: "missing",
      blocking: true,
      reason: "no next action supplied",
    });
  }
  if (normalized.records.constraints.length === 0) {
    gaps.push({
      field: "constraints",
      status: "unknown",
      blocking: true,
      reason: "no constraint source supplied",
    });
  }
  if (normalized.provenance.length === 0) {
    gaps.push({
      field: "provenance",
      status: "missing",
      blocking: true,
      reason: "no provenance supplied",
    });
  }
  return gaps;
}

/**
 * Conflict/stale gaps.
 *
 * @param {Record<string, any>} normalized State.
 * @returns {Array<Record<string, any>>} Gaps.
 */
function consistencyGaps(normalized) {
  const gaps = [];
  if (normalized.conflicts > 0) {
    gaps.push({
      field: "records",
      status: "conflict",
      blocking: true,
      reason: `${normalized.conflicts} conflicting records`,
    });
  }
  if (normalized.stale > 0) {
    gaps.push({
      field: "records",
      status: "stale",
      blocking: true,
      reason: `${normalized.stale} stale records`,
    });
  }
  return gaps;
}

/**
 * Build gaps from normalized state.
 *
 * @param {Record<string, any>} normalized State.
 * @param {{ goal?: string, acceptance?: string[] }} [context] Context.
 * @returns {Array<Record<string, any>>} Gaps.
 */
export function buildGaps(normalized, context = {}) {
  const gaps = [
    ...requiredGaps(normalized, context),
    ...consistencyGaps(normalized),
  ];
  for (const error of normalized.errors) {
    gaps.push({
      field: `adapter.${error.adapterId}`,
      status: "unknown",
      blocking: true,
      reason: `${error.code}: ${error.message}`,
    });
  }
  return gaps;
}
