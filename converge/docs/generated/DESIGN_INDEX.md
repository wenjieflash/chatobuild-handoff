# Converge Generated Design Index

> 自动生成，请勿手改。事实源位于 `model/*.yaml`。

## 产品

- 名称：**Chatobuild Converge**
- 状态：**design-baseline**
- 首个宿主：**dsh**
- 目标：`CVG-PROD-01` 降低复杂项目产生正确且可验证变化所需的人类注意力。；`CVG-PROD-02` 让设计经验成为下一个项目可实例化的工作流，而不是一次性文档。；`CVG-PROD-03` 在证据不足时阻止完成声明，在副作用不确定时阻止盲重试。

## 质量 Profiles

- **S**：安全、协议、事务、恢复、证据、发布核心
- **A**：领域逻辑、adapter、包写入、workflow executor
- **U**：UI、文案、交互
- **T**：测试、fixture、构建工具

## 工作流

- **evidence-first-feature v1**：从需求/未知到一个有独立证据的最小变化；质量 A
- **open-source-release v1**：复用 Handoff 已验证的仓库/CI/供应链/公开发布流程；质量 S
- **dsh-runtime-integration v1**：在 DSH 隔离 profile 中从只读能力探针逐步进入受控执行；质量 S

## Capability

- `filesystem.read`：read；验证：path-containment-and-read-test
- `filesystem.write`：irreversible；验证：sandbox-policy-and-rollback
- `process.run`：external-effect；验证：timeout-cancel-and-output-bound
- `session.observe`：read；验证：source-of-truth-and-cold-read
- `session.create`：irreversible；验证：identity-conflict-seed-rollback-restart
- `session.message`：external-effect；验证：request-id-durable-outcome
- `approval.request`：gate；验证：scope-digest-expiry
- `artifact.publish`：irreversible；验证：reproducible-build-readback

## Gates

- **DESIGN_BASELINE_ACCEPTANCE**（human）：contract-valid, risk-register-valid, work-plan-valid
- **TECHNICAL_VERIFICATION**（technical）：quality-report, independent-verifier, artifact-hashes
- **REAL_DOGFOOD**（human）：artifact-verified, reviewer-checklist
- **PUBLIC_RELEASE**（human）：reproducible-build, sbom, cold-install, public-evidence

## Traceability

- `CVG-PROD-01` → evidence-first-feature → S → pending
- `CVG-PROD-02` → all → A → pending
- `CVG-QUALITY-01` → all → S → pending
- `CVG-EXEC-01` → evidence-first-feature → A → pending
- `CVG-EVID-01` → all → S → pending
- `CVG-REC-01` → dsh-runtime-integration → S → pending
- `CVG-DSH-01` → dsh-runtime-integration → S → partial-t0
