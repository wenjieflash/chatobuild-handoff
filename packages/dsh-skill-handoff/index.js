import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const name = "dsh-skill-handoff";
export const inject = ["skills"];

const defaultRoot = join(dirname(fileURLToPath(import.meta.url)), "skill");

/**
 * Register the portable handoff Skill with the host catalog.
 *
 * @param {{ skills: { register: (definition: Record<string, unknown>) => () => void } }} ctx Context.
 * @returns {void}
 */
export function apply(ctx) {
  const root = process.env.HANDOFF_SKILL_DIR ?? defaultRoot;
  const content = readFileSync(join(root, "SKILL.md"), "utf8");
  ctx.skills.register({
    name: "handoff-package",
    description:
      "Author and validate an immutable, portable handoff package offline.",
    content,
    resourceBase: { kind: "directory", path: root },
  });
}
