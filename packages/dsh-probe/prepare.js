import process from "node:process";
import { prepareHandoff } from "../dsh-handoff/handoff-prepare.js";

/**
 * Probe D1 prepare against a real repository task.
 *
 * @param {{ sessions: Record<string, Function> }} ctx Context.
 * @param {Array<Record<string, unknown>>} steps Report steps.
 * @param {(steps: Array<Record<string, unknown>>, name: string, run: () => Promise<unknown>) => Promise<void>} step Step helper.
 * @returns {Promise<void>} Resolves after prepare.
 */
/**
 * Seed a real repository task transcript.
 *
 * @param {{ append: Function }} session Session.
 * @returns {void}
 */
function seedMessages(session) {
  session.append("turn/start", { turn: 1 });
  session.append("step/start", { turn: 1, step: 1 });
  session.append(
    "user/message",
    {
      id: `d1-user-${Date.now()}`,
      role: "user",
      source: { kind: "user" },
      content: [
        {
          type: "text",
          text: "把 DESIGN 三里程碑映射到 plan.yaml，补 P2-SKILLS-SH/D1-PROMPT/A3-MARKET，并禁止任务完成即里程碑完成。",
        },
      ],
    },
    { surfaceOp: "append" },
  );
  session.append(
    "assistant/message",
    {
      turn: 1,
      step: 1,
      message: {
        id: `d1-assistant-${Date.now()}`,
        role: "assistant",
        source: { kind: "model", provider: "deepseek", model: "deepseek-chat" },
        content: [
          {
            type: "text",
            text: "决定新增 milestones 模型，补齐 P2-SKILLS-SH、D1-PROMPT、A3-MARKET。旧方案已被取代。下一步重跑 D1 dogfood。约束：不得自签人工门禁。",
          },
          {
            type: "tool-call",
            id: "d1-read-plan",
            name: "read",
            arguments: { file: "plan/plan.yaml" },
          },
          {
            type: "tool-call",
            id: "d1-edit-plan",
            name: "edit",
            arguments: {
              path: "plan/plan.yaml",
              old_string: "planned",
              new_string: "active",
            },
          },
        ],
      },
      stream: [],
    },
    { surfaceOp: "append" },
  );
}

/**
 * Probe D1 prepare against a real repository task.
 *
 * @param {{ sessions: Record<string, Function> }} ctx Context.
 * @param {Array<Record<string, unknown>>} steps Report steps.
 * @param {(steps: Array<Record<string, unknown>>, name: string, run: () => Promise<unknown>) => Promise<void>} step Step helper.
 * @returns {Promise<void>} Resolves after prepare.
 */
export async function probePrepare(ctx, steps, step) {
  const session = ctx.sessions.create(`d1-dogfood-${Date.now()}`, {
    meta: { cwd: process.cwd() },
  });
  seedMessages(session);
  await step(steps, "d1.prepare", async () => {
    const result = await prepareHandoff(session, { maxMessages: 10 });
    return result;
  });
  session[Symbol.dispose]?.();
}
