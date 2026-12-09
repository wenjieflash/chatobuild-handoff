# Quality Model

Converge adopts the semantic quality contract already proven in Handoff `CODE_QUALITY.md`; it does not create a second unrelated lint policy.

## Risk profiles

- **S**: protocol, authorization, transaction, recovery, evidence, release. Requires strict typing, architecture, failure paths, property/fuzz, fault injection, cold reopen, independent verification and reproducible artifacts.
- **A**: domain logic, workflow executor, adapters and package integration. Requires strict typing, architecture, integration/failure tests and deterministic evidence.
- **U**: UI and interaction. Requires state-machine, accessibility and human review.
- **T**: scripts/fixtures/building. Requires deterministic smoke tests and explicit source marking.

## Non-negotiable signals

Complexity, cognitive complexity, type errors, dependency cycles, dead code, duplication, floating promises, empty catches, unbounded retries and missing cancellation are CI signals. They are not the quality definition by themselves.

## Verification semantics

Coverage measures exercised code; mutation measures assertion sensitivity; neither proves product value. Mutation timeouts, no-coverage mutants and test-runner errors are separate outcomes. A green report must include tool versions, scope, commit, plan digest, exclusions and waivers.

## Waiver policy

A waiver requires rule, path, current/allowed value, reason, owner, issue, creation and expiry, mitigation and verifier. Security/protocol/authorization/recovery integrity and swallowed errors cannot be waived.

## Gate

A unit passes quality only when its required profile checks, behavior checks, evidence checks and architecture constraints all pass. A metric improvement cannot compensate for an unmet safety invariant.
