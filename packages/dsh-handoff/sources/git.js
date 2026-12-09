import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { redactSourceText } from "../contracts.js";
import { emptyResult, failure, provenance, statement } from "./common.js";

const run = promisify(execFile);

/**
 * Run git without a shell.
 *
 * @param {string} cwd Working directory.
 * @param {string[]} args Arguments.
 * @param {AbortSignal | undefined} signal Abort signal.
 * @returns {Promise<string>} Trimmed stdout.
 */
async function git(cwd, args, signal) {
  const result = await run("git", args, {
    cwd,
    timeout: 5000,
    maxBuffer: 1_000_000,
    signal,
  });
  return result.stdout.trim();
}

/** @type {{ id: string, priority: number, collect: (context: Record<string, any>) => Promise<Record<string, any>> }} */
export const gitAdapter = {
  id: "git",
  priority: 80,
  async collect(context) {
    const cwd = context.cwd;
    const signal = /** @type {AbortSignal | undefined} */ (context.signal);
    const observedAt = new Date().toISOString();
    if (typeof cwd !== "string") {
      return failure("GIT_CWD_MISSING", "git adapter requires cwd");
    }
    try {
      const [commit, branch, status] = await Promise.all([
        git(cwd, ["rev-parse", "HEAD"], signal),
        git(cwd, ["branch", "--show-current"], signal),
        git(cwd, ["status", "--porcelain=v1"], signal),
      ]);
      const redacted = redactSourceText(status);
      /** @type {Record<string, any>} */
      const result = emptyResult();
      result.provenance.push(
        provenance({
          id: "p-git",
          kind: "git",
          ref: `git:${cwd}`,
          value: { commit, branch, status },
          trust: "tool",
          observedAt,
        }),
      );
      result.records.statements.push(
        statement({
          id: "git-repository",
          text: `分支 ${branch || "(detached)"}，commit ${commit.slice(0, 12)}，变更 ${redacted.text === "" ? "无" : redacted.text}`,
          provenanceId: "p-git",
          observedAt,
        }),
      );
      if (redacted.text !== "") {
        result.warnings.push("git worktree is dirty");
      }
      return result;
    } catch (error) {
      return failure(
        "GIT_UNAVAILABLE",
        error instanceof Error ? error.message : String(error),
      );
    }
  },
};
