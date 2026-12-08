# S0 审查记录

> **阶段**：S0
> **日期**：2026-12-08
> **结论**：passed（协议可冻结；产品/UX/运维初稿待 G0 定稿）
> **审查方式**：两轮只读独立审查 + 主代理修复 + 机械校验

## 1. 审查范围

- `DESIGN.md` v3.2
- `EXECUTION_PLAN.md` v2.2
- `protocol/v1/**`
- `test-vectors/**`
- `PRODUCT_CONTRACT.md`
- `UX_SPEC.md`
- `OPERATIONS.md`
- `CODE_QUALITY.md`
- `docs/work-orders/S0.md`
- `docs/TRACEABILITY.md`

## 2. 发现与关闭

### 协议/实现阻断

| ID    | 发现                                 | 关闭方式                                                                     |
| ----- | ------------------------------------ | ---------------------------------------------------------------------------- |
| P-B1  | 脱敏只有版本号，无规则               | 新增 `protocol/v1/redaction.md`，固定类别、scanner、findings、失败关闭与测试 |
| P-B2  | renderer 缺 en 固定文案              | 增加 §11.4 逐字节 locale 文案表                                              |
| P-B3  | 空正文占位两种读法                   | §3.1/§5 改为“body 空且无声明/子节才占位”                                     |
| P-B4  | claim 在 supersession 中计数冲突     | 明确 original bullet 计 1、replacement pair 文本不计、自身 section 计 1      |
| P-B5  | 截断引文与 quoteSha256 冲突          | 截断围栏只校验 id/前缀/标记；未截断才校验完整哈希；quote 不再删行尾空格      |
| P-B6  | `shortHandoffId` 未定义              | 定义为 handoffId 前 8 位 hex；同秒冲突换新 id，连续 3 次失败关闭             |
| P-B7  | manifest/committed/journal 向量不足  | 补齐每 schema 2 合法 + 2 非法（journal 3 合法 + 2 非法）                     |
| P-H1  | promptDigest 状态要求冲突            | journal 条件统一为 `CONTINUE_AUTHORIZED` 起非空                              |
| P-H2  | REVIEW_STALE vs IDEMPOTENCY_CONFLICT | remote 明确重算顺序与二选一错误                                              |
| P-H3  | retention 错误码过期说明             | 统一 `RETENTION_LIMIT_EXCEEDED`，删除 LEASE_ACTIVE 映射                      |
| P-H4  | checkpointMessageId 格式两说         | 统一 `hcp_` + 32 hex，schema pattern                                         |
| P-H5  | 语言 fallback/createdAt 两说         | 统一 Hant→en、其他 zh→zh-CN；createdAt 原样渲染                              |
| P-H6  | DSH profile 不可判定                 | DSH 扩展 + L1 即 dsh/v1；fingerprintProfile 可省略                           |
| P-H7  | 依赖列表未持久化                     | 额外依赖必须落为 file-observation，依赖集从 claims 复原                      |
| P-H8  | 绝对 cwd 是否可进包两说              | 扩展禁绝对 cwd，只允许 opaque id/摘要                                        |
| P-H9  | canonical 向量描述符非合规           | 标注为 preimage，不作为 source descriptor 模板                               |
| P-H10 | TRACEABILITY 状态过期                | 更新真实剩余项                                                               |

### 产品/运维阻断

| ID   | 发现                           | 关闭方式                                                              |
| ---- | ------------------------------ | --------------------------------------------------------------------- |
| O-B1 | `retryable` 类型/策略冲突      | 新增 `retryClass` 五值枚举；`retryable` 为派生只读                    |
| O-B2 | 语言回退三处冲突               | renderer/checkpoint/UX 统一映射                                       |
| O-B3 | UX 少 1 个错误码               | UX 改为 37 码并补 `RETENTION_LIMIT_EXCEEDED` 文案/动作                |
| O-B4 | VG-P 含需 Prepare 的 G-2       | G-2 移入 VG-A，标注 D1/T3 后执行                                      |
| O-B5 | Portable 被要求发 npm/插件 tgz | OPERATIONS §0.1 改为 Portable 不发 npm；§4.4 拆 A/B 证据集            |
| O-B6 | S0 冻结时点循环                | S0 通过审查形成候选；G0 后标记 frozen                                 |
| O-H1 | PM-2 分母不存在                | 拆 PM-2a/2b，逐例判定并补失败动作列                                   |
| O-H2 | 审计独立性规则自相矛盾         | 增加 `audit: degraded, internal-only` 结论                            |
| O-H3 | 多窗口无主按钮/只读动作冲突    | INV-01/14 区分写动作与只读刷新；remote 补 actions id/kind/actionOwner |
| O-H4 | a11y 缺测试                    | 补 T-A11Y-5/6 与手工 2.4.11/3.2.6/3.3.7/3.3.8                         |
| O-H5 | 100 样本/季度记录阻塞首发      | 改为 v0.2 起统计、首发后 90 天建立记录                                |
| O-H6 | OPERATIONS Q0 脚本超预算       | 发布脚本归 R3，Q0 只做质量工具                                        |
| O-H7 | 指标/ID 追溯悬空               | 注册 HND-UX/QUAL/OPS，更新 TRACEABILITY                               |
| O-H8 | P2 要求 provenance/SBOM        | provenance/SBOM 移至 R1/R3，P2 只做 lockfile/secret/tag/归档          |

## 3. 机械证据

- Ajv 2020 编译通过：content/evidence/manifest/committed/journal。
- Schema 向量：21/21 符合 expect（content 4、evidence 4、manifest 4、committed 4、journal 5）。
- canonical manifest 向量：3/3 逐字节与固定哈希一致。
- source fingerprint 向量：2/2 通过 `test-vectors/source-fingerprint/verify.py`。
- 错误码：errors 表 37 == journal `errorCode` 37；无缺无多。
- JSON 文件全部可解析；协议 Markdown 代码围栏成对。

## 4. 未关闭但不阻塞 S0

- `renderer`/`checkpoint` golden 字节与对抗夹具：P1 实现时生成，规范已冻结。
- 无内置 validator：P1 必须交付 `validate-protocol`；S0 使用临时 Ajv/`verify.py`。
- 细粒度需求 ID → 测试文件映射：P0 扩展。
- `OPERATIONS.md` 的完整 V1 门禁脚本：R3 实现；P2 只需 §3/§4.3/§4.4-A。

## 5. 最终门禁余项关闭

第二轮只读门禁发现 5 条 high，已全部关闭：

- journal `valid-03` 的 `SUMMARY_TIMEOUT` 改为 `only-recover`，与 errors 表一致；
- `WORKSPACE_ATTACH_FAILED` 统一 `rpc-error / only-recover`，派生表补行；
- OPERATIONS 冻结措辞改为 S0 候选、G0 后 frozen；
- OPERATIONS §13 范围限定 Automated v1，Portable 只执行 §3/§4.3/§4.4-A/§6.5/§8；TRACEABILITY `HND-REL-*` 改为 R1–R3；
- renderer claim 截断明确适用字段、无空格硬截断、内联/独立行两种标记。

最终机械校验：21 个 schema 向量 0 失败；source fingerprint 2/2；JSON 可解析；文档围栏成对。

## 6. 结论

S0 协议规范可冻结；产品/UX/运维初稿可进入 G0 定稿。P0/Q0 可以在 G0 授权后启动。执行 P1 前只允许修改 Work Order 明确列出的文件，并重新跑本记录中的机械校验。
