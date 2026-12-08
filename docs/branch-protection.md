# Branch Protection Status

Desired state:

- required checks: `quality (22)` and `quality (24)`
- linear history
- no force pushes or branch deletion
- CODEOWNERS review for sensitive paths

Current state:

- [`.github/CODEOWNERS`](../.github/CODEOWNERS) is committed.
- GitHub rejected branch protection and repository rulesets with HTTP 403:
  `Upgrade to GitHub Pro or make this repository public to enable this feature.`
- The repository is intentionally private under G0 and is not being made public
  without a separate release authorization.

This is an **external account-plan limitation**, not a code or CI failure. To close it:

1. upgrade the account to GitHub Pro and re-apply protection, or
2. explicitly authorize public visibility, or
3. accept that protection remains unenforced while the repository is private.
