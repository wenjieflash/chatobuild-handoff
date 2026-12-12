import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { JournalError } from "./errors.js";

/**
 * @typedef {{ formatVersion: 1, handoffId: string, events: Array<Record<string, any>> }} Journal
 */

/**
 * Read a journal, returning undefined when absent.
 *
 * @param {string} file File path.
 * @returns {Journal | undefined} Journal.
 */
export function readJournal(file) {
  let text;
  try {
    text = readFileSync(file, "utf8");
  } catch (error) {
    if (/** @type {{ code?: string }} */ (error).code === "ENOENT") {
      return undefined;
    }
    throw error;
  }
  let value;
  try {
    value = JSON.parse(text);
  } catch {
    throw new JournalError("JOURNAL_CORRUPT", "journal is not valid JSON");
  }
  if (
    value?.formatVersion !== 1 ||
    typeof value.handoffId !== "string" ||
    !Array.isArray(value.events)
  ) {
    throw new JournalError("JOURNAL_CORRUPT", "journal envelope is invalid");
  }
  return value;
}

/**
 * Create a journal if it does not exist.
 *
 * @param {string} file File path.
 * @param {string} handoffId Handoff id.
 * @returns {Journal} Journal.
 */
export function ensureJournal(file, handoffId) {
  const existing = readJournal(file);
  if (existing !== undefined) {
    return existing;
  }
  /** @type {Journal} */
  const journal = { formatVersion: 1, handoffId, events: [] };
  writeJournal(file, journal);
  return journal;
}

/**
 * Atomically write a journal.
 *
 * @param {string} file File path.
 * @param {Journal} journal Journal.
 * @returns {void}
 */
export function writeJournal(file, journal) {
  mkdirSync(path.dirname(file), { recursive: true });
  const temporary = `${file}.tmp`;
  writeFileSync(temporary, `${JSON.stringify(journal, null, 2)}\n`, "utf8");
  renameSync(temporary, file);
}

/**
 * Append one event with the next sequence number.
 *
 * @param {string} file File path.
 * @param {string} handoffId Handoff id.
 * @param {Record<string, any>} event Event without seq/time.
 * @returns {{ seq: number, event: Record<string, any>, journal: Journal }} Append result.
 */
export function appendEvent(file, handoffId, event) {
  const journal = ensureJournal(file, handoffId);
  const seq = journal.events.length;
  const entry = { ...event, seq, time: event.time ?? new Date().toISOString() };
  journal.events.push(entry);
  writeJournal(file, journal);
  return { seq, event: entry, journal };
}
