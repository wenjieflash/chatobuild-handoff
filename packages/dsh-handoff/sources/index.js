import { approvalsAdapter } from "./approvals.js";
import { gitAdapter } from "./git.js";
import { planAdapter } from "./plan.js";
import { testsAdapter } from "./tests.js";
import { textAdapter } from "./text.js";
import { toolEventsAdapter } from "./tool-events.js";

/**
 * Create the default source adapters.
 *
 * @returns {Array<Record<string, any>>} Adapters.
 */
export function createSourceAdapters() {
  return [
    approvalsAdapter,
    planAdapter,
    gitAdapter,
    testsAdapter,
    toolEventsAdapter,
    textAdapter,
  ];
}

export {
  approvalsAdapter,
  gitAdapter,
  planAdapter,
  testsAdapter,
  toolEventsAdapter,
  textAdapter,
};
