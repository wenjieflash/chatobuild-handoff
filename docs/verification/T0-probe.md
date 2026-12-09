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
