# 文档索引

本仓库已自包含实现所需的全部权威文档。此处的文档是实现权威；旧设计工作区仅作历史快照，不得作为第二事实源继续编辑。

| 文档                                                             | 权威内容                                     |
| ---------------------------------------------------------------- | -------------------------------------------- |
| [DESIGN.md](./DESIGN.md)                                         | 架构、不变量、协议、事务与安全设计           |
| [PRODUCT_CONTRACT.md](./PRODUCT_CONTRACT.md)                     | 用户、JTBD、指标、dogfood、停止条件          |
| [UX_SPEC.md](./UX_SPEC.md)                                       | Client 状态机、审核 UI、错误、无障碍、国际化 |
| [OPERATIONS.md](./OPERATIONS.md)                                 | 发布信任、数据生命周期、SLO、支持与 EOL      |
| [EXECUTION_PLAN.md](./EXECUTION_PLAN.md)                         | 阶段、门禁、Work Order 与估算                |
| [MILESTONES.md](./MILESTONES.md)                                 | DESIGN 三里程碑状态、缺口与验收证据          |
| [design/HANDOFF_STATE_MODEL.md](./design/HANDOFF_STATE_MODEL.md) | HSM 字段、来源、gap 与盲测契约               |
| [../protocol/v1/README.md](../protocol/v1/README.md)             | 规范性线路协议与 schema                      |
| [../CODE_QUALITY.md](../CODE_QUALITY.md)                         | 代码质量指标、CI 门禁与 waiver               |
| [TRACEABILITY.md](./TRACEABILITY.md)                             | 需求 ID → owner → 证据矩阵                   |
| [product-contract.md](./product-contract.md)                     | 公开安全的产品摘要                           |
| [product-signoff.md](./product-signoff.md)                       | 用户产品签核与明确排除的范围                 |
| [branch-protection.md](./branch-protection.md)                   | 远端分支保护状态与限制                       |
| [verification/release.md](./verification/release.md)             | 公开 v0.1.0 RC、资产与门禁证据               |
| [verification/g4p-auto.md](./verification/g4p-auto.md)           | G4P 自动化审核证据（非人工通过）             |
| [probes/G1-T0-plan.md](./probes/G1-T0-plan.md)                   | G1/T0 只读探针计划与停止条件                 |

## 变更控制

- 协议变更先更新 `protocol/v1` 的 schema/spec 与测试向量，**再**更新 DESIGN。
- 产品、UX、运维变更更新对应权威文档，并同步追溯矩阵。
- 任何代码变更都会使绑定旧 commit 的证据失效。
- 不得在本仓库之外维护这些文档的第二份权威副本。
