import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { canonicalize, hashText } from "../handoff-core/src/canonical/index.js";
import { renderState } from "./render/state-renderer.js";
import { collectState } from "./state/index.js";

/**
 * Prepare an HSM package artifact in the workspace.
 *
 * @param {Record<string, any>} context Context.
 * @param {{ adapters?: Array<Record<string, any>>, handoffId?: string }} [options] Options.
 * @returns {Promise<{ handoffId: string, packageHash: string, packageDir: string, handoffPath: string, reviewPath: string, statePath: string, state: Record<string, any>, handoffMarkdown: string, reviewMarkdown: string }>} Result.
 */
export async function prepareHsm(context, options = {}) {
  const handoffId = options.handoffId ?? randomUUID();
  const state = await collectState(context, options.adapters);
  const stateJson = JSON.parse(JSON.stringify(state));
  const packageHash = hashText(canonicalize({ handoffId, state: stateJson }));
  const rendered = renderState(state, {
    handoffId,
    packageHash,
    goal: context.goal,
    acceptance: context.acceptance,
    nonGoals: context.nonGoals,
    title: context.title,
  });
  const packageDir = path.join(context.cwd, ".handoff", handoffId);
  await mkdir(packageDir, { recursive: true });
  const handoffPath = path.join(packageDir, "handoff.md");
  const statePath = path.join(packageDir, "state.json");
  const reviewPath = path.join(
    context.cwd,
    ".handoff",
    `${handoffId}.review.md`,
  );
  await writeFile(handoffPath, rendered.handoffMarkdown);
  await writeFile(statePath, `${JSON.stringify(stateJson, null, 2)}\n`);
  await writeFile(reviewPath, `${rendered.reviewMarkdown}\n`);
  return {
    handoffId,
    packageHash,
    packageDir,
    handoffPath,
    reviewPath,
    statePath,
    state,
    ...rendered,
  };
}
