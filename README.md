# Chatobuild Handoff

可信、不可变、可人工审核的会话交接包，以及 DSH 的续接适配器。

> **状态**：本地 P0/Q0 脚手架；Q0 质量门禁已通过，GitHub Actions Node 22/24 均通过；未安装、未发布、无远程仓库。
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
packages/handoff-core/  核心包（Q0 仅有版本骨架）
docs/               产品契约、Work Order、追溯矩阵
quality/            Tier 配置与 waiver
scripts/            质量门禁、报告与 selftest
CODE_QUALITY.md     代码质量契约
```

## 本地开发

要求 Node `22.x` 或 `24.x`（当前依赖的架构检查器不支持 Node 25）与 pnpm `11.28.5`。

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

Schema 校验需要仓库内的实现或开发依赖；P1 将提供 `validate-protocol`，在此之前使用测试环境的 JSON Schema 2020-12 校验器。

## 安全边界

- 包哈希只证明完整性与一致性，**不证明真实性或脱敏彻底**；
- 未知协议 major、未知枚举、未知 journal 版本均失败关闭；
- 自动 Continue 必须基于 `L1-source-verified` 包；
- 导入/发布包按潜在敏感数据处理，不自动提交或上传。

## 不包含

- npm 发布、skills.sh 索引、DSH 市场索引；
- DSH profile 安装或自动导航；
- 真实对话记录或私有凭据。

这些需要后续独立门禁（G3/G5）和明确授权。
