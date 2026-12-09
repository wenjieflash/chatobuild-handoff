# Chatobuild Converge

> 独立可用、证据可移植、内核可替换、未来可组合的复杂项目质量与交付编排插件。

Converge 不负责把 AI 运行得更久，而负责让复杂工作在不确定性中逐步收敛：事实清晰、风险显式、任务可执行、证据独立、失败可恢复。

## 与 Handoff 的关系

- Handoff：保持工作连续，让上下文跨 Session/工具/人继续。
- Converge：控制复杂工作的设计收敛、执行、验证与交付。
- Converge 可以生成/消费 Handoff 包，但不依赖 Handoff 才能运行。

## 当前状态

- 设计阶段：进行中
- DSH：首个宿主适配器，尚未安装生产 profile
- 其他 agent：通过 Adapter/Conformance 接入
- npm/skills.sh/索引：未发布
- 人工门禁：不可由 Converge 自签

## 设计文档

- [PRODUCT_CONTRACT.md](docs/PRODUCT_CONTRACT.md)
- [FIRST_PRINCIPLES.md](docs/FIRST_PRINCIPLES.md)
- [QUALITY_MODEL.md](docs/QUALITY_MODEL.md)
- [WORKFLOW_MODEL.md](docs/WORKFLOW_MODEL.md)
- [EXECUTION_MODEL.md](docs/EXECUTION_MODEL.md)
- [EVIDENCE_MODEL.md](docs/EVIDENCE_MODEL.md)
- [RECOVERY_MODEL.md](docs/RECOVERY_MODEL.md)
- [ADAPTER_MODEL.md](docs/ADAPTER_MODEL.md)
- [UX_SPEC.md](docs/UX_SPEC.md)
- [SECURITY.md](docs/SECURITY.md)
- [OPERATIONS.md](docs/OPERATIONS.md)
- [TRACEABILITY.md](docs/TRACEABILITY.md)
- [PLAN.md](plan/PLAN.md)

## 设计纪律

1. 设计深度由错误代价、不可逆性和不确定性决定，不由文档数量决定。
2. 实现者不能独立宣布任务完成；完成必须由证据派生。
3. 未验证的宿主能力不能成为核心假设。
4. 失败只能修复、缩小、回滚、补证据、请求授权或停止。
5. Handoff 已验证的协议、质量和发布能力优先复用，不复制第二套实现。
