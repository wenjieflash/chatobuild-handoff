# T0 Transaction Probe

Status: partial live evidence; A1 still blocked

Isolated profile: `/tmp/dsh-g1-probe2/profiles/g1-test`
Runtime: DSH `0.2.2-rc.5`, packaged Desktop

## Observed

| Probe                           | Result                                           |
| ------------------------------- | ------------------------------------------------ |
| `sessions.create`               | `g1-probe-session`, seq 0, header cwd `/tmp`     |
| `session.append("turn/start")`  | seq 1, snapshot length 1                         |
| `sessions.flush(session)`       | `true`                                           |
| `sessions.fork(session)`        | child `session-1`, inherited 1, seq 3            |
| `agents.create` with empty seed | live agent `g1-agent-probe`, session seq 4       |
| duplicate `agents.create`       | rejected: `session "g1-conflict" already exists` |

Probe report: `/tmp/dsh-g1-probe.json` (temporary; not committed).
No production profile was used.

## Still unverified

- cold reopen of the created agent/session;
- restart/rollback around `agents.create`;
- Typert Remote and Client invocation;
- checkpoint seed ordering and system-header materialization;
- requestId/lease behavior;
- permission/model/preset copy.

A1 MUST remain disabled until these are recorded.

## Cold reopen

After the profile was stopped and restarted:

```text
agents.resume({ resumeSessionId: "g1-agent-probe" })
→ live: true, seq: 5, events: 5
```

This confirms basic persisted-session resume in the isolated profile. It does not yet prove transaction rollback, lease expiry, or requestId behavior.

## Checkpoint seed

A deterministic two-event seed was created and passed to `agents.create` with `inheritedEventCount: 0` and `meta.isSeeded: false`:

```text
system/message
user/message (checkpoint)
session/end-seed
permission/preset
sandbox/mode
approval/policy
```

The child session reached seq 6 and preserved `system/message` first, `user/message` second. This confirms the preferred seed ordering path in the isolated profile.

Still unverified: cold reread of the exact seed, rollback after create failure, and requestId/lease behavior.

## Seed cold reread: FAILED

After creating `g1-seed-agent` with the two-event seed and restarting the profile:

```text
agents.resume({ resumeSessionId: "g1-seed-agent" })
→ SessionFormatError: system/message does not match an open turn and step
```

The stored log path was reported by DSH; the failure is deterministic.

Consequence:

- The current two-event seed is NOT cold-safe.
- A1 MUST stay disabled.
- Next probe: seed must include the structural turn/step events, or the design must change.

This is a blocking T0 result, not a passing one.

## Seed v2: structural seed is cold-safe

Both open and closed structural seeds were created and then cold-reopened after a profile restart.

### Open seed

```text
turn/start
step/start
system/message
user/message checkpoint
session/end-seed
permission/preset
sandbox/mode
approval/policy
```

On resume, DSH appended synthetic `step/end`, `turn/end`, and `session/end-seed`; final seq 11.

### Closed seed

```text
turn/start
step/start
system/message
user/message checkpoint
step/end
turn/end
session/end-seed
permission/preset
sandbox/mode
approval/policy
```

On resume, DSH appended `session/end-seed`; final seq 11.

Both resumed successfully. Therefore the two-event seed from the previous probe was invalid; A1 MUST use a structural seed with turn/step events. Rollback and requestId probes remain open.

## Forced create failure: live rollback vs cold residue

`agents.create` was called with a structural seed and a `setup` callback that throws.

Immediately after the rejection:

```text
rejected: true
error: forced setup failure
liveAgentAfterFailure: false
liveSessionAfterFailure: false
```

After a profile restart:

```text
agents.resume({ resumeSessionId: "g1-rollback" })
→ resumed: true, id: g1-rollback
```

Conclusion: a failed create is **live-rolled-back but not cold-rolled-back**. The durable session remains resumable. A1 MUST:

- treat create failure as `RECOVERY_REQUIRED`, not “not created”;
- reconcile the preallocated child id on restart;
- never blindly retry `agents.create` with the same id.

## Fixed requestId: NOT idempotent

Two `sessionController.prompt` calls with the same `requestId` and session were both accepted:

```text
attempt 1: { accepted: true }
attempt 2: { accepted: true }
```

Observed session events after the two calls:

```text
session/end-seed
permission/preset
sandbox/mode
approval/policy
agent/inbox/spliced
turn/start
agent/inbox/spliced
```

Conclusion: a fixed requestId is not a deduplication key. A1 MUST reconcile against the durable session log and must never treat a repeated requestId as proof that a prompt was not delivered.

## Permission and model copy inputs

A test agent created with `agentOptions: { provider: "deepseek", model: "deepseek-chat" }` exposed:

```text
permissionPresets.current(session) = "workspace-write"
permissionPresets.catalog().defaultPreset = "workspace-write"
permissionPresets.catalog().options = read-only | workspace-write | danger-full-access
agent.model.current() = { provider: "deepseek", model: "deepseek-chat" }
```

A1 can read the source permission preset and model route before child creation. It still MUST re-read the effective policy on the child and block on revision mismatch; this probe does not prove copy fidelity.
