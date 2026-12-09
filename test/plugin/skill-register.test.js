import assert from "node:assert/strict";
import test from "node:test";
import { apply } from "../../packages/dsh-skill-handoff/index.js";

await test("registers handoff-package with a directory resource base", () => {
  /** @type {{ name: string, resourceBase: { kind: string }, content: string } | undefined} */
  let definition;
  apply({
    skills: {
      /**
       * @param {Record<string, unknown>} value Definition.
       * @returns {() => void} Disposer.
       */
      register(value) {
        definition =
          /** @type {{ name: string, resourceBase: { kind: string }, content: string }} */ (
            value
          );
        return () => {};
      },
    },
  });
  assert.ok(definition);
  const registered =
    /** @type {{ name: string, resourceBase: { kind: string }, content: string }} */ (
      definition
    );
  assert.equal(registered.name, "handoff-package");
  assert.equal(registered.resourceBase.kind, "directory");
  assert.match(registered.content, /^---/);
});
