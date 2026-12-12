import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";
import { pathToFileURL } from "node:url";

/**
 * Minimal element tree collector.
 *
 * @param {any} node Node.
 * @param {Array<any>} out Collected elements.
 * @returns {Array<any>} Elements.
 */
function collect(node, out = []) {
  if (node === null || node === undefined) {
    return out;
  }
  if (Array.isArray(node)) {
    for (const child of node) {
      collect(child, out);
    }
    return out;
  }
  if (typeof node === "object") {
    out.push(node);
    if (node.props?.children !== undefined) {
      collect(node.props.children, out);
    }
  }
  return out;
}

/**
 * Load the card through a fake ModuleLoader/React.
 *
 * @returns {Promise<Function>} Registered component.
 */
async function loadCard() {
  let registered;
  const React = {
    Fragment: Symbol("Fragment"),
    createElement: (
      /** @type {any} */ type,
      /** @type {any} */ props,
      /** @type {Array<any>} */ ...children
    ) => ({
      type,
      props: { ...props, children },
    }),
    useState: (/** @type {any} */ initial) => [initial, () => {}],
    useEffect: () => {},
  };
  const fakeWindow = {
    __ModuleLoader__: {
      load(/** @type {{ factory: Function }} */ { factory }) {
        const module = factory(() => React);
        module.apply({
          slots: {
            inject(
              /** @type {string} */ _name,
              /** @type {Function} */ callback,
            ) {
              callback();
            },
            register(
              /** @type {Record<string, any>} */ _options,
              /** @type {Function} */ component,
            ) {
              registered = component;
            },
          },
        });
      },
    },
  };
  /** @type {any} */ (globalThis).window = fakeWindow;
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: { clipboard: { writeText: async () => {} } },
  });
  await import(
    pathToFileURL(path.join(process.cwd(), "packages/dsh-handoff/client.js"))
      .href
  );
  assert.ok(registered);
  return registered;
}

await test("client review card exposes accessible roles and labels", async () => {
  const registered = await loadCard();
  assert.equal(typeof registered, "function");
  const nodes = collect(registered({ sessionId: "s" }));
  const section = nodes.find((node) => node.type === "section");
  assert.equal(section?.props["aria-labelledby"], "handoff-review-title");
  assert.ok(nodes.some((node) => node.props?.id === "handoff-review-title"));
  assert.ok(
    nodes.some(
      (node) =>
        node.type === "input" &&
        node.props?.["aria-describedby"] === "handoff-review-hint",
    ),
  );
  assert.ok(
    nodes.some(
      (node) =>
        node.props?.role === "status" && node.props?.["aria-live"] === "polite",
    ),
  );
  const copy = nodes.find((node) => typeof node.type === "function");
  assert.ok(copy);
  const copyNodes = collect(copy.type(copy.props));
  assert.ok(
    copyNodes.some(
      (node) =>
        node.type === "button" && node.props.children?.[0] === "复制审核清单",
    ),
  );
});
