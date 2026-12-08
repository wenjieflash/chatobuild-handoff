import assert from "node:assert/strict";
import test from "node:test";
import { protocolVersion } from "../src/index.js";

await test("protocol version is fixed at 1", () => {
  assert.equal(protocolVersion(), 1);
});
