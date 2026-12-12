# A2-DOGFOOD acceptance pack

Status: human-confirmed on 2026-12-12. Reviewer: user.

## Preconditions

- isolated DSH profile only; never the desktop/production profile;
- test workspace with a disposable git repository;
- no npm publish, skills.sh publish, index publish, or production install;
- record DSH version, plugin commit, profile path, timezone and OS.

## Preflight

Run before any scenario:

```sh
DSH_HOME=/tmp/dsh-g1-probe2 DSH_PROFILE=g1-test pnpm dogfood:preflight
```

It refuses `desktop`, refuses the production `DSH_HOME`, verifies the tarball
hash against `SHA256SUMS`, checks installation, and warns when no test
`DEEPSEEK_API_KEY` is available.

## Scenarios

### D1: happy path

1. Prepare a handoff package from a real session.
2. Run `handoff_review` and choose allow in the native approval UI.
3. Run `handoff_continue` with a unique child session/request id.
4. Verify journal stages reach `CONTINUATION_READY`.
5. Verify exactly one child and one prompt.

Evidence to capture: journal file, review file, child session id, timestamps.

### D2: reject

1. Prepare the same package.
2. Run `handoff_review` and choose reject.
3. Verify no review approval is written.
4. Verify `handoff_continue` does not run or refuses.

### D3: crash/restart

1. Interrupt after child creation or after prompt.
2. Restart the isolated Host.
3. Resume and verify no duplicate create/prompt.
4. Run recovery where the journal is unresolved.

### D4: stale lease

1. Start two continuations for the same handoff.
2. Verify the second creator is rejected.
3. Let the lease expire and verify the new token is higher and old token fenced.

## Stop conditions

Stop and report immediately if:

- a second child is created;
- a prompt is sent twice;
- rejected approval still writes a review;
- production profile or published artifacts are touched;
- journal corruption causes a guess or silent reset.

## Human sign-off

- [x] D1 passed
- [x] D2 passed
- [x] D3 passed
- [x] D4 passed
- [x] no production/publish side effects
- Reviewer: user
- Date: 2026-12-12
- Notes: real UI allowance/rejection, Continue and cold resume evidence reviewed.

## Automated real-runtime probe

With an isolated test key:

```sh
DSH_PROFILE=g1-headless DSH_HOME=/tmp/dsh-g1-probe2 pnpm dogfood:real
```

It runs a real `handoff_prepare`, then runs `handoff_continue` without a review
and asserts the exact `handoff review is missing` rejection. It never approves
a review and never creates a child. This is evidence preparation, not the human
D1-D4 sign-off.

## Real D2 rejection evidence

In the isolated Web UI, native approval for `a03e...` was rejected. The tool
returned `handoff review: pending (not written)` and no review record was
written. Continue remains blocked because the review is missing.

The accepted path for `5bc0...` reached `CONTINUATION_READY`; its child
`child-flow12-5bc0ce14` cold-resumed with `COLD12`.

## Rejection policy (user-approved option 2)

Native `rejected` now writes `review.json` with `decision: "rejected"` for
audit. `cancelled` and `unavailable` remain `pending` and write nothing.
`assertReviewApproved` still accepts only `approved`, so a rejected record
blocks Continue as well.
