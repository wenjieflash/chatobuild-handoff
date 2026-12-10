import process from "node:process";
import { prepareHsm } from "../dsh-handoff/prepare-hsm.js";

/**
 * Seed a real task transcript.
 *
 * @param {{ append: Function }} session Session.
 * @returns {void}
 */
function seed(session) {
  session.append("turn/start", { turn: 1 });
  session.append("step/start", { turn: 1, step: 1 });
  session.append(
    "user/message",
    {
      id: `hsm-user-${Date.now()}`,
      role: "user",
      source: { kind: "user" },
      content: [
        {
          type: "text",
          text: "完成 D1-DOGFOOD：用当前仓库生成 HSM 交接包并人工审核；不得发布或自签。",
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
        id: `hsm-assistant-${Date.now()}`,
        role: "assistant",
        source: { kind: "model", provider: "deepseek", model: "deepseek-chat" },
        content: [
          {
            type: "text",
            text: "决定使用 HSM 管线。下一步生成审核包。约束：不得自签。",
          },
          {
            type: "tool-call",
            id: "hsm-edit",
            name: "edit",
            arguments: { path: "plan/plan.yaml" },
          },
        ],
      },
      stream: [],
    },
    { surfaceOp: "append" },
  );
}

/**
 * Run HSM dogfood.
 *
 * @param {{ sessions: Record<string, Function> }} ctx Context.
 * @param {Array<Record<string, unknown>>} steps Report steps.
 * @param {Function} step Step helper.
 * @returns {Promise<void>} Resolves.
 */
export async function probePrepareHsm(ctx, steps, step) {
  const session = ctx.sessions.create(`hsm-dogfood-${Date.now()}`, {
    meta: { cwd: process.cwd() },
  });
  seed(session);
  await step(steps, "hsm.prepare", () =>
    prepareHsm({
      cwd: process.cwd(),
      session,
      goal: "完成 D1-DOGFOOD",
      acceptance: ["生成可审核交接包", "人工审核通过前 Continue 阻断"],
      constraints: ["D1 Prepare only", "不得发布", "不得自签"],
      tests: [{ command: "pnpm quality", exitCode: 0, passed: 1, failed: 0 }],
      planPhase: "D1",
      planTaskId: "D1-DOGFOOD",
    }),
  );
  session[Symbol.dispose]?.();
}
