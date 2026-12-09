# Evidence Model

## Evidence is a first-class artifact

Executor output is candidate evidence. Only an independent verifier can produce accepted evidence.

```yaml
unitId:
commit:
planDigest:
definitionDigest:
qualityProfile:
environment: {}
commands: []
artifacts: []
artifactHashes: {}
verifier:
result: pass|fail|inconclusive
limitations: []
createdAt:
```

## Invalidation

Evidence becomes stale when code, design refs, workflow definition, quality profile, capability version, environment constraints or inputs change. Stale evidence cannot satisfy a dependent WorkUnit.

## Evidence tiers

`local` proves a local execution; `ci` proves a repeatable repository run; `isolated-host` proves a disposable host; `real-dogfood` proves a human-selected real scenario; `public-release` proves downloaded artifact readback. Tiers do not substitute for one another.

## Handoff interop

A validated Handoff package can be referenced as an artifact by `packageHash`, `manifestSha256`, `validationProfile` and source limitations. Converge does not treat a natural-language handoff claim as external truth.

## Privacy

Evidence must be redacted, bounded, deterministic and free of credentials, raw prompts and unnecessary user data. Hashes prove integrity, not truth or authority.
