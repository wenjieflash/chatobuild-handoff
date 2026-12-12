#!/usr/bin/env node
import {
  appendEvent,
  ensureJournal,
} from "../packages/dsh-handoff/journal/index.js";
import { acquireLease } from "../packages/dsh-handoff/journal/lease.js";

const stage = process.argv[2];
const file = process.argv[3];
if (typeof stage !== "string" || typeof file !== "string") {
  throw new Error("usage: crash-probe.mjs <stage> <journal>");
}
ensureJournal(file, "h");
acquireLease(file, "h", { owner: "crash", ttlMs: 1, now: 0 });
if (
  stage === "intent" ||
  stage === "checkpoint" ||
  stage === "prompt" ||
  stage === "ready"
) {
  appendEvent(file, "h", {
    type: "intent/created",
    data: { childSessionId: "child", packageHash: "p" },
  });
}
if (stage === "checkpoint" || stage === "prompt" || stage === "ready") {
  appendEvent(file, "h", {
    type: "checkpoint/committed",
    data: { childSessionId: "child" },
  });
}
if (stage === "prompt" || stage === "ready") {
  appendEvent(file, "h", { type: "prompt/accepted", data: {} });
}
if (stage === "ready") {
  appendEvent(file, "h", { type: "continuation/ready", data: {} });
}
process.kill(process.pid, "SIGKILL");
