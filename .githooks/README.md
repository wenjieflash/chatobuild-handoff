# Local Git hooks

Enable once per clone:

```bash
git config core.hooksPath .githooks
```

`pre-push` blocks direct pushes to `main` unless `ALLOW_MAIN_PUSH=1` is set.
This is a local safety net only; it does not replace GitHub branch protection.
