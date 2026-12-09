# G4P Skill Install Evidence

Status: not verified

## What was tried

- Built `handoff-package` into `/tmp/g4p-skill`.
- Copied it to `/tmp/dsh-g1-probe2/skills/handoff-package`.
- Booted only the isolated `g1-test` profile.
- Queried `ctx.skills.list({ cwd: "/tmp" })` at Host level.
- Queried again with an agent scope: `{ cwd: "/tmp", scope: handle.agent.ctx }`.

## Result

Both queries returned only:

```text
office
office-docx
office-pptx
office-xlsx
```

`handoff-package` was not discovered.

## Conclusion

The Skill tree itself validates and runs offline, but the test profile does not discover this root. G4P is NOT passed. No production profile was touched.
