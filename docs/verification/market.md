# A3-MARKET Discover evidence

Status: not executed. Public index publication requires explicit user authorization.

## What is already proven

- deterministic self-contained plugin tarball builds;
- tarball installs and boots in the isolated `g1-test` profile;
- package identity and SBOM are recorded;
- local index JSON shape was inspected but not added to the user's market.

## What M3-MARKET still needs

1. User authorizes an npm/index publication target (never assumed).
2. Publish or upload the tarball to that target.
3. Add the index source in the user's Plugin Market settings (user-only).
4. Verify Discover:

```text
plugin_market list_plugins
plugin_manager install_bundle
boot the isolated profile
```

5. Record the exact index URL, version, install target, boot evidence and
   rollback target.

## Explicit non-actions

- no publish to npm;
- no skills.sh or index publish;
- no addition or modification of the user's market sources;
- no production profile install.

The task stays `planned` until the user authorizes the target and the Discover
result is observed.

## Validated index examples

Both examples were parsed by the installed `@deepseek-ai/dsh-plugin-market-index`
validator:

- `docs/verification/market-examples/index.npm.json` — npm source;
- `docs/verification/market-examples/index.git.json` — commit-pinned Git source
  (`https://github.com/wenjieflash/chatobuild-handoff.git`,
  `packages/dsh-handoff`).

Format 1 supports only:

```text
source.type: "npm"  → optional registry
source.type: "git"  → url + 40-hex commit + optional package path
```

## Minimal user decisions

1. Choose npm or Git/index.
2. For npm: publish the package and provide the registry.
3. For Git: create a Release/tag or commit, host `index.json` over HTTPS.
4. Add the index URL in Plugin Market (user-only).
5. Run Discover and install in an isolated profile; record the URL/version.

No publication happens until the user explicitly authorizes it.

## Publish candidate

`pnpm publish:candidate` writes `build/publish/dsh-handoff` with:

- the same runtime files;
- `private: false`;
- `publishConfig.access: "public"`.

It does not publish. Run it only after choosing npm and authorizing the exact
version; Git/index route uses the tarball instead.

## Git source install verified

Installed into the isolated `g1-headless` profile from the public repository
using the exact commit-pinned target:

```text
git+https://github.com/wenjieflash/chatobuild-handoff.git#<commit>&path:packages/dsh-handoff
```

A clean reinstall succeeded, `handoff --help`/boot had no import errors, and a
real headless task called `handoff_prepare` successfully:

```text
handoff prepared: sha256:c1e24a4f...
```

The first attempt failed only because the profile still pointed at a deleted
old tarball; removing the prior package fixed it. This is install-target
evidence, not market Discover evidence: the user still needs to host an index
and add the source.

## Published Git index

- Public index URL:
  `https://gist.githubusercontent.com/wenjieflash/679e613dc447dbebe88f92a7dc2fcfbb/raw/index.git.json`
- Git source commit: `5c39958ff9a788f1b69aa2e341dfab69b2e36b8a`
- HTTP fetch: 200, `text/plain`
- DSH `parseMarketIndex`: passed

The user still needs to add this URL as an index source in Plugin Market. Only
that UI action remains before Discover can be observed.

## Discover and install observed

In the isolated `g1-test` Web UI:

1. enabled the experimental custom plugin index;
2. added the public Gist index URL;
3. Discover listed `Session handoff` version `0.1.12`;
4. removed the previously installed plugin;
5. installed `Session handoff` from Discover;
6. the install dialog showed the exact Git source:
   - repository `https://github.com/wenjieflash/chatobuild-handoff.git`
   - commit `5c39958ff9a788f1b69aa2e341dfab69b2e36b8a`
   - directory `packages/dsh-handoff`
7. installation completed and the item changed from `安装` to `已安装`.

This is real Discover and install evidence for the Git/index route.
