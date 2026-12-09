# Plan Model

`plan/plan.yaml` is the single source for tasks, dependencies, owners, estimates, outputs, evidence and gates. `workflow.yaml` is the single source for current task status. Generated views:

- [docs/EXECUTION_PLAN.md](../docs/EXECUTION_PLAN.md)
- [docs/PLAN-DASHBOARD.md](../docs/PLAN-DASHBOARD.md)
- [docs/GATES.md](../docs/GATES.md)
- [docs/design/HANDOFF_STATE_MODEL.md](../docs/design/HANDOFF_STATE_MODEL.md)
- [docs/MILESTONES.md](../docs/MILESTONES.md)
- [docs/ROADMAP.md](../docs/ROADMAP.md)

## Commands

```bash
pnpm plan:build   # regenerate views
pnpm plan:check   # CI: fail if generated views are stale or DAG invalid
```

## Rules

- Do not hand-edit generated Markdown.
- A task is `done` only when its evidence path exists and is commit-bound; status lives in `workflow.yaml`.
- Dependencies must form a DAG; the generator fails on cycles or unknown IDs.
- Estimates are AI-effective-hour ranges and exclude external waits.
- Critical path is computed from the maximum-estimate predecessor chain, not manually narrated.
- `milestones` maps DESIGN milestones to tasks/gates; task completion never marks a human milestone complete.
- Task scope changes update `plan/plan.yaml`; detail changes update the owning Work Order.
