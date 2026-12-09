# Adapter Model

## Core boundary

Converge core consumes capability interfaces, not DSH APIs. Core MUST NOT import `@deepseek-ai/*`, Client modules, host environment variables, or host-specific storage.

Capability interfaces cover filesystem read/write, bounded process execution, session observation/creation/message, approvals, artifacts, storage, clock and verifier execution.

## DSH adapter

DSH is the first host. It maps inspected Services, Events and Tools into capabilities. It records runtime version, capability evidence, limitations and probe status. Unverified behavior is `probe-required`, never silently treated as supported.

The first supported adapter slice is read-only Preview and isolated probes. Prepare-only can follow verified observation. Continue, Client and recovery require evidence for seed ordering, flush/cold-read, id conflict/rollback, request outcome, policy copy, sandbox containment and restart.

## Future hosts

A future adapter passes the same conformance suite without changing core schemas or WorkUnit semantics. Host-specific degradation is explicit: capability unavailable, operation blocked, reason and suggested next action.

## Plugin boundary

A DSH bundle owns registration/disposal and may expose tools/UI, but does not become the source of truth. Durable state belongs in the platform's authoritative storage; in-memory caches are derived and disposable.
