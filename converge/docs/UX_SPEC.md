# Converge UX

## Main surfaces

1. **Project health**：current baseline, facts/assumptions/unknowns, risks and gates.
2. **Design baseline**：dimension matrix, decisions, probes, stale dependents.
3. **Work queue**：ready/running/verifying/stale/recovery and conflicts.
4. **Evidence**：commit, plan digest, commands, artifacts, hashes, limitations and clickable previews.
5. **Approval**：action, scope, risk, permissions, rollback and post-approval stop point.
6. **Recovery**：unknown outcome, authoritative observations, reconcile/abandon choices.

## Rules

- Never show a green completion icon without accepted evidence.
- Mark unverified explicitly; do not imply support.
- Show the next human decision, not a raw log stream.
- Every delivered artifact has a clickable preview/download path.
- Accessibility and state-machine behavior are U-quality gates.
- DSH Client is an adapter view; core state remains host-independent.
