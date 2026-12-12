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
