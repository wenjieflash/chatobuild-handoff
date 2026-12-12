/**
 * @typedef {{ id: string, snapshotEvents: () => unknown[], deriveMessages: () => Array<Record<string, unknown>> }} PreviewSession
 * @typedef {{ agent?: { session: PreviewSession } }} PreviewExec
 */

import { continueFlow } from "./continue-flow.js";
import { prepareHandoff } from "./handoff-prepare.js";
import { assertReviewApproved, requestReview } from "./review.js";

export const name = "dsh-handoff";
export const inject = ["tools", "approval"];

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
 * Render the preview result for the tool UI.
 *
 * @param {Record<string, unknown>} _args Arguments.
 * @param {{ messageCount: number, eventCount: number }} value Result.
 * @returns {Array<{ type: string, text: string }>} Render blocks.
 */
function renderPreview(_args, value) {
  return [
    {
      type: "text",
      text: `handoff preview: ${value.messageCount} messages / ${value.eventCount} events`,
    },
  ];
}

const previewTool = {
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
        sessionId: { type: "string" },
        eventCount: { type: "integer" },
        messageCount: { type: "integer" },
        messages: {
          type: "array",
          items: {
            type: "object",
            additionalProperties: false,
            required: ["role", "text"],
            properties: {
              role: { type: "string" },
              text: { type: "string" },
            },
          },
        },
      },
    },
    render: renderPreview,
    presentationMeta: () => ({}),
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
};

/**
 * Render a Continue result.
 *
 * @param {Record<string, unknown>} _args Arguments.
 * @param {{ stage: string, childSessionId: string }} value Result.
 * @returns {Array<{ type: string, text: string }>} Render blocks.
 */
function renderContinue(_args, value) {
  return [
    {
      type: "text",
      text: `handoff continue: ${value.stage} (${value.childSessionId})`,
    },
  ];
}

const continueParameters = {
  handoffId: {
    type: "string",
    required: true,
    description: "Reviewed handoff id.",
  },
  packageHash: {
    type: "string",
    required: true,
    description: "Reviewed package hash.",
  },
  prompt: {
    type: "string",
    required: true,
    description: "Prompt for the child.",
  },
  childSessionId: {
    type: "string",
    required: true,
    description: "Preallocated child session id.",
  },
  requestId: {
    type: "string",
    required: true,
    description: "Stable prompt request id.",
  },
};

const continueOutput = {
  schema: {
    type: "object",
    additionalProperties: false,
    required: [
      "stage",
      "childSessionId",
      "checkpointCommitted",
      "promptAccepted",
    ],
    properties: {
      stage: { type: "string" },
      childSessionId: { type: "string" },
      checkpointCommitted: { type: "boolean" },
      promptAccepted: { type: "boolean" },
    },
  },
  render: renderContinue,
  presentationMeta: () => ({}),
};

/**
 * Build the Continue tool bound to the plugin context.
 *
 * @param {Record<string, any>} ctx Context.
 * @returns {Record<string, unknown>} Tool definition.
 */
function createContinueTool(ctx) {
  return {
    name: "handoff_continue",
    description:
      "Create a governed child session from an approved handoff checkpoint and queue one prompt. Disabled unless the plugin config enables Continue.",
    parameters: continueParameters,
    output: continueOutput,
    /**
     * @param {{ handoffId: string, packageHash: string, prompt: string, childSessionId: string, requestId: string }} args Arguments.
     * @param {{ agent?: Record<string, any> }} exec Execution.
     * @returns {Promise<Record<string, unknown>>} Result.
     */
    /**
     * @param {Record<string, string>} args Arguments.
     * @param {{ agent?: Record<string, any> }} exec Execution.
     * @returns {Promise<Record<string, unknown>>} Result.
     */
    async execute(args, exec) {
      if (exec.agent === undefined) {
        throw new Error("handoff_continue requires a live Agent");
      }
      const input =
        /** @type {{ handoffId: string, packageHash: string, prompt: string, childSessionId: string, requestId: string, checkpoint?: string }} */ (
          args
        );
      const cwd = exec.agent.session.header.cwd;
      if (typeof cwd !== "string") {
        throw new Error("session cwd is unavailable");
      }
      await assertReviewApproved({
        cwd,
        handoffId: input.handoffId,
        packageHash: input.packageHash,
      });
      const result = await continueFlow(ctx, exec.agent, {
        ...input,
        checkpoint:
          input.checkpoint ?? `handoff ${input.handoffId} ${input.packageHash}`,
      });
      return {
        stage: result.stage,
        childSessionId: result.childSessionId ?? args.childSessionId,
        checkpointCommitted: result.checkpointCommitted === true,
        promptAccepted: result.promptAccepted === true,
      };
    },
  };
}

/**
 * Render a prepared package result.
 *
 * @param {Record<string, unknown>} _args Arguments.
 * @param {{ packageHash: string }} value Result.
 * @returns {Array<{ type: string, text: string }>} Render blocks.
 */
function renderPrepare(_args, value) {
  return [{ type: "text", text: `handoff prepared: ${value.packageHash}` }];
}

const prepareTool = {
  name: "handoff_prepare",
  description:
    "Prepare an immutable handoff package from the current session and write a fixed human review card. Does not create a child session or grant Continue.",
  parameters: {
    maxMessages: {
      type: "number",
      description: "Recent messages to include (1-50; default 20).",
    },
  },
  output: {
    schema: {
      type: "object",
      additionalProperties: false,
      required: ["packageDir", "packageHash", "reviewPath", "reviewPrompt"],
      properties: {
        packageDir: { type: "string" },
        packageHash: { type: "string" },
        reviewPath: { type: "string" },
        reviewPrompt: { type: "string" },
      },
    },
    render: renderPrepare,
    presentationMeta: () => ({}),
  },
  /**
   * @param {{ maxMessages?: number }} args Arguments.
   * @param {{ agent?: Record<string, any> }} exec Execution.
   * @returns {Promise<Record<string, unknown>>} Result.
   */
  async execute(args, exec) {
    if (exec.agent === undefined) {
      throw new Error("handoff_prepare requires a live Agent");
    }
    const options =
      args.maxMessages === undefined ? {} : { maxMessages: args.maxMessages };
    return prepareHandoff(exec.agent.session, options);
  },
};

/**
 * Render a review result.
 *
 * @param {Record<string, unknown>} _args Arguments.
 * @param {{ status: string, written: boolean }} value Result.
 * @returns {Array<{ type: string, text: string }>} Blocks.
 */
function renderReview(_args, value) {
  return [
    {
      type: "text",
      text: `handoff review: ${value.status}${value.written ? " (written)" : " (not written)"}`,
    },
  ];
}

/**
 * Build the review tool bound to the plugin context.
 *
 * @param {Record<string, any>} ctx Context.
 * @returns {Record<string, unknown>} Definition.
 */
function createReviewTool(ctx) {
  return {
    name: "handoff_review",
    description:
      "Ask the native human approval UI to approve or reject a handoff package, then write the review record only if the user allows it once.",
    parameters: {
      handoffId: {
        type: "string",
        required: true,
        description: "Reviewed handoff id.",
      },
      packageHash: {
        type: "string",
        required: true,
        description: "Reviewed package hash.",
      },
      decision: {
        type: "string",
        enum: ["approved", "rejected"],
        required: true,
        description: "Review decision.",
      },
      notes: { type: "string", description: "Optional reviewer notes." },
    },
    output: {
      schema: {
        type: "object",
        additionalProperties: false,
        required: ["status", "written"],
        properties: {
          status: { type: "string" },
          written: { type: "boolean" },
          outcome: { type: "string" },
          reviewPath: { type: "string" },
          record: { type: "object", additionalProperties: true },
        },
      },
      render: renderReview,
      presentationMeta: () => ({}),
    },
    /**
     * @param {Record<string, string>} args Arguments.
     * @param {{ agent?: Record<string, any> }} exec Execution.
     * @returns {Promise<Record<string, unknown>>} Result.
     */
    async execute(args, exec) {
      if (exec.agent === undefined) {
        throw new Error("handoff_review requires a live Agent");
      }
      const cwd = exec.agent.session.header.cwd;
      if (typeof cwd !== "string") {
        throw new Error("session cwd is unavailable");
      }
      const input =
        /** @type {{ handoffId: string, packageHash: string, decision: "approved" | "rejected", notes?: string }} */ (
          args
        );
      return requestReview(/** @type {any} */ (ctx), exec.agent, {
        cwd,
        ...input,
      });
    },
  };
}

/**
 * Apply the read-only Preview tool.
 *
 * @param {{ tools: { register: (definition: Record<string, unknown>) => () => void }, inject?: (deps: string[], callback: (ctx: Record<string, any>) => void) => unknown }} ctx Context.
 * @param {{ enableContinue?: boolean }} [config] Plugin config.
 * @returns {void}
 */
export function apply(ctx, config = {}) {
  ctx.tools.register(previewTool);
  ctx.tools.register(prepareTool);
  ctx.tools.register(createReviewTool(ctx));
  if (config.enableContinue === true && typeof ctx.inject === "function") {
    ctx.inject(
      ["sessions", "agents", "sessionController", "permissionPresets"],
      (/** @type {Record<string, any>} */ scoped) => {
        scoped.tools.register(createContinueTool(scoped));
      },
    );
  }
}
