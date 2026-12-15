## [0.1.18] - 2026-12-14

### 变更

**声明块身份位置（对齐 law v0.12.0）**

本仓库是 4 个包的工作区（`dsh-handoff` / `dsh-probe` / `dsh-skill-handoff` / `handoff-core`），
插件包不在根。law 的 check-block 现在从 `PROJECT.yaml#distribution` 读三处位置，
所以本块声明：

```yaml
distribution:
  packageJson: packages/dsh-handoff/package.json
  cordisPatch: packages/dsh-handoff/cordis.patch.yml
  skillManifest: skills/chatobuild-handoff/skill.yaml
  entry: packages/dsh-handoff/index.js
```

- 新增 `skills/chatobuild-handoff/{skill.yaml, SKILL.md}`（此前只有内容包 `handoff-package`，
  没有与块 id 一致的技能清单）
- 版本统一到 0.1.18（此前 PROJECT.yaml 0.1.0 ≠ 插件包 0.1.18）

### 验证

law 的 check-block **9/9 通过**，其中 B9「插件入口真能加载」注册出 3 个 tools
（handoff_preview / handoff_prepare / handoff_review）。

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
