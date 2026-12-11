/**
 * Stable canonicalization error.
 */
export class CanonicalizationError extends Error {
  /**
   * @param {string} message Human-readable message.
   * @param {Record<string, unknown>} [details] Machine-readable details.
   */
  constructor(message, details = {}) {
    super(message);
    this.name = "CanonicalizationError";
    this.code = "CANONICALIZATION_FAILED";
    this.details = details;
  }
}

/**
 * Escape one JSON string according to RFC 8785.
 *
 * @param {string} value String value.
 * @returns {string} Escaped JSON string including quotes.
 */
function escapeString(value) {
  /** @type {Record<string, string>} */
  const escapes = {
    '"': '\\"',
    "\\": "\\\\",
    "\b": "\\b",
    "\t": "\\t",
    "\n": "\\n",
    "\f": "\\f",
    "\r": "\\r",
  };
  let result = '"';
  for (const character of value) {
    const replacement = escapes[character];
    const code = character.codePointAt(0) ?? 0;
    if (replacement !== undefined) {
      result += replacement;
    } else if (code < 0x20) {
      result += `\\u${code.toString(16).padStart(4, "0")}`;
    } else {
      result += character;
    }
  }
  return `${result}"`;
}

/**
 * Serialize a supported JSON value in RFC 8785 order.
 *
 * @param {unknown} value JSON value.
 * @returns {string} Canonical JSON.
 */
function serialize(value) {
  if (value === null) {
    return "null";
  }
  if (value === true) {
    return "true";
  }
  if (value === false) {
    return "false";
  }
  if (typeof value === "number") {
    if (!Number.isSafeInteger(value) || Object.is(value, -0)) {
      throw new CanonicalizationError("number is not a safe integer");
    }
    return String(value);
  }
  if (typeof value === "string") {
    return escapeString(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => serialize(item)).join(",")}]`;
  }
  if (typeof value === "object") {
    const keys = Object.keys(value).sort();
    return `{${keys
      .map(
        (key) =>
          `${escapeString(key)}:${serialize(/** @type {Record<string, unknown>} */ (value)[key])}`,
      )
      .join(",")}}`;
  }
  throw new CanonicalizationError(`unsupported JSON value: ${typeof value}`);
}

/**
 * Canonicalize a JSON value without a trailing newline.
 *
 * @param {unknown} value JSON value.
 * @returns {string} Canonical JSON text.
 */
export function canonicalize(value) {
  return serialize(value);
}
