# Converge Preparation Plan

> Generated views will be added after the model schema is fixed. This document is a design note; authoritative task state will live in `converge/model/plan.yaml`.

## Phase order

1. **C0 Reuse audit**：Handoff assets, lessons, non-repeatable runtime assumptions.
2. **C1 Contract**：product, first principles, quality and capability models.
3. **C2 Protocol**：WorkUnit, evidence, gate, recovery and stale propagation schemas.
4. **C3 Offline kernel**：DAG validation, state transitions, evidence invalidation and verifier.
5. **C4 Workflow library**：evidence-first-feature, open-source-release, dsh-runtime-integration.
6. **C5 DSH adapter**：read-only capabilities, isolated profile and Prepare-only boundary.
7. **C6 Conformance**：synthetic projects, second mock host, reproducible release.

## Stop boundaries

- Do not install production DSH.
- Do not publish npm/skills.sh/index.
- Do not self-sign human gates.
- Do not implement Continue before required runtime probes.
