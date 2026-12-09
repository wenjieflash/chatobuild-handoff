# Portable v0.1.0 RC

Status: prepared for G3P

- Tag: `v0.1.0`
- Skill tarball: `handoff-package-0.1.0.tar.gz`
- SHA-256: `fc98b23a852d9d47908aba6b99be76f61090878b50d24e3c249ab47c89a93b84`
- SBOM: `SBOM.json`
- Checksums: `SHA256SUMS`
- Install notes: `INSTALL.md`

## Contents

- `packages/handoff-core`: Portable core
- `skills/handoff-package`: self-contained offline Skill
- `protocol/v1`: schemas and protocol docs
- `plan/`, `docs/`: task model, contracts, Work Orders, verification

## Evidence

- P1 CI: https://github.com/wenjieflash/chatobuild-handoff/actions/runs/48173851089
- P2 CI: https://github.com/wenjieflash/chatobuild-handoff/actions/runs/48178574499
- G2P: 5/5 accepted
- Test suite: 49 core tests plus Skill and release tests
- Mutation: 80.54% (S-tier floor 80%)

## Not included

- npm package, skills.sh entry, DSH plugin, profile installation, automatic Continue.
- G4P and G5 are not authorized by G3P.
