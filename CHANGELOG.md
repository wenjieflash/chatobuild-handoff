# Changelog

本文件记录对外可见的变更。格式遵循 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/)；
版本遵循 [Semantic Versioning](https://semver.org/lang/zh-CN/)。

当前为 **0.1.x Portable RC**：0.x 阶段**未承诺向后兼容**，破坏性变更可能出现在 minor 版本中。

## [未发布]

### 变更

- 移除文档与配置中的本机绝对路径（4 份协议/向量 README、vendor 副本、`workflow.yaml` 的仓库路径），
  改为通用占位与相对路径——这些文件对外可见，不应泄漏本机目录结构。
- 新增本 CHANGELOG。

## [0.1.0] - 2026-12-13

### 新增

- `protocol/v1`：交接包协议规范与 JSON Schema。
- `test-vectors`：合成固定向量与离线校验器（`verify_canonical.py`、`source-fingerprint/verify.py`）。
- `packages/handoff-core`：Portable core（校验、规范化、脱敏、渲染、不可变包）。
- `skills/handoff-package`：自包含离线 Skill（author / validate）。
- `packages/dsh-handoff`：DSH 续接适配器（人工批准后创建受权限约束的会话）。

### 说明

- 本版本仅发布源码、离线 Skill、协议与可验证 release 产物；
  npm 发布、skills.sh 索引、DSH 市场索引与 DSH profile 安装**均未授权**。
