# T0 Runtime Probe (partial, read-only)

Status: partial; A1 not authorized by this evidence

- DSH CLI: `0.2.2-rc.5`
- Runtime: Desktop packaged `app.asar`
- Isolated test profile created under `/tmp/dsh-g1-home/profiles/g1-test` with `--from-default-profile web --dump-config`; no web server started, no production profile touched.
- Inspection source: live Host Inspect, read-only.

## Confirmed contracts

- `sessions` exposes `snapshotEvents`, `deriveMessages`, `flush`, `fork`, `create`, `prepare`, `enter`, `announce`.
- `agentLoop` exposes `create`, `createAgent`, `resume`.
- `subagents` exposes `startActivation`, `sendMessage`, `listDescendants`.
- `session/created`, `session/event`, `session/flush`, `agent/created`, `agent/status`, `agent/pre-step`, `tools/register`/`tools/result` are present.
- Tool registration is `ctx.tools.register(definition)` and input execution receives `exec.agent`.
- The session log is the durable source of truth; `session/flush` is the durability barrier.

## Still unverified — A1 blockers

1. Exact Typert Remote service registration and Client invocation.
2. Cold reopen persistence and lease expiry.
3. `agents.create({sessionId, seed, inheritedEventCount, meta})` conflict/rollback behavior.
4. Fixed `requestId` behavior across timeout/restart.
5. Empty system header + checkpoint seed ordering/materialization.
6. Permission preset/model/preset copy and revision mismatch.
7. Sandbox path/symlink enforcement.
8. Real Host termination/restart test harness.

Until these are recorded, automatic Continue remains disabled. D1 Preview may use only the confirmed `sessions`/`tools` read path.

## Observed commands

```text
DSH_HOME=/tmp/dsh-g1-home dsh --profile g1-test --from-default-profile web --dump-config
DSH_HOME=/tmp/dsh-g1-home dsh plugin --profile g1-test add packages/dsh-handoff
DSH_HOME=/tmp/dsh-g1-home dsh --profile g1-test --dump-config | grep handoff-preview
```

The test profile contains `handoff-preview` at `@chatobuild/dsh-handoff`; the production profile was not touched.

## D1 prototype

`packages/dsh-handoff` registers `handoff_preview`, a read-only bounded preview of the live session. Unit tests cover default/upper/lower limits, missing agent, missing role/content, and the 500-character text bound.

Remaining D1 gap: package file writing and preview card are not implemented yet.
