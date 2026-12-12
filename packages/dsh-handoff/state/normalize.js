import { canonicalize } from "../vendor/handoff-core/src/canonical/index.js";

/**
 * @typedef {{ adapter: { id: string }, result: Record<string, any> }} AdapterEntry
 * @typedef {{ [key: string]: Array<Record<string, any>>, statements: Array<Record<string, any>>, decisions: Array<Record<string, any>>, constraints: Array<Record<string, any>>, openQuestions: Array<Record<string, any>>, nextActions: Array<Record<string, any>> }} RecordSet
 * @typedef {{ records: RecordSet, provenance: Array<Record<string, any>>, warnings: string[], errors: Array<Record<string, any>>, conflicts: number, stale: number, superseded: number }} Normalized
 */

const RECORD_KEYS = [
  "statements",
  "decisions",
  "constraints",
  "openQuestions",
  "nextActions",
];

/**
 * Prefix adapter-local ids and provenance ids.
 *
 * @param {string} adapterId Adapter id.
 * @param {Record<string, any>} record Record.
 * @returns {Record<string, any>} Prefixed record.
 */
function prefixRecord(adapterId, record) {
  return {
    ...record,
    id: `${adapterId}:${String(record.id)}`,
    supersedes: (record.supersedes ?? []).map(
      (/** @type {string} */ id) => `${adapterId}:${String(id)}`,
    ),
    provenanceIds: (record.provenanceIds ?? []).map(
      (/** @type {string} */ id) => `${adapterId}:${String(id)}`,
    ),
    adapterId,
  };
}

/**
 * Flatten adapter entries with stable ids.
 *
 * @param {AdapterEntry[]} entries Entries.
 * @returns {Normalized} Normalized records.
 */
export function normalizeAdapterResults(entries) {
  /** @type {RecordSet} */
  const records = {
    statements: [],
    decisions: [],
    constraints: [],
    openQuestions: [],
    nextActions: [],
  };
  /** @type {Array<Record<string, any>>} */
  const provenance = [];
  /** @type {string[]} */
  const warnings = [];
  /** @type {Array<Record<string, any>>} */
  const errors = [];
  for (const entry of entries) {
    const adapterId = entry.adapter.id;
    for (const key of RECORD_KEYS) {
      for (const record of entry.result.records[key] ?? []) {
        (records[key] ?? []).push(prefixRecord(adapterId, record));
      }
    }
    for (const item of entry.result.provenance ?? []) {
      provenance.push({
        ...item,
        id: `${adapterId}:${String(item.id)}`,
        adapterId,
      });
    }
    warnings.push(
      ...(entry.result.warnings ?? []).map(
        (/** @type {unknown} */ item) => `${adapterId}: ${String(item)}`,
      ),
    );
    errors.push(
      ...(entry.result.errors ?? []).map(
        (/** @type {Record<string, any>} */ item) => ({ ...item, adapterId }),
      ),
    );
  }
  return {
    records,
    provenance,
    warnings,
    errors,
    conflicts: 0,
    stale: 0,
    superseded: 0,
  };
}

/**
 * Merge duplicate records with identical canonical content.
 *
 * @param {Normalized} normalized Normalized state.
 * @returns {Normalized} Deduped state.
 */
export function dedupe(normalized) {
  for (const key of RECORD_KEYS) {
    /** @type {Map<string, Record<string, any>>} */
    const byId = new Map();
    const output = [];
    for (const record of normalized.records[key] ?? []) {
      const existing = byId.get(record.id);
      if (existing === undefined) {
        byId.set(record.id, record);
        output.push(record);
        continue;
      }
      if (canonicalize(existing) === canonicalize(record)) {
        existing.provenanceIds = [
          ...new Set([...existing.provenanceIds, ...record.provenanceIds]),
        ];
        continue;
      }
      existing.status = "conflict";
      normalized.conflicts += 1;
    }
    normalized.records[key] = output;
  }
  return normalized;
}

/**
 * Mark records stale when their provenance is older than the threshold.
 *
 * @param {Normalized} normalized Normalized state.
 * @param {number} now Current time.
 * @param {number} maxAgeMs Max age.
 * @returns {Normalized} Stale-marked state.
 */
export function markStale(normalized, now, maxAgeMs) {
  const provenance = new Map(
    normalized.provenance.map((item) => [item.id, item]),
  );
  for (const key of RECORD_KEYS) {
    for (const record of normalized.records[key] ?? []) {
      const stale = (record.provenanceIds ?? []).some(
        (/** @type {string} */ id) => {
          const item = provenance.get(id);
          const observed = Date.parse(String(item?.observedAt ?? ""));
          return Number.isFinite(observed) && now - observed > maxAgeMs;
        },
      );
      if (stale) {
        record.status = "stale";
        normalized.stale += 1;
      }
    }
  }
  return normalized;
}

/**
 * Index all records by id.
 *
 * @param {Normalized} normalized State.
 * @returns {Map<string, Record<string, any>>} Index.
 */
function indexRecords(normalized) {
  const byId = new Map();
  for (const key of RECORD_KEYS) {
    for (const record of normalized.records[key] ?? []) {
      byId.set(record.id, record);
    }
  }
  return byId;
}

/**
 * Apply one record's supersession links.
 *
 * @param {Normalized} normalized State.
 * @param {Record<string, any>} record Record.
 * @param {Map<string, Record<string, any>>} byId Index.
 * @returns {void}
 */
function applyRecordSupersessions(normalized, record, byId) {
  for (const targetId of record.supersedes ?? []) {
    const target = byId.get(targetId);
    if (target === undefined) {
      normalized.conflicts += 1;
      continue;
    }
    target.status = "superseded";
    normalized.superseded += 1;
  }
}

/**
 * Apply explicit supersession links.
 *
 * @param {Normalized} normalized State.
 * @returns {Normalized} State.
 */
export function applySupersessions(normalized) {
  const byId = indexRecords(normalized);
  for (const key of RECORD_KEYS) {
    for (const record of normalized.records[key] ?? []) {
      applyRecordSupersessions(normalized, record, byId);
    }
  }
  return normalized;
}
