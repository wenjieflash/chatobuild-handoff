import { runAdapter } from "../contracts.js";
import { createSourceAdapters } from "../sources/index.js";
import { buildGaps } from "./gaps.js";
import {
  applySupersessions,
  dedupe,
  markStale,
  normalizeAdapterResults,
} from "./normalize.js";

export {
  applySupersessions,
  buildGaps,
  dedupe,
  markStale,
  normalizeAdapterResults,
};

/**
 * Collect, normalize and report gaps for a context.
 *
 * @param {Record<string, any>} context Context.
 * @param {Array<Record<string, any>>} [adapters] Adapters.
 * @param {{ timeoutMs?: number, now?: number, maxAgeMs?: number }} [options] Options.
 * @returns {Promise<Record<string, any>>} State.
 */
export async function collectState(
  context,
  adapters = createSourceAdapters(),
  options = {},
) {
  /** @type {Array<{ adapter: { id: string }, result: Record<string, any> }>} */
  const entries = [];
  for (const adapter of adapters) {
    const result = await runAdapter(
      /** @type {any} */ (adapter),
      context,
      options.timeoutMs,
    );
    entries.push({ adapter: { id: String(adapter.id) }, result });
  }
  const normalized = normalizeAdapterResults(entries);
  dedupe(normalized);
  applySupersessions(normalized);
  markStale(
    normalized,
    options.now ?? Date.now(),
    options.maxAgeMs ?? 3_600_000,
  );
  const gaps = buildGaps(normalized, context);
  return { ...normalized, gaps, blocking: gaps.some((gap) => gap.blocking) };
}
