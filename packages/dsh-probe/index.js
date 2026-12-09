import { writeFile } from "node:fs/promises";
import { prepareHandoff } from "../dsh-handoff/handoff-prepare.js";

export const name = "dsh-probe";
export const inject = [
  "sessions",
  "agents",
  "sessionController",
  "permissionPresets",
  "skills",
];

const reportPath = process.env.DSH_PROBE_REPORT ?? "/tmp/dsh-g1-probe.json";

/**
 * Record one probe step.
 *
 * @param {Array<Record<string, unknown>>} steps Steps.
 * @param {string} name Step name.
 * @param {() => Promise<Record<string, unknown>>} operation Operation.
 * @returns {Promise<void>} Resolves after recording.
 */
async function step(steps, name, operation) {
  try {
    steps.push({ name, ok: true, result: await operation() });
  } catch (error) {
    steps.push({
      name,
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

/**
 * Probe installed skill discovery.
 *
 * @param {{ skills: Record<string, Function> }} ctx Context.
 * @param {Array<Record<string, unknown>>} steps Report steps.
 * @returns {Promise<void>} Resolves after probes.
 */
async function probeSkills(ctx, steps) {
  const handle = await ctx.agents.create({
    sessionId: `g4p-skill-agent-${Date.now()}`,
    seed: [],
    inheritedEventCount: 0,
    meta: { cwd: "/tmp", isSeeded: false },
  });
  try {
    await step(steps, "skills.list.scoped", async () => {
      const list = await ctx.skills.list({
        cwd: "/tmp",
        scope: handle.agent.ctx,
      });
      return {
        names: list.map((item) => item.name),
        handoff: list.filter((item) => item.name === "handoff-package"),
      };
    });
  } finally {
    await handle.dispose();
  }
}

/**
 * Probe model and permission copy inputs.
 *
 * @param {{ sessions: Record<string, Function>, agents: Record<string, Function>, permissionPresets?: Record<string, Function> }} ctx Context.
 * @param {Array<Record<string, unknown>>} steps Report steps.
 * @returns {Promise<void>} Resolves after probes.
 */
async function probeCopy(ctx, steps) {
  await step(steps, "permission.copy", async () => {
    const handle = await ctx.agents.create({
      sessionId: `g1-copy-${Date.now()}`,
      seed: [],
      inheritedEventCount: 0,
      meta: { cwd: "/tmp", isSeeded: false },
      agentOptions: { provider: "deepseek", model: "deepseek-chat" },
    });
    const presets = ctx.permissionPresets;
    const result = {
      catalog: presets?.catalog?.(),
      current: presets?.current?.(handle.agent.session),
      model: handle.agent.model?.current?.(),
      hasSession: handle.agent.session !== undefined,
    };
    await handle.dispose();
    return result;
  });
}

/**
 * Probe fixed prompt requestId admission.
 *
 * @param {{ sessions: Record<string, Function>, agents: Record<string, Function>, sessionController: Record<string, Function> }} ctx Context.
 * @param {Array<Record<string, unknown>>} steps Report steps.
 * @returns {Promise<void>} Resolves after probes.
 */
async function probeRequestId(ctx, steps) {
  await step(steps, "prompt.requestId", async () => {
    const handle = await ctx.agents.create({
      sessionId: `g1-request-probe-${Date.now()}`,
      seed: [],
      inheritedEventCount: 0,
      meta: { cwd: "/tmp", isSeeded: false },
      agentOptions: { provider: "missing", model: "missing" },
    });
    const signal = AbortSignal.timeout(5000);
    const request = {
      requestId: `g1-fixed-request-${Date.now()}`,
      sessionId: handle.agent.id,
      mode: "queue",
      content: [{ type: "text", text: "probe" }],
    };
    const results = [];
    for (let attempt = 1; attempt <= 2; attempt += 1) {
      try {
        results.push({
          attempt,
          accepted: await ctx.sessionController.prompt(request, signal),
        });
      } catch (error) {
        results.push({
          attempt,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }
    const session = ctx.sessions.get(handle.agent.id);
    const types = session?.snapshotEvents().map((event) => event.type) ?? [];
    await handle.dispose();
    return { results, types };
  });
}

/**
 * Probe forced agents.create failure and rollback.
 *
 * @param {{ sessions: Record<string, Function>, agents: Record<string, Function> }} ctx Context.
 * @param {Array<Record<string, unknown>>} steps Report steps.
 * @returns {Promise<void>} Resolves after probes.
 */
async function probeRollback(ctx, steps) {
  await step(steps, "agents.create.rollback", async () => {
    const seed = buildStructuralSeed(ctx, "rollback", false);
    try {
      await ctx.agents.create({
        sessionId: "g1-rollback",
        seed,
        inheritedEventCount: 0,
        meta: { cwd: "/tmp", isSeeded: false },
        setup() {
          throw new Error("forced setup failure");
        },
      });
      return { rejected: false };
    } catch (error) {
      return {
        rejected: true,
        error: error instanceof Error ? error.message : String(error),
        liveAgentAfterFailure: ctx.agents.get("g1-rollback") !== undefined,
        liveSessionAfterFailure: ctx.sessions.get("g1-rollback") !== undefined,
      };
    }
  });
}

/**
 * Cold-reopen the rolled-back child id.
 *
 * @param {{ sessions: Record<string, Function>, agents: Record<string, Function> }} ctx Context.
 * @param {Array<Record<string, unknown>>} steps Report steps.
 * @returns {Promise<void>} Resolves after probes.
 */
async function probeRollbackReopen(ctx, steps) {
  await step(steps, "agents.create.rollback.cold", async () => {
    try {
      const handle = await ctx.agents.resume({
        resumeSessionId: "g1-rollback",
      });
      const result = { resumed: true, id: handle.agent.id };
      await handle.dispose();
      return result;
    } catch (error) {
      return {
        resumed: false,
        error: error instanceof Error ? error.message : String(error),
      };
    }
  });
}

/**
 * Probe cold reread of the seed-created child.
 *
 * @param {{ sessions: Record<string, Function>, agents: Record<string, Function> }} ctx Context.
 * @param {Array<Record<string, unknown>>} steps Report steps.
 * @returns {Promise<void>} Resolves after probes.
 */
async function probeSeedReopen(ctx, steps) {
  await step(steps, "checkpoint.seed.cold", async () => {
    const handle = await ctx.agents.resume({
      resumeSessionId: "g1-seed-agent",
    });
    const session = ctx.sessions.get(handle.agent.id);
    const events = session.snapshotEvents();
    const result = {
      live: session !== undefined,
      seq: session?.seq,
      types: events.map((event) => event.type),
      first: events[0]?.type,
      second: events[1]?.type,
    };
    await handle.dispose();
    return result;
  });
}

/**
 * Probe session primitives.
 *
 * @param {{ sessions: Record<string, Function> }} ctx Context.
 * @param {Array<Record<string, unknown>>} steps Report steps.
 * @returns {Promise<void>} Resolves after probes.
 */
async function probeSession(ctx, steps) {
  const session = ctx.sessions.create("g1-probe-session", {
    meta: { cwd: "/tmp" },
  });
  await step(steps, "sessions.create", async () => ({
    id: session.id,
    seq: session.seq,
    header: session.header,
  }));
  await step(steps, "session.append", async () => {
    const events = session.append("turn/start", { turn: 1 });
    return {
      count: events.length,
      seq: session.seq,
      snapshot: session.snapshotEvents().length,
    };
  });
  await step(steps, "session.flush", async () => ({
    result: await ctx.sessions.flush(session),
  }));
  await step(steps, "sessions.fork", async () => {
    const child = ctx.sessions.fork(session);
    const result = {
      id: child.id,
      inherited: child.inheritedEventCount,
      seq: child.seq,
    };
    child[Symbol.dispose]?.();
    return result;
  });
}

/**
 * Probe agent creation and conflict rejection.
 *
 * @param {{ sessions: Record<string, Function>, agents: Record<string, Function> }} ctx Context.
 * @param {Array<Record<string, unknown>>} steps Report steps.
 * @returns {Promise<void>} Resolves after probes.
 */
async function probeAgents(ctx, steps) {
  await step(steps, "agents.create", async () => {
    const handle = await ctx.agents.create({
      sessionId: "g1-agent-probe",
      seed: [],
      inheritedEventCount: 0,
      meta: { cwd: "/tmp", isSeeded: false },
      agentOptions: { provider: "deepseek", model: "deepseek-chat" },
    });
    const result = {
      id: handle.agent.id,
      live: ctx.agents.get(handle.agent.id) !== undefined,
      sessionSeq: ctx.sessions.get(handle.agent.id)?.seq,
    };
    await handle.dispose();
    return result;
  });
  await step(steps, "agents.create.conflict", async () => {
    const sessionId = `g1-conflict-${Date.now()}`;
    const first = await ctx.agents.create({
      sessionId,
      seed: [],
      inheritedEventCount: 0,
      meta: { cwd: "/tmp", isSeeded: false },
    });
    try {
      await ctx.agents.create({
        sessionId,
        seed: [],
        inheritedEventCount: 0,
        meta: { cwd: "/tmp", isSeeded: false },
      });
      return { conflictRejected: false };
    } catch (error) {
      return {
        conflictRejected: true,
        error: error instanceof Error ? error.message : String(error),
      };
    } finally {
      await first.dispose();
    }
  });
}

/**
 * Build a structural seed in a source session.
 *
 * @param {{ sessions: Record<string, Function> }} ctx Context.
 * @param {string} suffix Source suffix.
 * @param {boolean} closed Whether to close the turn.
 * @returns {Array<Record<string, unknown>>} Seed events.
 */
function buildStructuralSeed(ctx, suffix, closed) {
  const source = ctx.sessions.create(`seed-v2-source-${suffix}`, {
    meta: { cwd: "/tmp" },
  });
  source.append("turn/start", { turn: 1 });
  source.append("step/start", { turn: 1, step: 1 });
  source.append(
    "system/message",
    {
      turn: 1,
      step: 1,
      message: {
        id: "seed-system",
        role: "system",
        source: { kind: "system-prompt" },
        content: [],
      },
    },
    { surfaceOp: "append" },
  );
  source.append(
    "user/message",
    {
      id: "seed-checkpoint",
      role: "user",
      source: { kind: "user" },
      content: [{ type: "text", text: "checkpoint" }],
    },
    { surfaceOp: "append" },
  );
  if (closed) {
    source.append("step/end", { turn: 1, step: 1 });
    source.append("turn/end", { turn: 1, reason: { kind: "completed" } });
  }
  return [...source.snapshotEvents()];
}

/**
 * Create open/closed structural seed children.
 *
 * @param {{ sessions: Record<string, Function>, agents: Record<string, Function> }} ctx Context.
 * @param {Array<Record<string, unknown>>} steps Report steps.
 * @returns {Promise<void>} Resolves after probes.
 */
async function probeSeedV2(ctx, steps) {
  for (const closed of [false, true]) {
    const name = closed ? "closed" : "open";
    await step(steps, `seed-v2.${name}`, async () => {
      const seed = buildStructuralSeed(ctx, name, closed);
      const handle = await ctx.agents.create({
        sessionId: `g1-seed-v2-${name}`,
        seed,
        inheritedEventCount: 0,
        meta: { cwd: "/tmp", isSeeded: false },
      });
      const child = ctx.sessions.get(handle.agent.id);
      const result = {
        seedCount: seed.length,
        childSeq: child?.seq,
        types: child?.snapshotEvents().map((event) => event.type),
      };
      await handle.dispose();
      return result;
    });
  }
}

/**
 * Cold-reopen structural seed children.
 *
 * @param {{ sessions: Record<string, Function>, agents: Record<string, Function> }} ctx Context.
 * @param {Array<Record<string, unknown>>} steps Report steps.
 * @returns {Promise<void>} Resolves after probes.
 */
async function probeSeedV2Reopen(ctx, steps) {
  for (const name of ["open", "closed"]) {
    await step(steps, `seed-v2-cold.${name}`, async () => {
      const handle = await ctx.agents.resume({
        resumeSessionId: `g1-seed-v2-${name}`,
      });
      const session = ctx.sessions.get(handle.agent.id);
      const result = {
        seq: session?.seq,
        types: session?.snapshotEvents().map((event) => event.type),
      };
      await handle.dispose();
      return result;
    });
  }
}

/**
 * Probe checkpoint seed creation.
 *
 * @param {{ sessions: Record<string, Function>, agents: Record<string, Function> }} ctx Context.
 * @param {Array<Record<string, unknown>>} steps Report steps.
 * @returns {Promise<void>} Resolves after probes.
 */
async function probeSeed(ctx, steps) {
  await step(steps, "checkpoint.seed", async () => {
    const suffix = Date.now();
    const source = ctx.sessions.create(`seed-source-${suffix}`, {
      meta: { cwd: "/tmp" },
    });
    source.append(
      "system/message",
      {
        turn: 1,
        step: 1,
        message: {
          id: "seed-system",
          role: "system",
          source: { kind: "system-prompt" },
          content: [],
        },
      },
      { surfaceOp: "append" },
    );
    source.append(
      "user/message",
      {
        id: "seed-checkpoint",
        role: "user",
        source: { kind: "user" },
        content: [{ type: "text", text: "checkpoint" }],
      },
      { surfaceOp: "append" },
    );
    const seed = source.snapshotEvents();
    const handle = await ctx.agents.create({
      sessionId: "g1-seed-agent",
      seed,
      inheritedEventCount: 0,
      meta: { cwd: "/tmp", isSeeded: false },
    });
    const child = ctx.sessions.get(handle.agent.id);
    const events = child.snapshotEvents();
    const result = {
      seedCount: seed.length,
      childSeq: child.seq,
      types: events.map((event) => event.type),
      first: events[0]?.type,
      second: events[1]?.type,
    };
    await handle.dispose();
    return result;
  });
}

/**
 * Probe cold resume of the previously created agent.
 *
 * @param {{ sessions: Record<string, Function>, agents: Record<string, Function> }} ctx Context.
 * @param {Array<Record<string, unknown>>} steps Report steps.
 * @returns {Promise<void>} Resolves after probes.
 */
async function probeReopen(ctx, steps) {
  await step(steps, "agents.resume", async () => {
    const handle = await ctx.agents.resume({
      resumeSessionId: "g1-agent-probe",
    });
    const session = ctx.sessions.get(handle.agent.id);
    const result = {
      id: handle.agent.id,
      live: session !== undefined,
      seq: session?.seq,
      events: session?.snapshotEvents().length,
    };
    await handle.dispose();
    return result;
  });
}

/**
 * Probe D1 prepare against a real repository task.
 *
 * @param {{ sessions: Record<string, Function> }} ctx Context.
 * @param {Array<Record<string, unknown>>} steps Report steps.
 * @returns {Promise<void>} Resolves after prepare.
 */
async function probePrepare(ctx, steps) {
  const session = ctx.sessions.create(`d1-dogfood-${Date.now()}`, {
    meta: { cwd: process.cwd() },
  });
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
  await step(steps, "d1.prepare", async () => {
    const result = await prepareHandoff(session, { maxMessages: 10 });
    return result;
  });
  session[Symbol.dispose]?.();
}

/**
 * Default probe set.
 *
 * @param {{ sessions: Record<string, Function>, agents: Record<string, Function> }} ctx Context.
 * @param {Array<Record<string, unknown>>} steps Report steps.
 * @returns {Promise<void>} Resolves after probes.
 */
async function probeDefault(ctx, steps) {
  await probeSession(ctx, steps);
  await probeAgents(ctx, steps);
}

/** @type {Record<string, Function>} */
const probeModes = {
  reopen: probeReopen,
  seed: probeSeed,
  "seed-reopen": probeSeedReopen,
  "seed-v2": probeSeedV2,
  "seed-v2-reopen": probeSeedV2Reopen,
  rollback: probeRollback,
  "rollback-reopen": probeRollbackReopen,
  "request-id": probeRequestId,
  copy: probeCopy,
  skills: probeSkills,
  prepare: probePrepare,
};

/**
 * Run read/write probes inside the isolated profile only.
 *
 * @param {{ sessions: Record<string, Function>, agents: Record<string, Function> }} ctx Context.
 * @returns {Promise<void>} Resolves when report is written.
 */
async function probe(ctx) {
  const steps = [];
  const handler = probeModes[process.env.DSH_PROBE_MODE ?? ""] ?? probeDefault;
  await handler(ctx, steps);
  await writeFile(
    reportPath,
    `${JSON.stringify({ reportPath, steps }, null, 2)}\n`,
  );
  process.exit(0);
}

/**
 * Start the isolated probe after boot.
 *
 * @param {{ sessions: Record<string, Function>, agents: Record<string, Function> }} ctx Context.
 * @returns {void}
 */
export function apply(ctx) {
  setTimeout(() => {
    probe(ctx).catch((error) => {
      process.stderr.write(`${String(error)}\n`);
      process.exit(1);
    });
  }, 1000).unref();
}
