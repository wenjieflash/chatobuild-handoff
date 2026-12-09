# Converge Protocol v1

## Scope

This protocol defines host-independent WorkUnit, Evidence and Gate records. It does not define DSH APIs, UI, model prompts or release registry formats.

## Rules

- Unknown protocol versions and enum values fail closed.
- Unknown optional object members may be ignored; required semantics cannot be hidden in extensions.
- WorkUnit status is not proof of completion; accepted Evidence is required.
- Evidence binds unit, plan, workflow definition, commit, quality profile, environment and verifier.
- A gate approval binds gate, scope, definition digest, commit, actor and expiry.
- Design/input changes invalidate dependent WorkUnits and evidence.
- `inconclusive` is never `pass`.
- Executor, verifier and approver are separate roles.
