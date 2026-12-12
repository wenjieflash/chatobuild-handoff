import { appendEvent, ensureJournal } from "./store.js";
import { JournalError } from "./errors.js";
import { reduceJournal } from "./reducer.js";

/**
 * Current active lease check.
 *
 * @param {Record<string, any>} state State.
 * @param {number} now Now ms.
 * @returns {boolean} Active.
 */
function active(state, now) {
  return state.lease !== null && Date.parse(state.lease.expiresAt) > now;
}

/**
 * Acquire a lease.
 *
 * @param {string} file Journal file.
 * @param {string} handoffId Handoff id.
 * @param {{ owner: string, ttlMs: number, now?: number }} input Lease input.
 * @returns {{ fencingToken: number, expiresAt: string, owner: string }} Lease.
 */
export function acquireLease(file, handoffId, input) {
  const journal = ensureJournal(file, handoffId);
  const state = reduceJournal(journal);
  const now = input.now ?? Date.now();
  if (active(state, now)) {
    throw new JournalError("LEASE_HELD", "lease is held");
  }
  const fencingToken = state.fencingToken + 1;
  const expiresAt = new Date(now + input.ttlMs).toISOString();
  appendEvent(file, handoffId, {
    type: "lease/acquired",
    data: { owner: input.owner, expiresAt, fencingToken },
  });
  return { fencingToken, expiresAt, owner: input.owner };
}

/**
 * Renew a lease with owner/token checks.
 *
 * @param {string} file Journal file.
 * @param {string} handoffId Handoff id.
 * @param {{ owner: string, fencingToken: number, ttlMs: number, now?: number }} input Renew input.
 * @returns {{ fencingToken: number, expiresAt: string }} Lease.
 */
export function renewLease(file, handoffId, input) {
  const journal = ensureJournal(file, handoffId);
  const state = reduceJournal(journal);
  const now = input.now ?? Date.now();
  if (
    !active(state, now) ||
    state.lease?.owner !== input.owner ||
    state.fencingToken !== input.fencingToken
  ) {
    throw new JournalError("LEASE_FENCED", "lease is expired or fenced");
  }
  const expiresAt = new Date(now + input.ttlMs).toISOString();
  appendEvent(file, handoffId, {
    type: "lease/renewed",
    data: { owner: input.owner, expiresAt, fencingToken: input.fencingToken },
  });
  return { fencingToken: input.fencingToken, expiresAt };
}

/**
 * Release a lease.
 *
 * @param {string} file Journal file.
 * @param {string} handoffId Handoff id.
 * @param {{ owner: string, fencingToken: number }} input Release input.
 * @returns {void}
 */
export function releaseLease(file, handoffId, input) {
  const journal = ensureJournal(file, handoffId);
  const state = reduceJournal(journal);
  if (
    state.lease?.owner !== input.owner ||
    state.fencingToken !== input.fencingToken
  ) {
    throw new JournalError("LEASE_FENCED", "lease is fenced");
  }
  appendEvent(file, handoffId, {
    type: "lease/released",
    data: { owner: input.owner, fencingToken: input.fencingToken },
  });
}

/**
 * Assert a fencing token is current and unexpired.
 *
 * @param {string} file Journal file.
 * @param {string} handoffId Handoff id.
 * @param {number} fencingToken Token.
 * @param {number} now Now ms.
 * @returns {void}
 */
export function assertFence(file, handoffId, fencingToken, now = Date.now()) {
  const state = reduceJournal(ensureJournal(file, handoffId));
  if (!active(state, now) || state.fencingToken !== fencingToken) {
    throw new JournalError("LEASE_FENCED", "stale fencing token");
  }
}
