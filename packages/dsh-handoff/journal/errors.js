/** A durable journal invariant violation. */
export class JournalError extends Error {
  /**
   * @param {string} code Error code.
   * @param {string} message Message.
   */
  constructor(code, message) {
    super(message);
    this.name = "JournalError";
    this.code = code;
  }
}
