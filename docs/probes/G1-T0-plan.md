# G1 / T0 Read-only Probe Plan

Status: prepared, not authorized, not executed

## Scope

Read-only preparation for the one-time DSH probe. No plugin installation, no profile mutation, no Session creation.

## Authorization

Required before execution:

- Explicit user authorization for one isolated test profile.
- Exact DSH binary/build and test profile path.
- A rollback owner and window.

## Isolation

- Use only a disposable test profile, never the production profile.
- Record the profile path before the probe.
- Do not copy credentials or user conversations into the test profile.
- Keep the probe host and failpoint hooks in a separate worktree.

## Read-only commands

```bash
node --version
pnpm --version
git rev-parse HEAD
test -x "$DSH_BIN" && "$DSH_BIN" --version
node scripts/probe-readonly.mjs --check-plan docs/probes/G1-T0-plan.md
```

Only `--version` and plan validation are read-only. Do not run install, enable, session, or plugin commands.

## T0 observations

Capture exact results for:

- Session creation and event ordering.
- Checkpoint and recovery behavior.
- Permission and profile boundaries.
- Failpoint injection and rollback.
- Unknown enum/major failure behavior.

## Evidence

- `docs/verification/T0.md`
- `reports/probes/t0.json`
- command transcript with redacted paths

## Rollback

1. Stop the probe host.
2. Remove the disposable test profile.
3. Restore the previous test profile snapshot if one was used.
4. Record the rollback result.

## Stop conditions

- Any command targets the production profile.
- A probe would create a Session before checkpoint evidence exists.
- Unknown runtime contract would require a hardcoded assumption.
- Cleanup cannot be verified.
