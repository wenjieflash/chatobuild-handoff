# Autonomous P1 Runbook

## Scope

Only P1 Portable core. No DSH install, profile change, npm/publish, public visibility, or DSH index.

## Each work cycle

1. Read `workflow.yaml`, `plan/plan.yaml`, and the active `docs/work-orders/P1.md`.
2. Pick the first `planned` task whose dependencies are `done`.
3. Write a failing test first.
4. Implement the smallest correct change.
5. Run `pnpm quality`; if it fails, fix the root cause.
6. Update `workflow.yaml` status and evidence, run `pnpm plan:build`.
7. Commit and push `p1-portable-core`.
8. If a task cannot progress, record the blocker and evidence, then pick an independent P1 task; do not stop the whole run.

## Stop conditions

- P1-CONFORMANCE is done: stop and wait for G2P.
- A security invariant cannot be satisfied: stop that task, keep the branch unmerged, record evidence.
- A required credential or external account action is needed: record it, continue other P1 work.

## Branch policy

Work on `p1-portable-core`; never direct-push `main`. The local pre-push hook enforces this unless explicitly overridden.
