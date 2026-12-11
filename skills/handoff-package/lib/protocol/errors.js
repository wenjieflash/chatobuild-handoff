/**
 * Stable protocol validation error.
 */
export class ProtocolValidationError extends Error {
  /**
   * @param {string} code Stable protocol error code.
   * @param {string} message Human-readable message.
   * @param {Record<string, unknown>} [details] Machine-readable details.
   */
  constructor(code, message, details = {}) {
    super(message);
    this.name = "ProtocolValidationError";
    this.code = code;
    this.details = details;
  }
}
