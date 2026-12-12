# Portable v0.1.0 RC

Status: G3P passed (public RC)

- Tag: `v0.1.0`
- Public URL: https://github.com/wenjieflash/chatobuild-handoff/releases/tag/v0.1.0
- Repository: public
- Main protection: force-push/deletion blocked; PR + `quality (22)`/`quality (24)` required
- Skill tarball: `handoff-package-0.1.0.tar.gz`
- SHA-256: `279051182b24982cff36ffde202690d3ec63d0432bd91449d7c89b60fa5d08e4`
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

## DSH plugin artifact prep

`pnpm plugin:pack` builds a deterministic DSH plugin tree:

- fixed metadata via `scripts/make-tar.py`;
- versioned `dsh-handoff-0.1.0.tar.gz`;
- `SHA256SUMS` and `SBOM.json`;
- runtime modules (`continue-flow`, `journal`, `client`, sources/state) included;
- two runs produce the same hash in `test/release/plugin-pack.test.js`.

This is artifact preparation only. It does not publish to npm, skills.sh, or an
index, and Automated v1 still waits for A2-DOGFOOD and the release gates.

### Self-contained plugin package

The plugin now vendors `packages/handoff-core/src` under
`packages/dsh-handoff/vendor/handoff-core` and imports it relatively. This
fixes the previous `ERR_MODULE_NOT_FOUND` when installing the plugin outside
the monorepo. `test/release/plugin-pack.test.js` asserts the vendored core file
is present in the tarball.

The historical pre-vendoring package is not installable outside the monorepo;
that limitation is recorded as an upgrade finding, not hidden.

### Installable tarball

The plugin tarball now uses the npm-compatible `package/` prefix. Without it,
the plugin manager strips one path component and flattens `state/index.js` into
`index.js`, breaking imports.

Verified in the isolated `g1-test` profile:

```text
plugin add <absolute>/dsh-handoff-0.1.0.tar.gz
dsh --profile g1-test --no-open --port 0
```

Host boot produced no `failed to import` or `ERR_MODULE_NOT_FOUND`.
Artifact hash: `32425943e341d2ca9fb60678511e4668aa141811a863c8a32437a80c8c724d05`.

The runtime dependency list is now `ajv` and `yaml`; both are declared in the
plugin manifest. A packed install pulls them and boots without monorepo access.

Rollback target policy: only self-contained tarballs. A synthetic N-1 `0.1.1`
was upgraded and rolled back to `0.1.0` in `g1-test`; all three boots passed.

### Artifact identity

Plugin SBOM now records:

- package name and version;
- Apache-2.0 license;
- repository URL;
- runtime dependencies (`ajv`, `yaml`);
- per-file size and SHA-256.

The manifest also carries description, license, repository and Node engine.

### Import outside the monorepo

`test/release/plugin-install.test.js` packs to a temporary directory, extracts
the tarball, links only `ajv` and `yaml`, then imports `package/index.js`.
It asserts the plugin exports `name`, `apply` and the `tools` inject. This
catches missing vendored core files and missing runtime dependencies without
booting a profile.

### Provenance

Each plugin build writes `PROVENANCE.json` beside the tarball with:

- package name/version;
- git source commit (or `unknown` for a source archive);
- builder script;
- artifact SHA-256.

The pack test asserts provenance points at the same artifact hash.

Current self-contained plugin version: `0.1.6`.

```text
build/plugin/dsh-handoff-0.1.6.tar.gz
sha256:e41d33e2eec8399c47000f43336d6758191f2c62d2a8201ab47ac4d2e5f83522
```

Protocol schemas are vendored at `vendor/protocol/v1`; the packed plugin was
verified in real headless tool calls for prepare, review fail-closed and
continue-without-review rejection.

Current package: `0.1.12`, sha256:
`06c8acc01bbfff891f6514b37dff01b4b4c69d644a302104c64500f62c08aeac`.

Seed lifecycle fix: turn/step opened by seed, closed by the child before
checkpoint/prompt; real child cold resume returned `COLD12`.
