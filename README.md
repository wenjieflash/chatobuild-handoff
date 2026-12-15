# Chatobuild Handoff

可信、不可变、可人工审核的会话交接包，以及 DSH 的续接适配器。

> **状态**：Portable v0.1.0 RC 已公开；P1 Portable core 与 P2 离线 Skill 已完成，G2P 5/5 通过；GitHub Actions Node 22/24 均通过。**尚未发布 npm、skills.sh 或 DSH 插件。**
> **License**：Apache-2.0（见 [LICENSE](./LICENSE)）

## 目标

1. **Portable Handoff Package**：任何 agent 或人都能生成、校验和读取带证据的交接包；
2. **DSH Automation Adapter**：在人工明确批准后，创建受权限约束的续接会话并证明其可恢复；
3. 不自动切换聊天，不在后台评分，不扩大父会话权限。

## 文档

完整实现权威文档索引见 [docs/README.md](docs/README.md)。

## 当前产物

```text
protocol/v1/        协议规范与 JSON Schema
test-vectors/       合成固定向量与离线校验器
packages/handoff-core/  Portable core：校验、规范化、脱敏、渲染、不可变包
docs/               产品契约、Work Order、追溯矩阵与验证记录
skills/handoff-package/  自包含离线 Skill（author / validate）
quality/            Tier 配置与 waiver
scripts/            质量门禁、报告与 selftest
CODE_QUALITY.md     代码质量契约
```

## 快速开始

```bash
pnpm install --frozen-lockfile
pnpm skill:build
node build/skill/handoff-package/bin/handoff-package.mjs author \
  --content skills/handoff-package/examples/content.json \
  --evidence skills/handoff-package/examples/evidence.json \
  --manifest skills/handoff-package/examples/manifest.json \
  --out /tmp/my-handoff
node build/skill/handoff-package/bin/handoff-package.mjs validate /tmp/my-handoff
pnpm release:dry-run
```

## 本地开发

要求 Node `22.x` 或 `24.x`（当前依赖的架构检查器不支持 Node 25）与 pnpm `11.28.5`。

**未验证环境**（已声明但未实测；按宪法 A2，未验证项必须展示给读者）：

- Linux / Windows：未在 CI 之外实际运行过
- Node `25.x`：依赖的架构检查器不支持，预期失败
- pnpm ≠ `11.28.5`：锁文件与本机版本绑定，未验证其他版本

已验证：macOS 26 · Node `22.x` / `24.x`。环境矩阵最后验证日 2026-12-13，有效期 180 天。

```bash
pnpm install --frozen-lockfile
pnpm test
pnpm quality
pnpm quality:selftest
```

`pnpm quality` 不应产生任何错误；`quality:selftest` 会故意构造复杂函数、空 catch、未处理 Promise、重复代码、循环依赖和过期 waiver，并断言每种违规都被拒绝。

## 验证协议向量

无需第三方依赖：

```bash
python3 test-vectors/verify_canonical.py
python3 test-vectors/source-fingerprint/verify.py
```

`pnpm quality` 会执行 schema 校验；`pnpm validate:schemas` 可直接验证 21 个 schema 向量和 3 个 canonical manifest。

## 安全边界

- 包哈希只证明完整性与一致性，**不证明真实性或脱敏彻底**；
- 未知协议 major、未知枚举、未知 journal 版本均失败关闭；
- 自动 Continue 必须基于 `L1-source-verified` 包；
- 导入/发布包按潜在敏感数据处理，不自动提交或上传。

## 卸载 / 清理

本仓库不从 npm 安装（`private: true`，未发布），因此"卸载"即清理本地安装与产物：

```bash
pnpm store prune                     # 清理 pnpm 全局 store 中不再被引用的包
rm -rf node_modules coverage build reports .handoff   # 清理本仓库产物
```

DSH 适配器若已安装到某个 profile，按该 profile 的安装记录移除；本仓库不写入用户级状态，
不注册全局命令，不在 `~` 下留下配置。

## 当前不包含

- npm 发布、skills.sh 索引、DSH 市场索引；
- DSH profile 安装或自动导航；
- 真实对话记录或私有凭据。

Portable v0.1.0 RC 只发布源码、离线 Skill、协议和可验证 release 产物；这些后续能力需要 G4P/G5 独立授权。
