# 里程碑

> 自动生成。来源：`plan/plan.yaml` + `workflow.yaml`。任务完成不等于里程碑完成；人工里程碑必须由 `workflow.milestones.<id>.status: approved` 显式批准。

| 里程碑 | DESIGN | 状态 | 未完成任务 | 未通过门禁 | 证据 |
|---|---|---|---|---|---|
| portable-v0.1 | Portable v0.1 | pending | `P2-SKILLS-SH` | `G4P` | `docs/verification/release.md` |
| dsh-prepare-v0.2 | DSH Prepare v0.2 | pending | `D1-PREVIEW`, `D1-DOGFOOD`, `D1-HSM`, `D1-SOURCES`, `D1-STATE`, `D1-RENDER`, `D1-GOLDEN`, `D1-EVAL`, `D1-CONTRACTS` | — | `docs/verification/D1.md` |
| automated-v1 | Automated v1 | pending | `A1-JOURNAL`, `A1-CHILD`, `A1-CHECKPOINT`, `A1-CONTINUE`, `A1-CLIENT`, `A1-RECOVERY`, `A2-CRASH`, `A2-DOGFOOD`, `A3-ARTIFACTS`, `A3-PUBLISH`, `A3-MARKET` | `G2A`, `G3A`, `G4A`, `G5` | `docs/verification/A3.md` |

## 状态规则

- `pending`：仍有任务或门禁未完成。
- `awaiting-human`：任务与门禁已完成，等待人工里程碑批准。
- `complete`：任务、门禁、人工批准均满足。
