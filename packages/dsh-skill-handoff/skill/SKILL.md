---
name: handoff-package
description: Author and validate an immutable, portable handoff package offline. Use when a user wants to write or check a handoff package without DSH.
---

# handoff-package

This Skill writes and validates portable handoff packages. It never creates a DSH Session, installs a plugin, or publishes anything.

## Commands

```bash
node bin/handoff-package.mjs author \
  --content examples/content.json \
  --evidence examples/evidence.json \
  --manifest examples/manifest.json \
  --out /tmp/my-handoff

node bin/handoff-package.mjs validate /tmp/my-handoff
```

`author` writes `content.json`, `evidence.json`, `handoff.md`, `manifest.json`, and `COMMITTED.json` last. It refuses an existing output directory.

`validate` reads the package from disk and fails if any canonical byte, artifact hash, or committed identity does not match.

## Portability

The generated Skill tree includes its own `schema/`, `lib/`, and `vendor/` directories. It does not import from the monorepo.
