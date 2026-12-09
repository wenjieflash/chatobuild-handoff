# Execution Model

## Work hierarchy

`Program → Workstream → Phase → WorkUnit → WorkOrder`.

A WorkUnit is the smallest independently verifiable change. It binds `designRefs`, inputs, allowed changes, dependencies, conflicts, quality profile, acceptance, evidence plan, authorization and checkpoint policy.

## Scheduler contract

The scheduler selects a unit only when:

1. all dependencies are `verified` or explicitly accepted;
2. no conflict is active;
3. required capabilities are available and verified;
4. authorization scope covers the unit;
5. resource budget is available;
6. its design references are not stale.

Parallel execution is an optimization, never a correctness assumption. File, branch, workspace and external-resource conflicts are declared before execution.

## State machine

```text
planned → ready → executing → verifying → verified → accepted → delivered
                   ↓             ↓
                blocked       stale
                   ↓             ↓
             recovery-required / failed-closed
```

`verified` is technical evidence, `accepted` is a human or policy decision, `delivered` is a target-environment result. An executor MUST NOT set `verified`, `accepted`, or `delivered` directly.

## Design change propagation

A changed design node increments its digest. The impact graph marks dependent WorkUnits and evidence `stale`; it does not silently re-run side effects. The scheduler chooses re-planning, re-verification, or human review.

## Budget and cancellation

Every unit has time, token, process, artifact-size and retry budgets. Cancellation is explicit and propagated. A timeout is `inconclusive` unless a verifier proves the intended effect did not occur.
