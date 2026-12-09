# Handoff Reuse Audit

## Reuse directly

- `plan/plan.yaml` + `workflow.yaml` separation and generated Markdown views;
- WorkOrder/evidence/commit binding and human gate discipline;
- Handoff protocol canonicalization, immutable package, redaction and cold-read verification;
- Handoff S/A/U/T quality tiers and PR CI gates;
- reproducible tar/SBOM/SHA256SUMS/release-readback workflow;
- G1/T0 discipline: inspect actual DSH, isolate profile, mark Verified vs Probe;
- G2P/G3P review model and clickable artifact previews.

## Reuse semantics, not implementation

- Handoff six-section content is domain-specific; Converge uses WorkUnit/Evidence/Gate and can reference a Handoff package.
- Handoff journal is a package/Continue transaction journal; Converge recovery is a general external-effect model.
- Handoff DSH API calls remain in the adapter; Converge core is host-independent.
- Handoff release scripts are the first implementation of an `open-source-release` workflow, not a second release engine.

## Failures to encode as regression rules

1. A high mutation score was overstated before golden/strong assertions; quality reports must distinguish survivors, timeouts and test discovery.
2. CI shell glob behavior differed from local discovery; test entrypoints must be explicit and exercised inside the actual verifier.
3. A tarball hash differed across environments; owner/gid/mtime/mode must be fixed by a deterministic packer.
4. A missing parent directory was misreported as an existing package; error codes must preserve root cause and have regression tests.
5. G2P initially omitted key-document indexes; every handoff delivery needs a clickable preview and an indexed source map.
6. DSH seed assumptions failed on cold reopen; runtime probes precede Continue implementation.
7. `requestId` was not exactly-once; durable external outcome, not an id, decides retry.
8. Setup rollback did not imply persistent absence; recovery must reconcile live and cold state.

## Converge boundary

Converge adds a general quality/uncertainty/workflow kernel; it does not clone Handoff core, DSH plugin code, or release tooling. Shared behavior is consumed through stable artifact/protocol/conformance interfaces.
