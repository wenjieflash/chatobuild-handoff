# DSH 会话交接 — 统一错误码 v1

> **状态**：规范性协议草案，覆盖 [DESIGN.md](../../docs/DESIGN.md) §8 全部错误并补齐自动化路径所需错误
> **适用面**：Host Remote 错误信封、Client 阻断/警告、CLI 退出码、locale 文案、公开 fixtures
> **日期**：2026-12-08
> **关联**：[remote.md](./remote.md) §2.4、[checkpoint.md](./checkpoint.md)、[renderer.md](./renderer.md)、[source-fingerprint.md](./source-fingerprint.md)

本文中 **MUST**、**MUST NOT**、**SHOULD**、**MAY** 为规范性用语。错误码是稳定 API：已发布的码 MUST NOT 改义、改拼写或复用；语义变化必须新增码。

---

## 1. 错误信封

```json
{
  "code": "SUMMARY_OUTCOME_UNKNOWN",
  "message": "摘要结果无法确认，可能需要重新生成并产生重复模型费用。",
  "details": {
    "summaryAttemptId": "9e8d7c6b-5a4f-4e3d-8c2b-1a0f9e8d7c6b",
    "lastPersistedArtifact": null
  },
  "retryable": true,
  "retryClass": "same-attempt",
  "costRisk": "duplicate-model",
  "surface": "blocker"
}
```

| 字段         | 类型    | 规定                                                                                            |
| ------------ | ------- | ----------------------------------------------------------------------------------------------- |
| `code`       | string  | 本文件 §5 的 SCREAMING_SNAKE 码；单值、稳定、可被机器分支                                       |
| `message`    | string  | 已本地化、已脱敏；≤ 500 字符；不得含原始 provider 错误、原始提示、绝对私有路径、凭据            |
| `details`    | object  | 按 §6 白名单；只允许机器可读标量/小型数组；缺失字段用 `null`，不得用字符串占位                  |
| `retryable`  | boolean | **派生只读字段**：`retryClass != "none"`。不得表达“可以自动重试”                                |
| `retryClass` | string  | `none` / `same-attempt` / `new-attempt` / `only-recover` / `after-action`；主按钮的唯一派生输入 |
| `costRisk`   | string  | `none` / `model` / `duplicate-model` / `unknown`                                                |
| `surface`    | string  | `blocker` / `warning` / `rpc-error` / `terminal`                                                |

### 1.1 `surface` 语义

| 值          | 含义                                   | UI 处理                     | CLI 处理                 |
| ----------- | -------------------------------------- | --------------------------- | ------------------------ |
| `blocker`   | 用户可采取动作解除，当前事务仍可继续   | 显示阻断原因与安全的下一步  | 非零退出，打印安全下一步 |
| `warning`   | 不阻断操作，但必须展示的风险           | 常驻提示或确认对话框内提示  | 继续执行，stderr 提示    |
| `rpc-error` | 调用未被接纳，未产生副作用或结果不可用 | 不推进阶段，提供刷新/重试   | 非零退出                 |
| `terminal`  | 该事务/该包在该上下文中已失败          | 停止自动流程，提供恢复/放弃 | 非零退出                 |

### 1.2 分类不变量

1. 一个码在默认上下文只有一个主 `surface`；允许已声明的受控双面（见 §4.3 `SOURCE_ADVANCED`）。
2. `retryClass != "none"` MUST NOT 被实现为自动重试；结果不明的 create/prompt/summary 只能经 `recover` 核对。`retryable` 是派生字段，不得与 `retryClass` 冲突。
3. `costRisk` 只描述**重试/继续**可能带来的成本，不描述首次操作成本；首次成本由 `PrepareApproval.cost` 表达。
4. 任何 `terminal` 错误都不得删除包、Session、检查点或幂等记录。
5. 错误码不得携带“模型输出原文”；结构化校验失败只暴露错误类别、字段路径与计数。
6. 面向用户的 `message` 由 locale key 渲染；`code`、`details`、`retryable`、`costRisk`、`surface` 与 locale 无关。

---

## 2. CLI 退出码

CLI 与命令入口使用固定退出码；`--json` 时同时向 stdout 打印一个信封对象，向 stderr 打印人类文本。退出码按**首个**阻断错误归类，同一调用存在多个错误时按 §3 优先级选择。

| exitCode | 含义                                        |
| -------: | ------------------------------------------- |
|      `0` | 成功（含 `status` 的 `notModified`）        |
|      `1` | 未分类内部错误；SHOULD NOT 出现，出现即缺陷 |
|      `2` | 用法/schema/参数错误（非协议状态）          |
|     `20` | 来源状态阻断（可就地解除）                  |
|     `21` | 包/审核阻断                                 |
|     `22` | 策略/权限阻断                               |
|     `23` | 冲突/租约/身份/幂等阻断                     |
|     `24` | 可重试的瞬态失败                            |
|     `25` | 需要恢复或结果不明                          |
|     `26` | 终态失败                                    |
|     `27` | 用户取消                                    |
|     `28` | 平台/版本不支持                             |

规则：

- CLI MUST NOT 用 `0` 表示“已创建但未就绪”；Continue 未达到 `CONTINUATION_READY` 时 MUST 返回 `25`。
- 斜杠命令入口 MUST 打印 `code` 与安全下一步；不得打印原始异常栈。
- `27` 只能由用户显式取消或 SIGINT 触发；不得把超时映射为取消。

---

## 3. 判定优先级

一次调用观测到多个错误时，按以下顺序选择对外主错误（其余进入 `warnings` 或日志）：

1. 传输/版本/平台：`REMOTE_UNAVAILABLE`、`PLATFORM_UNSUPPORTED`、`JOURNAL_VERSION_UNSUPPORTED`
2. 授权与身份：`IDEMPOTENCY_CONFLICT`、`LEASE_ACTIVE`、`LEASE_LOST`
3. 来源状态：`SESSION_LOG_UNREADABLE`、`SOURCE_SUBAGENT`、`SOURCE_EMPTY`、`SOURCE_BUSY`、`SOURCE_PENDING_INPUT`、`SOURCE_CWD_MISMATCH`、`SOURCE_ADVANCED`
4. 包与审核：`PACKAGE_MISSING`、`PACKAGE_INVALID`、`PACKAGE_CONFLICT`、`PACKAGE_HASH_MISMATCH`、`PACKAGE_TOO_LARGE`、`RETENTION_LIMIT_EXCEEDED`、`REVIEW_STALE`
5. 策略与权限：`POLICY_UNSUPPORTED`、`POLICY_ESCALATION`、`CHILD_POLICY_MISMATCH`、`SANDBOX_DENIED`
6. 模型与证据：`REDACTION_FAILED`、`SUMMARY_CAPACITY_UNAVAILABLE`、`SUMMARY_TIMEOUT`、`SUMMARY_OUTCOME_UNKNOWN`、`SUMMARY_SCHEMA_INVALID`、`EVIDENCE_INVALID`、`TRUST_VIOLATION`
7. 子会话与提示：`CHILD_IDENTITY_AMBIGUOUS`、`CHECKPOINT_MISSED`、`WORKSPACE_ATTACH_FAILED`、`PROMPT_OUTCOME_UNKNOWN`
8. 用户与内部：`USER_CANCELLED`、`JOURNAL_WRITE_FAILED`

但 `surface: warning` 的错误不得取代任何 `blocker`/`terminal`。

---

## 4. 错误码总表

`retryClass` 列含义：

- `none`：不允许重试；
- `same-attempt`：仅允许同一 `attemptId` + 同一摘要的有界重投；
- `new-attempt`：必须新的人工确认/新摘要；
- `only-recover`：只能通过 `recover` 核对或经用户确认的恢复动作；
- `after-action`：用户先解除外部状态后才可重试。

`retryable` = `retryClass != "none"`，是只读派生值；两者冲突时以 `retryClass` 为准并拒绝该信封。

### 4.1 来源与就绪

| code                     | 含义                                    | 操作                                         | surface                   | retryClass   | costRisk | exit | locale key                             |
| ------------------------ | --------------------------------------- | -------------------------------------------- | ------------------------- | ------------ | -------: | ---: | -------------------------------------- |
| `SOURCE_BUSY`            | 来源 Agent 正忙（运行中/驱动/维护占用） | preview, prepare, continue                   | blocker                   | after-action |     none |   20 | `handoff.error.source_busy`            |
| `SOURCE_PENDING_INPUT`   | 存在待处理 inbox/question/approval      | preview, prepare, continue                   | blocker                   | after-action |     none |   20 | `handoff.error.source_pending_input`   |
| `SOURCE_ADVANCED`        | 来源指纹在授权线性化点前变化            | prepare, continue, recover；授权后为 warning | blocker（授权后 warning） | new-attempt  |     none |   20 | `handoff.error.source_advanced`        |
| `SOURCE_EMPTY`           | 来源无可用模型可见消息面                | preview, prepare                             | blocker                   | none         |     none |   20 | `handoff.error.source_empty`           |
| `SOURCE_SUBAGENT`        | 来源是 subagent Session                 | preview, prepare, continue                   | blocker                   | none         |     none |   20 | `handoff.error.source_subagent`        |
| `SOURCE_CWD_MISMATCH`    | 规范化 cwd 与 Workspace 根/策略不一致   | preview, prepare, continue                   | blocker                   | none         |     none |   20 | `handoff.error.source_cwd_mismatch`    |
| `SESSION_LOG_UNREADABLE` | Session 日志缺失/损坏/未知 schema       | preview, prepare, recover, status            | terminal                  | none         |     none |   26 | `handoff.error.session_log_unreadable` |

### 4.2 包与审核

| code                       | 含义                                 | 操作                                   | surface | retryClass  | costRisk | exit | locale key                               |
| -------------------------- | ------------------------------------ | -------------------------------------- | ------- | ----------- | -------: | ---: | ---------------------------------------- |
| `PACKAGE_INVALID`          | 包 schema/产物/提交标记非法          | prepare, continue, status              | blocker | new-attempt |     none |   21 | `handoff.error.package_invalid`          |
| `PACKAGE_CONFLICT`         | 部分写入/重复提交/目标目录冲突       | prepare, recover                       | blocker | none        |     none |   21 | `handoff.error.package_conflict`         |
| `PACKAGE_HASH_MISMATCH`    | 重算哈希与已审核/已提交哈希不符      | continue, recover, markOpened          | blocker | none        |     none |   21 | `handoff.error.package_hash_mismatch`    |
| `PACKAGE_MISSING`          | 包目录/`COMMITTED.json`/必需产物缺失 | continue, recover, status              | blocker | none        |     none |   21 | `handoff.error.package_missing`          |
| `PACKAGE_TOO_LARGE`        | 包体积或产物数超过协议上限           | prepare, continue                      | blocker | none        |     none |   21 | `handoff.error.package_too_large`        |
| `RETENTION_LIMIT_EXCEEDED` | journal 达保留上限，需显式清理       | prepare, continue                      | blocker | none        |     none |   21 | `handoff.error.retention_limit_exceeded` |
| `REVIEW_STALE`             | 批准对象摘要与当前重算值不一致       | prepare, continue, recover, markOpened | blocker | new-attempt |     none |   21 | `handoff.error.review_stale`             |

### 4.3 策略与权限

| code                    | 含义                               | 操作                       | surface | retryClass | costRisk | exit | locale key                            |
| ----------------------- | ---------------------------------- | -------------------------- | ------- | ---------- | -------: | ---: | ------------------------------------- |
| `POLICY_UNSUPPORTED`    | custom/Auto/未知修订/不可复制预设  | preview, prepare, continue | blocker | none       |     none |   22 | `handoff.error.policy_unsupported`    |
| `POLICY_ESCALATION`     | 子会话 sandbox/approval 宽于父会话 | continue, recover          | blocker | none       |     none |   22 | `handoff.error.policy_escalation`     |
| `CHILD_POLICY_MISMATCH` | 应用后子会话有效策略与预期不符     | continue, recover          | blocker | none       |     none |   22 | `handoff.error.child_policy_mismatch` |
| `SANDBOX_DENIED`        | 沙箱/路径包含检查拒绝写入          | prepare, continue          | blocker | none       |     none |   22 | `handoff.error.sandbox_denied`        |

### 4.4 事务、租约与幂等

| code                       | 含义                              | 操作              | surface   | retryClass   | costRisk | exit | locale key                               |
| -------------------------- | --------------------------------- | ----------------- | --------- | ------------ | -------: | ---: | ---------------------------------------- |
| `LEASE_ACTIVE`             | 其他 Host 实例/操作持有有效租约   | 全部变更          | blocker   | after-action |     none |   23 | `handoff.error.lease_active`             |
| `LEASE_LOST`               | 本操作租约/fencing 已失效         | 全部变更          | blocker   | only-recover |     none |   23 | `handoff.error.lease_lost`               |
| `IDEMPOTENCY_CONFLICT`     | 同 attempt id 绑定了不同参数摘要  | 全部变更          | rpc-error | none         |     none |   23 | `handoff.error.idempotency_conflict`     |
| `CHILD_IDENTITY_AMBIGUOUS` | 子会话 id/血缘/所有权无法唯一确认 | continue, recover | blocker   | only-recover |     none |   23 | `handoff.error.child_identity_ambiguous` |

### 4.5 传输、日志与平台

| code                          | 含义                                  | 操作           | surface   | retryClass   | costRisk | exit | locale key                                  |
| ----------------------------- | ------------------------------------- | -------------- | --------- | ------------ | -------: | ---: | ------------------------------------------- |
| `REMOTE_UNAVAILABLE`          | Remote 不可达、超时、流中断           | 全部           | rpc-error | same-attempt |     none |   24 | `handoff.error.remote_unavailable`          |
| `JOURNAL_WRITE_FAILED`        | journal/KV 写入失败，无副作用提交     | 全部变更       | rpc-error | same-attempt |     none |   24 | `handoff.error.journal_write_failed`        |
| `WORKSPACE_ATTACH_FAILED`     | 子会话附加 Workspace/重读成员关系失败 | continue       | rpc-error | only-recover |     none |   24 | `handoff.error.workspace_attach_failed`     |
| `JOURNAL_VERSION_UNSUPPORTED` | journal/schema 版本未知               | 全部持久化操作 | terminal  | none         |     none |   26 | `handoff.error.journal_version_unsupported` |
| `PLATFORM_UNSUPPORTED`        | OS/架构/DSH 版本不在受支持矩阵        | 全部           | terminal  | none         |     none |   28 | `handoff.error.platform_unsupported`        |

### 4.6 模型、证据与脱敏

| code                           | 含义                                                | 操作                     | surface  | retryClass   |        costRisk | exit | locale key                                   |
| ------------------------------ | --------------------------------------------------- | ------------------------ | -------- | ------------ | --------------: | ---: | -------------------------------------------- |
| `SUMMARY_CAPACITY_UNAVAILABLE` | 无法满足最小输入/输出预算，或容量未知且保守上限不足 | preview, prepare         | blocker  | none         |            none |   26 | `handoff.error.summary_capacity_unavailable` |
| `SUMMARY_TIMEOUT`              | 摘要调用超时，可能已分发                            | prepare                  | blocker  | only-recover | duplicate-model |   25 | `handoff.error.summary_timeout`              |
| `SUMMARY_OUTCOME_UNKNOWN`      | 摘要可能已分发但无持久化结果                        | prepare, recover, status | blocker  | only-recover | duplicate-model |   25 | `handoff.error.summary_outcome_unknown`      |
| `SUMMARY_SCHEMA_INVALID`       | 模型输出无法安全解析/超过修正预算                   | prepare                  | terminal | new-attempt  | duplicate-model |   26 | `handoff.error.summary_schema_invalid`       |
| `EVIDENCE_INVALID`             | ref/seq/quote/hash/信任校验失败                     | prepare                  | terminal | new-attempt  | duplicate-model |   26 | `handoff.error.evidence_invalid`             |
| `TRUST_VIOLATION`              | 声明类型/取代关系/权威边界被违反                    | prepare, continue        | terminal | none         |            none |   26 | `handoff.error.trust_violation`              |
| `REDACTION_FAILED`             | 脱敏扫描器缺失/版本不符/命中策略失败                | prepare, continue        | terminal | none         |            none |   26 | `handoff.error.redaction_failed`             |

### 4.7 检查点、提示与用户

| code                     | 含义                           | 操作                      | surface  | retryClass   |        costRisk | exit | locale key                             |
| ------------------------ | ------------------------------ | ------------------------- | -------- | ------------ | --------------: | ---: | -------------------------------------- |
| `CHECKPOINT_MISSED`      | 预期检查点缺失/摘要不符/未提交 | continue, recover, status | blocker  | only-recover |            none |   25 | `handoff.error.checkpoint_missed`      |
| `PROMPT_OUTCOME_UNKNOWN` | 提示是否被受理无法确认         | continue, recover         | blocker  | only-recover |            none |   25 | `handoff.error.prompt_outcome_unknown` |
| `USER_CANCELLED`         | 用户显式取消/放弃              | 全部变更                  | terminal | new-attempt  | duplicate-model |   27 | `handoff.error.user_cancelled`         |

**合计 37 个码**：DESIGN §8 全部 22 个 + 本协议新增 15 个（`REDACTION_FAILED`、`IDEMPOTENCY_CONFLICT`、`SOURCE_CWD_MISMATCH`、`SOURCE_SUBAGENT`、`SOURCE_EMPTY`、`PACKAGE_MISSING`、`LEASE_LOST`、`JOURNAL_WRITE_FAILED`、`WORKSPACE_ATTACH_FAILED`、`SUMMARY_TIMEOUT`、`PLATFORM_UNSUPPORTED`、`SESSION_LOG_UNREADABLE`、`REVIEW_STALE`、`PACKAGE_TOO_LARGE`、`RETENTION_LIMIT_EXCEEDED`）。

### 4.8 DESIGN 原因短名映射

DESIGN 正文使用 kebab-case 原因名；对外只使用 SCREAMING_SNAKE 码：

| DESIGN 原因名                  | 协议码                         |
| ------------------------------ | ------------------------------ |
| `source-advanced`              | `SOURCE_ADVANCED`              |
| `summary-outcome-unknown`      | `SUMMARY_OUTCOME_UNKNOWN`      |
| `summary-capacity-unavailable` | `SUMMARY_CAPACITY_UNAVAILABLE` |
| `child-outcome-unknown`        | `CHILD_IDENTITY_AMBIGUOUS`     |
| `prompt-outcome-unknown`       | `PROMPT_OUTCOME_UNKNOWN`       |
| `checkpoint-missed`            | `CHECKPOINT_MISSED`            |
| `package-conflict`             | `PACKAGE_CONFLICT`             |

---

## 5. 文案与 locale

- locale key 固定为 `handoff.error.<lower_snake_code>`，例如 `handoff.error.source_busy`；文件为 `locale/en.json`、`locale/zh.json`。
- 每个 key 的 en/zh 值 MUST 同时存在；缺失键在构建期失败，不得运行时回退到码本身。
- `message` 允许插值 `details` 中的安全字段（名称、计数、相对路径），MUST NOT 插入原始模型文本。
- 文案 MUST 回答三件事：发生了什么（安全描述）、当前权威状态、安全的下一步。
- 涉及成本的文案 MUST 明确“可能产生重复模型费用”。
- `SOURCE_ADVANCED` 在授权后作为 warning 时，文案 MUST 改用“父会话已独立前进，属于并发工作”，不得复用阻断文案。

示例（非规范性）：

```json
{
  "handoff.error.source_busy": {
    "en": "The source session is still running. Wait for it to become idle, then run Preview again.",
    "zh": "来源会话仍在运行。请等待其空闲后重新执行 Preview。"
  },
  "handoff.error.summary_outcome_unknown": {
    "en": "The summary may already have been sent. Re-running it can cost another model call.",
    "zh": "摘要可能已经分发。重新生成可能再次产生模型费用。"
  }
}
```

---

## 6. `details` 白名单

`details` MUST 只包含下列键；未知键被拒收。所有字符串值 MUST 已脱敏；路径仅允许 Workspace 相对 POSIX 路径。

| code                           | 允许字段                                                                                            |
| ------------------------------ | --------------------------------------------------------------------------------------------------- |
| `SOURCE_BUSY`                  | `busyKind`（`turn`/`driver`/`maintenance`/`unknown`）、`lastCompletedTurnId`（可空）                |
| `SOURCE_PENDING_INPUT`         | `nextTurn`、`nextStep`、`questions`、`approvals`（均为计数）                                        |
| `SOURCE_ADVANCED`              | `expectedFingerprint`、`observedFingerprint`、`changedComponents`（枚举数组）、`authorized`（布尔） |
| `SOURCE_EMPTY`                 | `messageCount`                                                                                      |
| `SOURCE_SUBAGENT`              | `parentSessionRefHash`（哈希，不暴露原始 id）                                                       |
| `SOURCE_CWD_MISMATCH`          | `cwdMode`、`cwdDisplay`（`.`, 相对或 `outside-workspace`）、`workspaceRootDisplay`                  |
| `SESSION_LOG_UNREADABLE`       | `reason`（`missing`/`corrupt`/`unknown-schema`/`io`）、`sessionRefHash`                             |
| `PACKAGE_INVALID`              | `artifact`、`reason`、`expectedSha256`、`observedSha256`                                            |
| `PACKAGE_CONFLICT`             | `packageDir`、`conflictingArtifacts`、`reason`                                                      |
| `PACKAGE_HASH_MISMATCH`        | `expected`、`observed`、`source`（`review`/`commit`）                                               |
| `PACKAGE_MISSING`              | `packageDir`、`missingArtifacts`                                                                    |
| `PACKAGE_TOO_LARGE`            | `sizeBytes`、`limitBytes`、`artifactCount`                                                          |
| `RETENTION_LIMIT_EXCEEDED`     | `retainedCount`、`limit`                                                                            |
| `REVIEW_STALE`                 | `expectedDigest`、`observedDigest`、`changedFields`                                                 |
| `POLICY_UNSUPPORTED`           | `sandboxMode`、`approval`、`presetKind`、`reason`                                                   |
| `POLICY_ESCALATION`            | `parentSandbox`、`childSandbox`、`parentApproval`、`childApproval`、`ordering`                      |
| `CHILD_POLICY_MISMATCH`        | `expected`、`observed`、`field`                                                                     |
| `SANDBOX_DENIED`               | `mode`、`operation`、`pathRel`、`reason`                                                            |
| `LEASE_ACTIVE`                 | `hostInstanceId`、`operation`、`attemptId`、`expiresAt`                                             |
| `LEASE_LOST`                   | `fencingToken`、`observedToken`、`operation`                                                        |
| `IDEMPOTENCY_CONFLICT`         | `operation`、`attemptId`、`expectedDigest`、`receivedDigest`                                        |
| `CHILD_IDENTITY_AMBIGUOUS`     | `expectedChildSessionId`、`observedChildSessionIds`、`reason`                                       |
| `REMOTE_UNAVAILABLE`           | `reason`、`retryAfterMs`（可空）                                                                    |
| `JOURNAL_WRITE_FAILED`         | `stage`、`attempt`、`reason`                                                                        |
| `WORKSPACE_ATTACH_FAILED`      | `childSessionId`、`workspaceRef`（哈希或稳定别名）、`reason`                                        |
| `JOURNAL_VERSION_UNSUPPORTED`  | `foundVersion`、`supportedVersions`、`journalRef`                                                   |
| `PLATFORM_UNSUPPORTED`         | `platform`、`arch`、`dshVersion`、`supported`                                                       |
| `SUMMARY_CAPACITY_UNAVAILABLE` | `contextWindow`、`inputBudget`、`minimumInputTokens`、`outputBudget`                                |
| `SUMMARY_TIMEOUT`              | `timeoutMs`、`elapsedMs`、`dispatched`（必须 `true`）                                               |
| `SUMMARY_OUTCOME_UNKNOWN`      | `summaryAttemptId`、`lastPersistedArtifact`、`dispatchedAt`（可空）                                 |
| `SUMMARY_SCHEMA_INVALID`       | `errorClass`、`path`、`correctionsUsed`、`maxCorrections`                                           |
| `EVIDENCE_INVALID`             | `claimRef`、`evidenceRefHash`、`reason`、`correctionsUsed`                                          |
| `TRUST_VIOLATION`              | `ruleId`、`claimRef`                                                                                |
| `REDACTION_FAILED`             | `scannerVersion`、`stage`、`findingCount`、`reason`                                                 |
| `CHECKPOINT_MISSED`            | `handoffId`、`expectedMessageId`、`promptRequestId`、`reason`                                       |
| `PROMPT_OUTCOME_UNKNOWN`       | `promptRequestId`、`lastObservedState`                                                              |
| `USER_CANCELLED`               | `operation`、`stageAtCancel`                                                                        |

禁止进入 `details` 的内容：

- 原始 prompt、原始模型输出、原始工具输出、原始 provider 错误体；
- 绝对路径、用户名、主机名、profile 路径；
- 凭据、token、canary 字符串；
- 未脱敏的 Session id（必要时用 SHA-256 截断哈希）；
- 堆栈跟踪。

---

## 7. 与 Remote 的映射

| 场景                     | 返回形态                                                       |
| ------------------------ | -------------------------------------------------------------- |
| `preview` 发现阻断       | `ReadinessView.readiness = "blocked"` + `blockers[]`；RPC 成功 |
| `status` 发现阻断        | `TransactionView.blockers[]`；RPC 成功                         |
| 变更操作在副作用前被拒   | RPC 错误信封，`surface` 按本表                                 |
| 变更已产生 intent 后失败 | `TransactionView.failure` + `stage = "FAILED"`（或恢复视图）   |
| 幂等冲突                 | RPC 错误 `IDEMPOTENCY_CONFLICT`                                |
| 视图内警告               | `ReadinessView.warnings[]` / `TransactionView.warnings[]`      |

操作名映射：线上 `markOpened` 对应 journal / 摘要 operation `mark-opened`；`prepare`、`continue`、`recover`、`abandon` 在两处拼写相同。

---

## 8. 与 journal / schema 的映射

`journal.schema.json` 的 `errorCode` 枚举已包含本文件全部 37 个码，且 `lastError.code` 与 `attempts[].errorCode` 使用同一枚举。新增错误码必须先更新本表、journal schema、类型和 fixtures，再修改实现；不得先在实现中写入未知码。

`SCHEMA_INVALID` 是 JSON/canonicalization 层的泛称：在包边界统一映射为 `PACKAGE_INVALID`，在模型输出边界映射为 `SUMMARY_SCHEMA_INVALID`，不新增第三个对外码。`RETENTION_LIMIT_EXCEEDED` 取代此前临时使用 `LEASE_ACTIVE.details.reason="retention-limit"` 的做法。

---

## 9. 与 DESIGN 的差异

1. DESIGN §8 已对齐为 37 个码；本协议新增 15 个，均已在上文标明来源与语义。
2. DESIGN §8 使用 kebab-case 原因短名，未定义错误信封、`surface`、`retryable`、`costRisk` 或 `details` 白名单；本文件将其收敛为唯一对外契约。
3. CLI 退出码在 DESIGN/EXECUTION_PLAN 中均未定义；本文件首次固定。
4. DESIGN §8 未定义 locale key；本文件与 EXECUTION_PLAN §1 的 `locale/en.json`、`locale/zh.json` 对齐。
5. `REDACTION_FAILED` 与 `PLATFORM_UNSUPPORTED` 在 DESIGN 中有等价语义（“脱敏失败阻断发布”“仅 macOS”），但未成为稳定码；本文件补齐。
