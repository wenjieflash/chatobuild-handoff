# Recovery Model

## Rule

An unknown external outcome is a state, never an invitation to retry.

## State

```text
DRAFT → INTENT → EFFECT_STARTED → EFFECT_OUTCOME_UNKNOWN
→ RECONCILING → COMMITTED → VERIFIED
```

Alternate terminal outcomes: `ABANDONED`, `FAILED`, `BLOCKED`.

## Idempotency

Every external side effect has `attemptId`, `approvalDigest`, `fencingToken` and an explicit outcome. Same attempt plus same digest may return the recorded result; a different digest requires reconciliation or rejection. Missing journal data never proves that the side effect did not happen.

## Crash matrix

Each critical operation tests interruption before effect, during effect, after external effect before record, after record before return, during verification and after delivery. Recovery must read authoritative state first: durable log, artifact, workspace, provider receipt or release readback.

## Garbage collection

Only terminal, fully reconciled metadata may be compacted. Packages, session logs and accepted evidence are never silently deleted. Cleanup is explicit, bounded and auditable.
