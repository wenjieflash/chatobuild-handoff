# Converge Operations

## Evidence levels

Every result declares `local`, `ci`, `isolated-host`, `real-dogfood` or `public-release`. A lower tier cannot satisfy a higher gate.

## Release reuse

Converge reuses Handoff's deterministic tar, SBOM, SHA256SUMS, cold extraction and release-readback workflow. It does not create a second publication mechanism.

## Maintenance

Workflow definitions, quality profiles, adapters, protocol schemas and evidence formats are versioned. Running instances pin definition digests. Code/design/capability changes invalidate affected evidence.

## Resources

Every executor has bounded time, tokens, process count, output, artifact size and retry budget. No background timer silently performs cleanup or release.

## Incident response

Unknown side effects enter recovery; users receive a bounded diagnosis, authoritative observations, available reconcile actions and a stop option. A release can be withdrawn or deprecated; it is never silently replaced.
