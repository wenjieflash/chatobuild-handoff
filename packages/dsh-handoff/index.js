/**
 * @typedef {{ id: string, snapshotEvents: () => unknown[], deriveMessages: () => Array<Record<string, unknown>> }} PreviewSession
 * @typedef {{ agent?: { session: PreviewSession } }} PreviewExec
 */

export const name = "dsh-handoff";
export const inject = ["tools"];

/**
 * Convert one derived message to a bounded preview row.
 *
 * @param {Record<string, unknown>} message Message.
 * @returns {{ role: string, text: string }} Preview row.
 */
function previewRow(message) {
  const content = Array.isArray(message.content) ? message.content : [];
  const text = content
    .map((block) =>
      block?.type === "text" && typeof block.text === "string"
        ? block.text
        : "",
    )
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
  return { role: String(message.role ?? "unknown"), text: text.slice(0, 500) };
}

/**
 * Apply the read-only Preview tool.
 *
 * @param {{ tools: { register: (definition: Record<string, unknown>) => () => void } }} ctx Context.
 * @returns {void}
 */
export function apply(ctx) {
  ctx.tools.register({
    name: "handoff_preview",
    description:
      "Preview the current session as a read-only handoff draft. Does not create a Session, write files, or continue.",
    parameters: {
      maxMessages: {
        type: "number",
        description: "Maximum recent messages to include (1-20; default 6).",
      },
    },
    output: {
      schema: {
        type: "object",
        additionalProperties: false,
        required: ["sessionId", "eventCount", "messageCount", "messages"],
        properties: {
          sessionId: { type: "string", required: true },
          eventCount: { type: "integer", required: true },
          messageCount: { type: "integer", required: true },
          messages: {
            type: "array",
            required: true,
            items: {
              type: "object",
              additionalProperties: false,
              required: ["role", "text"],
              properties: {
                role: { type: "string", required: true },
                text: { type: "string", required: true },
              },
            },
          },
        },
      },
    },
    /**
     * @param {{ maxMessages?: number }} args Arguments.
     * @param {PreviewExec} exec Execution context.
     * @returns {Promise<Record<string, unknown>>} Preview.
     */
    async execute(args, exec) {
      const agent = exec.agent;
      if (agent === undefined) {
        throw new Error("handoff_preview requires a live Agent");
      }
      const session = agent.session;
      const limit = Math.min(20, Math.max(1, Number(args.maxMessages ?? 6)));
      const events = session.snapshotEvents();
      const messages = session.deriveMessages().slice(-limit).map(previewRow);
      return {
        sessionId: String(session.id),
        eventCount: events.length,
        messageCount: messages.length,
        messages,
      };
    },
  });
}
