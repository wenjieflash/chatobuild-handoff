# DSH 会话交接 — Host Remote 协议 v1

> **状态**：规范性协议草案，与 [DESIGN.md](../../docs/DESIGN.md) §3.3 / §5.3 / §7 对齐，并复用 [canonicalization.md](./canonicalization.md) 与 [journal.schema.json](./journal.schema.json)
> **适用面**：DSH 插件自有 Host Remote 服务、Client 卡片、CLI 命令入口
> **日期**：2026-12-08
> **依赖**：[errors.md](./errors.md)、[checkpoint.md](./checkpoint.md)、[renderer.md](./renderer.md)、[source-fingerprint.md](./source-fingerprint.md)
> **T0 关系**：Typert Remote 的注册、schema 生成、Principal 解析与 stream 能力仍由 DESIGN §2.2 探针最终确定；本文固定的是**逻辑契约**，任何 T0 结果不得改变操作语义，只能改变传输拼写。

本文中 **MUST**、**MUST NOT**、**SHOULD**、**MAY** 为规范性用语。

---

## 1. 范围与不变量

Remote 是唯一的事务通道：Client 发送显式用户意图，Host 校验来源、策略、包与幂等键，并返回唯一权威视图。Remote 不实现业务判断，也不允许 Client 重建 Session 状态。

以下不变量优先于任何字段细节：

1. 每次变更 MUST 以来源 Agent（`sourceSessionId`）作为显式资源，由 Host 解析并授权；Client 不得指定宿主任意路径、Session 或权限。
2. 每次变更 MUST 携带操作级 `attemptId`；幂等键为 `(handoffId, operation, attemptId)`（journal 每个 `handoffId` 一条记录）。
3. 每次变更 MUST 携带 `approvalDigest`，把同一次人工确认绑定到不可变参数；相同键 + 相同摘要返回原结果，相同键 + 不同摘要 MUST 被拒绝（`IDEMPOTENCY_CONFLICT`）。
4. 任何视图字段都不是“已持久化”的证明；权威事实按 DESIGN §3.2 读取。
5. 只读操作（`preview` / `status` / `watch`）MUST NOT 创建事务、写包、创建 Session 或发提示；它们只能返回观测结果。
6. Client 的任何 React effect MUST NOT 自主调用变更操作；调用只能由用户点击或用户显式提交命令触发。
7. 视图中的阻断项是**数据**，不是传输错误。变更操作在产生副作用之前被拒绝时，才使用 RPC 错误信封。

---

## 2. 编码与通用类型

### 2.1 传输约定

| 项       | 规定                                                                                                                               |
| -------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| 编码     | UTF-8，无 BOM                                                                                                                      |
| 结构     | JSON（RFC 8259），对象字段名区分大小写                                                                                             |
| 规范化   | 摘要输入使用 RFC 8785（JCS）；协议正文不要求字段排序；不做 Unicode NFC/NFD 折叠（[canonicalization.md](./canonicalization.md) §3） |
| 时间     | RFC 3339 UTC，字面量以 `Z` 结尾，允许秒级或 1–9 位小数，例如 `2026-12-08T15:44:53Z`；禁止数字偏移                                  |
| 时长     | 整数毫秒                                                                                                                           |
| 哈希展示 | `sha256:` + 64 位小写十六进制；不接受截断、大写或无前缀                                                                            |
| 匿名引用 | 不得在视图中返回绝对私有路径、原始 provider 错误、原始提示或凭据                                                                   |
| 未知字段 | Host MUST 拒绝未知的顶层请求字段；可选字段以本文列出者为限                                                                         |
| 版本     | 本文描述 `formatVersion = 1`；未知主版本 MUST 失败关闭                                                                             |

### 2.2 `AttemptId`

```ts
type AttemptId = string; // RFC 4122 UUIDv4，小写带连字符，36 字符
```

规则：

- 由 Client 生成并持久化；同一次人工确认的跨重试、多窗口投递复用同一个值。
- 每个操作使用独立字段名：`previewAttemptId` / `prepareAttemptId` / `continueAttemptId` / `recoverAttemptId` / `abandonAttemptId` / `openAttemptId`。
- 一个 `attemptId` MUST NOT 跨操作或跨 `handoffId` 复用；跨用会因摘要不同得到 `IDEMPOTENCY_CONFLICT`，或因 journal 找不到记录而失败关闭。
- 斜杠命令入口以 `commandId` 为人工确认单位：同一 `commandId` 重试复用同一 `attemptId`，新的命令调用生成新的 `attemptId`，因此不承诺跨命令 exactly-once。
- Client SHOULD 为未决确认保留 `attemptId` 至少 24 小时；Host 的 journal 保留策略见 §8 与 [README.md](./README.md) §7.2。

### 2.3 `approvalDigest`

严格使用 [canonicalization.md](./canonicalization.md) §6.3 的 canonical object：

```json
{
  "domain": "chatobuild.handoff.approval/v1",
  "operation": "prepare",
  "attemptId": "5a7e9c10-2b3d-4f6a-9c8e-1d4b6a2f8e70",
  "handoffId": "1d2f3a4b-5c6d-4e7f-8a9b-0c1d2e3f4a5b",
  "packageHash": null,
  "params": { "sourceSessionId": "6f1c2a44-7f4e-4a4a-9a4e-2f6f0b7d9c11" }
}
```

```text
approvalDigest = H( UTF8(JCS(object)) )
```

示例省略了 `params` 的其余字段；对 `prepare` 的完整集合见 §6.1。

规定：

1. `operation` MUST 使用 journal 枚举：`prepare`、`continue`、`recover`、`abandon`、`mark-opened`。注意线上操作名是 `markOpened`，绑定摘要时 MUST 写作 `mark-opened`。
2. `packageHash` 在 `prepare` 阶段为 `null`；其他操作 MUST 为已审核包的 `packageHash`。
3. `attemptId` **进入**摘要（与 canonicalization 一致）；因此“同 attempt id + 同摘要”是同一确认，“同 attempt id + 不同摘要”一定是不同参数或不同操作。
4. `params` 是该操作的全部不可变参数，字段集合由 §6 固定；MUST 使用严格 schema（`additionalProperties: false`）。
5. `params` MUST NOT 包含时间戳、随机数、UI 文案、窗口 id、locale、重试计数；这些不参与摘要，也不得影响幂等判断。
6. 摘要 MUST 由 Host 基于**重新计算**的 canonical object 校验；Client 送来的摘要只作为比对值。
7. 摘要不匹配 MUST 返回 `REVIEW_STALE`（`surface: blocker`），且 MUST NOT 产生任何副作用。
8. **判定顺序**：Host 先从当前权威状态重算 approval。Client 送来的 digest ≠ 重算值 → `REVIEW_STALE`；重算值 ≠ 同一 attemptId 的 journal 既有 digest → `IDEMPOTENCY_CONFLICT`。两者不得同时返回；前者表示“审核已过期”，后者表示“同一个确认被换成了不同参数”。
9. `approvalDigest` 是参数绑定摘要，不是签名、不是身份凭证，也不证明用户本人同意。

### 2.4 错误信封

所有错误（RPC 错误与视图内失败项）统一使用：

```json
{
  "code": "SOURCE_BUSY",
  "message": "父会话正在运行，无法准备交接。",
  "details": { "busyKind": "turn" },
  "retryable": true,
  "retryClass": "after-action",
  "costRisk": "none",
  "surface": "blocker"
}
```

| 字段         | 类型    | 规定                                                                                                 |
| ------------ | ------- | ---------------------------------------------------------------------------------------------------- |
| `code`       | string  | [errors.md](./errors.md) 中的 SCREAMING_SNAKE 码；MUST 存在                                          |
| `message`    | string  | 已本地化、已脱敏的人类可读文本；不得包含原始 provider 错误或原始提示；长度 ≤ 500 字符                |
| `details`    | object  | 机器可读、按 code 白名单的字段；不得为字符串或数组；缺省为 `{}`                                      |
| `retryable`  | boolean | 派生只读字段：`retryClass != "none"`；不得与 `retryClass` 冲突                                       |
| `retryClass` | string  | `none` / `same-attempt` / `new-attempt` / `only-recover` / `after-action`；Client 主按钮唯一派生输入 |
| `costRisk`   | string  | `none` / `model` / `duplicate-model` / `unknown`                                                     |
| `surface`    | string  | `blocker` / `warning` / `rpc-error` / `terminal`                                                     |

`costRisk` 语义：

- `none`：重试不触发模型调用，也不产生新外部副作用；
- `model`：该操作本身会调用模型（一次）；
- `duplicate-model`：上一步模型结果可能已分发但未知，重试可能产生**重复模型费用**；
- `unknown`：无法判定（例如跨 provider 路由不可用）。

### 2.5 调用结果形态

| 形态                          | 何时使用                                                                                                 |
| ----------------------------- | -------------------------------------------------------------------------------------------------------- |
| 视图直接返回                  | 成功；只读操作被阻断；变更操作已被接纳并在超时内完成                                                     |
| 视图 + `inProgress: true`     | 变更操作已被接纳但未在调用窗口内完成；Client MUST 通过 `status` 或 `watch` 继续观察，MUST NOT 因超时重发 |
| RPC 错误信封                  | 授权失败、schema 非法、版本不支持、幂等冲突、传输不可用，或变更操作在**任何副作用之前**被拒绝            |
| 视图内 `failure` / `blockers` | 已产生 intent 或已提交阶段的领域失败；由视图承载，保证 Client 能渲染“最近提交的权威状态”                 |

RPC 错误 MUST NOT 被用于表达“预览显示不可准备”；那属于 `ReadinessView.blockers`。

---

## 3. 操作总览

| 操作         | 线上名       | 摘要 operation |       变更 |                  LLM |       包写入 | 子会话/提示 | 主要返回                          |
| ------------ | ------------ | -------------- | ---------: | -------------------: | -----------: | ----------: | --------------------------------- |
| `preview`    | `preview`    | 无             |         否 |                   否 |           否 |          否 | `ReadinessView`                   |
| `prepare`    | `prepare`    | `prepare`      |         是 | 是（每次新尝试一次） |           是 |          否 | `TransactionView`                 |
| `continue`   | `continue`   | `continue`     |         是 |       子会话正常工作 | 仅子 Session |          是 | `TransactionView`                 |
| `status`     | `status`     | 无             |         否 |                   否 |           否 |    只读观察 | `TransactionView` / `notModified` |
| `recover`    | `recover`    | `recover`      |         是 |       仅显式重建摘要 |   仅恢复写入 |      仅核对 | `TransactionView`                 |
| `abandon`    | `abandon`    | `abandon`      |         是 |       尽可能中止摘要 |  仅墓碑/日志 |      不新建 | `TransactionView`                 |
| `markOpened` | `markOpened` | `mark-opened`  | 是（回执） |                   否 |           否 |          否 | `TransactionView`                 |
| `watch`      | `watch`      | 无             |         否 |                   否 |           否 |          否 | 事件流（可选）                    |

T0 若证明 `watch` 不受支持，Host MUST 在 `ReadinessView.capabilities.watch` 返回 `false`，Client 回退到显式刷新（§9.3）；其他操作不得因 `watch` 缺失而缩小。

---

## 4. 操作请求与响应

所有请求的公共字段：

| 字段              | 类型   | 必填 | 说明                                                                                              |
| ----------------- | ------ | ---: | ------------------------------------------------------------------------------------------------- |
| `sourceSessionId` | string |   是 | 来源 Session 的本地 id；Host 解析为调用方有权访问的 Agent 资源                                    |
| `client`          | object |   否 | `{ "windowId": string, "locale": string }`；仅用于展示与并发提示，**不进入任何摘要**，Host 可忽略 |

### 4.1 `preview`

```json
{
  "sourceSessionId": "6f1c2a44-7f4e-4a4a-9a4e-2f6f0b7d9c11",
  "previewAttemptId": "0b9f3a2e-4c1d-4e8a-8b6f-5d2c7a1e9f30",
  "client": { "windowId": "w-1", "locale": "zh-CN" }
}
```

响应：`ReadinessView`（§5）。只读、无副作用、可在任何状态下调用；不受支持的状态以 `readiness: "blocked" | "unsupported"` 与 `blockers` 表达。

Host MUST：

1. 读取当前来源快照、投影、inbox、pending question/approval、策略与模型；
2. 计算 `source.fingerprint` 与 `dependencyDigest`（见 [source-fingerprint.md](./source-fingerprint.md)）；
3. 返回确定性包骨架与 Prepare 预算；MUST NOT 调用摘要模型，MUST NOT 写入包或 journal；
4. 在 `previewAttemptId` 相同且来源未变化时 MAY 返回缓存视图，但 MUST 在来源语义变化后重新计算。

### 4.2 `prepare`

```json
{
  "sourceSessionId": "6f1c2a44-7f4e-4a4a-9a4e-2f6f0b7d9c11",
  "prepareAttemptId": "5a7e9c10-2b3d-4f6a-9c8e-1d4b6a2f8e70",
  "approval": {
    "approvalVersion": 1,
    "sourceSessionId": "6f1c2a44-7f4e-4a4a-9a4e-2f6f0b7d9c11",
    "handoffId": "1d2f3a4b-5c6d-4e7f-8a9b-0c1d2e3f4a5b",
    "summaryAttemptId": "9e8d7c6b-5a4f-4e3d-8c2b-1a0f9e8d7c6b",
    "provider": "route-id",
    "model": "model-id",
    "routeId": "route-id",
    "inputTokensEstimated": 18342,
    "inputBudget": 60000,
    "outputBudget": 4096,
    "timeoutMs": 180000,
    "redactionPolicyVersion": 1,
    "sourceFingerprint": {
      "algorithm": "jcs-sha256-v1",
      "value": "sha256:..."
    },
    "fingerprintProfile": "chatobuild.handoff.source.dsh/v1",
    "dependencyDigest": "sha256:...",
    "asOfSeq": 1234,
    "handoffDir": "docs/handoff",
    "packageDir": "docs/handoff/20261208T154453Z-handoff-1d2f3a4b",
    "cost": {
      "risk": "model",
      "estimatedInputTokens": 18342,
      "estimatedOutputTokens": 4096,
      "externalRecipient": { "provider": "route-id", "model": "model-id" }
    }
  },
  "approvalDigest": "sha256:..."
}
```

响应：`TransactionView`。成功时 `stage` MUST 至少为 `PREPARED`，且视图 `package.packageHash` 非空。失败时按 §2.5 返回；`stage` 停在最后提交阶段。

Host MUST：

1. 校验 `approvalDigest`；不匹配 `REVIEW_STALE`，无副作用；
2. 若来源已有非终态事务，MUST 加入/返回该事务，MUST NOT 新建 `handoffId`；
3. 重新检查就绪、新鲜度、写入策略与 Abandon 墓碑；
4. 在模型分发前持久化 Prepare 意图与全部稳定 id；仅当来源指纹与已批准值一致才分发；
5. 超时/中断不得回显原始模型输出；结果不明时返回 `SUMMARY_OUTCOME_UNKNOWN` 或恢复视图。

### 4.3 `continue`

```json
{
  "sourceSessionId": "6f1c2a44-7f4e-4a4a-9a4e-2f6f0b7d9c11",
  "handoffId": "1d2f3a4b-5c6d-4e7f-8a9b-0c1d2e3f4a5b",
  "packageHash": "sha256:...",
  "continueAttemptId": "b1c2d3e4-f5a6-4b7c-8d9e-0f1a2b3c4d5e",
  "approvalDigest": "sha256:..."
}
```

响应：`TransactionView`。成功达到 `CONTINUATION_READY` 当且仅当：

- 已审核 `packageHash` 与包文件一致且 `COMMITTED.json` 有效；
- 来源新鲜度在 `CONTINUE_AUTHORIZED` 之前未变化；
- 检查点已提交且 `checkpointDigest` 匹配；
- `CONTINUE_AUTHORIZED` 已持久化（含 `promptDigest`）；
- 精确预期 `promptRequestId` 的受理证据存在。

`packageHash` 不匹配 MUST 返回 `PACKAGE_HASH_MISMATCH` 或 `REVIEW_STALE`，且 MUST NOT 创建子会话或提示。

### 4.4 `status`

请求：

```json
{
  "sourceSessionId": "6f1c2a44-7f4e-4a4a-9a4e-2f6f0b7d9c11",
  "handoffId": "1d2f3a4b-5c6d-4e7f-8a9b-0c1d2e3f4a5b",
  "knownRevision": 12,
  "refresh": false
}
```

| 字段            | 必填 | 说明                                             |
| --------------- | ---: | ------------------------------------------------ |
| `handoffId`     |   否 | 省略时返回该来源的当前事务（见下）               |
| `knownRevision` |   否 | Client 已渲染的 `TransactionView.revision`       |
| `refresh`       |   否 | 显式刷新；`true` 时 Host MUST 绕过 revision 短路 |

响应二选一：

```json
{
  "notModified": true,
  "revision": 12,
  "handoffId": "1d2f3a4b-5c6d-4e7f-8a9b-0c1d2e3f4a5b"
}
```

或 `TransactionView`。

`status` 规则：

- 纯只读；MUST NOT 创建 attempt、MUST NOT 推进阶段、MUST NOT 触发模型；
- 省略 `handoffId`：若存在非终态事务则返回它；否则返回最近一个终态事务；完全没有事务时返回 `stage: "NONE"` 的空视图；
- 若 Host 观测到多个非终态事务（违反 DESIGN §3.4），MUST 在视图中通过 `otherActiveHandoffIds` 披露，并 MUST NOT 自行选择其一执行变更；
- `knownRevision` 与当前一致且 `refresh` 为 `false` 时 MAY 返回 `notModified`；带 `refresh: true` 时 MUST 返回完整视图。

### 4.5 `recover`

```json
{
  "sourceSessionId": "6f1c2a44-7f4e-4a4a-9a4e-2f6f0b7d9c11",
  "handoffId": "1d2f3a4b-5c6d-4e7f-8a9b-0c1d2e3f4a5b",
  "recoverAttemptId": "c2d3e4f5-a6b7-4c8d-9e0f-1a2b3c4d5e6f",
  "approvalDigest": "sha256:...",
  "recovery": {
    "approvalVersion": 1,
    "decision": "regenerate-summary",
    "expectedIdentity": {
      "packageHash": "sha256:...",
      "childSessionId": "a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d",
      "checkpointDigest": "sha256:...",
      "promptRequestId": "a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d"
    },
    "newSummaryAttemptId": "d3e4f5a6-b7c8-4d9e-8f0a-1b2c3d4e5f70"
  }
}
```

`recovery.decision` 取值：

| 值                   | 含义                                                | 成本                                   |
| -------------------- | --------------------------------------------------- | -------------------------------------- |
| `reconcile`          | 仅核对权威状态，不重新调用模型、不重建身份          | `none`                                 |
| `regenerate-summary` | 用户明确确认重新生成摘要                            | `duplicate-model`                      |
| `retry-prompt`       | 固定 `promptRequestId` 已被证明从未分发，仅发送一次 | `none`（子会话正常工作不计入摘要成本） |

规则：

- `recover` MUST NOT 盲目重试任何结果不明的 create/prompt/summary；
- `regenerate-summary` MUST 要求新的 `newSummaryAttemptId`，并与旧尝试区分；
- 身份不明时 MUST 返回 `CHILD_IDENTITY_AMBIGUOUS`，且不创建第二个子会话；
- 包缺失/哈希错误时 MUST 阻断，且不得在同一 `packageHash` 下重建包。

### 4.6 `abandon`

```json
{
  "sourceSessionId": "6f1c2a44-7f4e-4a4a-9a4e-2f6f0b7d9c11",
  "handoffId": "1d2f3a4b-5c6d-4e7f-8a9b-0c1d2e3f4a5b",
  "abandonAttemptId": "e4f5a6b7-c8d9-4e0f-9a1b-2c3d4e5f6a7b",
  "approvalDigest": "sha256:...",
  "reasonCode": "user-cancelled"
}
```

规则：

- Abandon MUST 先持久化 `ABANDON_REQUESTED` 与 fencing 计数递增，**不等待**长操作互斥锁，然后尽可能中止进行中的摘要；
- 已经开始的外部调用可能完成；其结果 MUST 被核对/披露后才进入最终 `ABANDONED`；
- Abandon 不删除包、不删除 Session、不隐式取消已受理的子会话；
- `reasonCode` 为受限枚举：`user-cancelled` / `superseded` / `policy-changed` / `maintenance`。

### 4.7 `markOpened`

```json
{
  "sourceSessionId": "6f1c2a44-7f4e-4a4a-9a4e-2f6f0b7d9c11",
  "handoffId": "1d2f3a4b-5c6d-4e7f-8a9b-0c1d2e3f4a5b",
  "childSessionId": "a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d",
  "openAttemptId": "f5a6b7c8-d9e0-4f1a-8b2c-3d4e5f6a7b8c",
  "approvalDigest": "sha256:..."
}
```

规则：

- 仅在用户点击 Open 之后调用；Host MUST 验证 `childSessionId` 属于该 `handoffId`，MUST NOT 因 ack 而创建 Session 或发提示；
- 重试 ack MUST 只返回既有回执；`stage` 已为 `OPENED` 时返回同一结果；
- ack 失败时 UI 可能已导航；状态仍为 `CONTINUATION_READY`，不得伪造 `OPENED`。

### 4.8 `watch`（可选）

```json
{
  "sourceSessionId": "6f1c2a44-7f4e-4a4a-9a4e-2f6f0b7d9c11",
  "handoffId": "1d2f3a4b-5c6d-4e7f-8a9b-0c1d2e3f4a5b",
  "sinceRevision": 12
}
```

流帧：

```json
{
  "formatVersion": 1,
  "type": "snapshot",
  "handoffId": "1d2f3a4b-5c6d-4e7f-8a9b-0c1d2e3f4a5b",
  "revision": 12,
  "emittedAt": "2026-12-08T15:44:53Z",
  "view": { "view": "transaction", "revision": 12 }
}
```

`type` 取值：`snapshot`（首帧，必带完整视图）、`transaction`（增量，必带完整视图）、`heartbeat`（无视图）、`closed`（带 `reason`）。

规则见 §9。

---

## 5. `ReadinessView`

```json
{
  "formatVersion": 1,
  "view": "readiness",
  "sourceSessionId": "6f1c2a44-7f4e-4a4a-9a4e-2f6f0b7d9c11",
  "previewAttemptId": "0b9f3a2e-4c1d-4e8a-8b6f-5d2c7a1e9f30",
  "evaluatedAt": "2026-12-08T15:44:53Z",
  "revision": 3,
  "readiness": "ready",
  "blockers": [],
  "warnings": [],
  "capabilities": { "watch": true, "remoteMutations": true },
  "source": {
    "sessionKind": "normal",
    "surface": {
      "asOfSeq": 1234,
      "messageCount": 42,
      "estimatedTokens": 18342,
      "contextWindow": 200000,
      "pressure": 0.34
    },
    "cwd": { "mode": "workspace-root", "display": "." },
    "model": {
      "provider": "route-id",
      "model": "model-id",
      "routeId": "route-id"
    },
    "agentPreset": { "id": "preset-id", "revision": "rev-7" },
    "permission": {
      "sandboxMode": "workspace-write",
      "approval": "never",
      "readOnly": false,
      "preset": { "id": "preset-id", "revision": "rev-3" }
    },
    "goal": { "present": true },
    "todos": { "count": 5, "open": 2 },
    "plan": { "present": false },
    "inbox": { "nextTurn": 0, "nextStep": 0 },
    "pending": { "questions": 0, "approvals": 0 },
    "git": { "commit": "0123abcd", "dirty": true }
  },
  "fingerprint": {
    "algorithm": "jcs-sha256-v1",
    "profile": "chatobuild.handoff.source.dsh/v1",
    "value": "sha256:...",
    "dependencyDigest": "sha256:...",
    "asOfSeq": 1234,
    "computedAt": "2026-12-08T15:44:53Z"
  },
  "prepare": {
    "supported": true,
    "provider": "route-id",
    "model": "model-id",
    "inputTokensEstimated": 18342,
    "inputBudget": 60000,
    "outputBudget": 4096,
    "safetyTokens": 4096,
    "timeoutMs": 180000,
    "costRisk": "model",
    "handoffDir": "docs/handoff",
    "proposedPackageDir": "docs/handoff/20261208T154453Z-handoff-1d2f3a4b",
    "redactionPolicyVersion": 1,
    "approval": {
      "approvalVersion": 1,
      "sourceSessionId": "6f1c2a44-7f4e-4a4a-9a4e-2f6f0b7d9c11",
      "handoffId": "1d2f3a4b-5c6d-4e7f-8a9b-0c1d2e3f4a5b",
      "summaryAttemptId": "9e8d7c6b-5a4f-4e3d-8c2b-1a0f9e8d7c6b",
      "provider": "route-id",
      "model": "model-id",
      "routeId": "route-id",
      "inputTokensEstimated": 18342,
      "inputBudget": 60000,
      "outputBudget": 4096,
      "timeoutMs": 180000,
      "redactionPolicyVersion": 1,
      "sourceFingerprint": {
        "algorithm": "jcs-sha256-v1",
        "value": "sha256:..."
      },
      "fingerprintProfile": "chatobuild.handoff.source.dsh/v1",
      "dependencyDigest": "sha256:...",
      "asOfSeq": 1234,
      "handoffDir": "docs/handoff",
      "packageDir": "docs/handoff/20261208T154453Z-handoff-1d2f3a4b",
      "cost": {
        "risk": "model",
        "estimatedInputTokens": 18342,
        "estimatedOutputTokens": 4096,
        "externalRecipient": { "provider": "route-id", "model": "model-id" }
      }
    },
    "approvalDigest": "sha256:..."
  },
  "activeTransaction": null,
  "actions": [
    {
      "id": "prepare",
      "enabled": true,
      "requiresApproval": true,
      "costRisk": "model"
    },
    {
      "id": "continue",
      "enabled": false,
      "requiresApproval": true,
      "costRisk": "none"
    }
  ]
}
```

字段规定：

| 字段                      | 类型   | 规定                                                                                                                                                                                                            |
| ------------------------- | ------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `readiness`               | string | `ready` / `blocked` / `unsupported`；`ready` 仅表示 Prepare 可行，不表示 Continue 可行                                                                                                                          |
| `blockers`                | array  | 阻止**下一操作**的错误信封；按严重度与稳定顺序排列，最多 8 项                                                                                                                                                   |
| `warnings`                | array  | 不阻止操作但必须展示的风险；最多 8 项                                                                                                                                                                           |
| `capabilities`            | object | `watch` 与 `remoteMutations` 能力位；缺失能力必须显式 `false`，不得静默降级                                                                                                                                     |
| `source.surface.pressure` | number | 最近请求的上下文压力显示值（0–1）；不触发完整 `measure()`                                                                                                                                                       |
| `source.cwd.mode`         | string | `workspace-root` / `workspace-subdir` / `outside-workspace` / `ambiguous`；v1 仅 `workspace-root` 可 Prepare/Continue                                                                                           |
| `source.pending`          | object | 待处理 question/approval 数量；>0 时 MUST 为 blocker                                                                                                                                                            |
| `fingerprint.algorithm`   | string | 固定 `jcs-sha256-v1`                                                                                                                                                                                            |
| `fingerprint.profile`     | string | DSH 为 `chatobuild.handoff.source.dsh/v1`，L0 为 `chatobuild.handoff.source.l0/v1`                                                                                                                              |
| `fingerprint.value`       | string | manifest `source.fingerprint.value` 的同一值                                                                                                                                                                    |
| `prepare.approval`        | object | Host 计算的候选批准对象；Client 展示后原样回传；不得由 Client 自行构造                                                                                                                                          |
| `prepare.approvalDigest`  | string | 按 §2.3 计算；Client 回传后 Host 重算比对                                                                                                                                                                       |
| `actions`                 | array  | 可执行动作；`id ∈ {preview, prepare, continue, recover, abandon, open, refresh}`，`kind ∈ {read, write}`，`enabled: false` 必须与 `blockers` 一致。`open` 是本地导航动作，Host 只提供可用性；`refresh` 是只读。 |

`ReadinessView` MUST NOT 包含：绝对私有路径、原始对话文本、原始 provider 错误、完整包内容、Session 日志片段。

---

## 6. 批准对象与摘要参数

`approval` 字段与 `params` 的映射：对 `prepare`，Client 回传整个 `PrepareApproval`；Host 取 §6.1 的字段作为 `params`（不含 `approvalVersion`，它属于 schema 版本而不是业务参数）。对 `continue` / `recover` / `abandon` / `markOpened`，Client 只回传 `approvalDigest`，Host 从当前权威状态重建 `params` 并重算。

### 6.1 `PrepareApproval` / `prepare.params`

覆盖字段（全部进入 §2.3 的 `params`）：

| 字段                                         | 说明                                                        |
| -------------------------------------------- | ----------------------------------------------------------- |
| `sourceSessionId`                            | 来源资源                                                    |
| `handoffId`                                  | 本次事务 id（canonical object 顶层字段；`params` 内不重复） |
| `summaryAttemptId`                           | 本次模型尝试                                                |
| `provider` / `model` / `routeId`             | 实际接收方与路由                                            |
| `inputTokensEstimated`                       | 估算输入                                                    |
| `inputBudget` / `outputBudget` / `timeoutMs` | 预算与超时                                                  |
| `redactionPolicyVersion`                     | 脱敏策略版本                                                |
| `sourceFingerprint`                          | `{algorithm, value}`                                        |
| `fingerprintProfile`                         | 来源描述符 profile                                          |
| `dependencyDigest`                           | 依赖文件摘要                                                |
| `asOfSeq`                                    | 捕获游标                                                    |
| `handoffDir` / `packageDir`                  | 包根与目标目录（相对 workspace）                            |
| `cost`                                       | `risk`、估算 token、`externalRecipient`                     |

排除字段：`prepareAttemptId`（已在 canonical object 顶层 `attemptId`）、`approvalDigest`、`client`、展示文本、Host 本地时间、重试次数、`approvalVersion`。

### 6.2 `ContinueApproval` / `continue.params`

```json
{
  "sourceSessionId": "6f1c2a44-7f4e-4a4a-9a4e-2f6f0b7d9c11",
  "manifestSha256": "sha256:...",
  "sourceFingerprint": { "algorithm": "jcs-sha256-v1", "value": "sha256:..." },
  "dependencyDigest": "sha256:...",
  "asOfSeq": 1234,
  "childSessionId": "a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d",
  "promptRequestId": "a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d",
  "checkpointMessageId": "hcp_5f2c9a1b2c3d4e5f5f2c9a1b2c3d4e5f",
  "checkpointDigest": "sha256:...",
  "promptDigest": "sha256:...",
  "workspace": { "cwdDisplay": ".", "attachMode": "attach" },
  "model": { "provider": "route-id", "model": "model-id" },
  "agentPreset": { "id": "preset-id", "revision": "rev-7" },
  "permission": {
    "sandboxMode": "workspace-write",
    "approval": "never",
    "readOnly": false,
    "preset": { "id": "preset-id", "revision": "rev-3" }
  }
}
```

canonical object 顶层：`handoffId`、`packageHash`。排除：`continueAttemptId`、`approvalDigest`、展示用本地化字符串、审核时间、Client 窗口、Host 观测到的 seq（`observedChildSeq` 等）。

### 6.3 `RecoveryApproval` / `recover.params`

覆盖字段：`sourceSessionId`、`decision`、`expectedIdentity.{packageHash,childSessionId,checkpointDigest,promptRequestId}`、`newSummaryAttemptId`（仅 `regenerate-summary` 时必须存在）。canonical object 顶层：`handoffId`、`packageHash`（当前包）。排除 `recoverAttemptId`、`approvalDigest`。

### 6.4 `AbandonApproval` / `abandon.params`

覆盖字段：`sourceSessionId`、`reasonCode`。canonical object 顶层：`handoffId`、`packageHash`（若包尚未提交则为 `null`）。

### 6.5 `OpenApproval` / `mark-opened.params`

覆盖字段：`sourceSessionId`、`childSessionId`。canonical object 顶层：`handoffId`、`packageHash`。

> DESIGN §3.3 的函数签名对 `abandon` 与 `markOpened` 只列出 attempt id，但同节正文要求“每次变更都要求……操作 attempt id 加不可变参数摘要”。canonicalization.md §6.3 已把 `abandon`、`mark-opened` 纳入 operation 枚举，因此本协议要求二者也携带 `approvalDigest`。

---

## 7. `TransactionView`

```json
{
  "formatVersion": 1,
  "view": "transaction",
  "sourceSessionId": "6f1c2a44-7f4e-4a4a-9a4e-2f6f0b7d9c11",
  "handoffId": "1d2f3a4b-5c6d-4e7f-8a9b-0c1d2e3f4a5b",
  "stage": "PREPARED",
  "revision": 12,
  "updatedAt": "2026-12-08T15:44:53Z",
  "inProgress": false,
  "terminal": false,
  "lastCommittedStage": "PREPARED",
  "blockers": [],
  "warnings": [],
  "failure": null,
  "recovery": null,
  "otherActiveHandoffIds": [],
  "package": {
    "present": true,
    "packageHash": "sha256:...",
    "manifestSha256": "sha256:...",
    "packageDir": "docs/handoff/20261208T154453Z-handoff-1d2f3a4b",
    "committedAt": "2026-12-08T15:44:53Z",
    "reviewState": "current",
    "reviewedPackageHash": "sha256:...",
    "sizeBytes": 48213,
    "artifactCount": 3
  },
  "source": {
    "fingerprint": { "algorithm": "jcs-sha256-v1", "value": "sha256:..." },
    "dependencyDigest": "sha256:...",
    "asOfSeq": 1234,
    "fresh": true,
    "advanced": false
  },
  "summary": {
    "mode": "model-assisted",
    "provider": "route-id",
    "model": "model-id",
    "attemptId": "9e8d7c6b-5a4f-4e3d-8c2b-1a0f9e8d7c6b",
    "inputTokensEstimated": 18342,
    "outcome": "succeeded",
    "correctionsUsed": 0
  },
  "child": {
    "sessionId": "a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d",
    "exists": null,
    "visibleInWorkspace": false,
    "parentSessionId": "6f1c2a44-7f4e-4a4a-9a4e-2f6f0b7d9c11",
    "cwdDisplay": ".",
    "ownership": "unknown",
    "model": { "provider": "route-id", "model": "model-id" },
    "agentPreset": { "id": "preset-id", "revision": "rev-7" },
    "permission": {
      "sandboxMode": "workspace-write",
      "approval": "never",
      "readOnly": false
    }
  },
  "checkpoint": {
    "state": "none",
    "messageId": null,
    "seq": null,
    "checkpointDigest": null,
    "promptRequestId": "a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d",
    "promptDigest": null
  },
  "prompt": {
    "requestId": "a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d",
    "state": "none",
    "acceptedAt": null
  },
  "attempts": [
    {
      "attemptId": "5a7e9c10-2b3d-4f6a-9c8e-1d4b6a2f8e70",
      "operation": "prepare",
      "approvalDigest": "sha256:...",
      "outcome": "succeeded",
      "fencingToken": 4,
      "startedAt": "2026-12-08T15:44:53Z",
      "finishedAt": "2026-12-08T15:44:55Z",
      "errorCode": null
    }
  ],
  "readiness": {
    "continueReady": false,
    "readyBlockers": []
  },
  "nextActions": [
    {
      "id": "continue",
      "enabled": false,
      "requiresApproval": true,
      "costRisk": "none"
    },
    {
      "id": "recover",
      "enabled": true,
      "requiresApproval": true,
      "costRisk": "none"
    },
    {
      "id": "abandon",
      "enabled": true,
      "requiresApproval": true,
      "costRisk": "none"
    }
  ]
}
```

### 7.1 `stage` 枚举

`NONE`、`DRAFTING`、`PACKAGE_WRITING`、`PREPARED`、`CHILD_INTENT`、`CHILD_RECONCILED`、`CHECKPOINT_COMMITTED`、`CONTINUE_AUTHORIZED`、`PROMPT_INTENT`、`PROMPT_ACCEPTED`、`CONTINUATION_READY`、`OPENED`、`SOURCE_ADVANCED`、`ABANDON_REQUESTED`、`ABANDONED`、`RECOVERY_REQUIRED`、`FAILED`。

`NONE` 仅由 `status` 在无事务时使用，不属于 journal 状态机。`terminal` 为 `true` 当且仅当 `stage ∈ {OPENED, ABANDONED, FAILED, SOURCE_ADVANCED}`（与 README §7.2 的可压缩状态一致）；`RECOVERY_REQUIRED` 不是终态，但 MUST 阻止新的 Continue。`SOURCE_ADVANCED` 是**该 handoff 的**终态：需要新的 Preview/Prepare 产生新包，旧包保留可审计。

### 7.2 字段规则

| 字段                          | 规定                                                                                                                                                                    |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `revision`                    | 每个来源单调递增；每次权威视图变化 +1；连接/刷新不得回退                                                                                                                |
| `inProgress`                  | `true` 时 Client MUST 轮询 `status`，不得重发变更                                                                                                                       |
| `lastCommittedStage`          | 最近一次持久化成功的阶段；`FAILED` 时用于说明失败位置                                                                                                                   |
| `blockers`                    | 阻止下一操作的错误信封；空数组表示可继续                                                                                                                                |
| `failure`                     | 已提交阶段上的终态失败信封；与 `stage: FAILED` 同时出现                                                                                                                 |
| `recovery`                    | `{ "required": true, "operation": "...", "expectedIdentity": {...}, "reasonCode": "SUMMARY_OUTCOME_UNKNOWN", "decision": "..." }`；否则 `null`                          |
| `package.reviewState`         | `unreviewed` / `current` / `stale`；`stale` 时 Continue 必须 `REVIEW_STALE`                                                                                             |
| `package.reviewedPackageHash` | 用户实际审核的哈希；与 `packageHash` 不同即 `stale`                                                                                                                     |
| `package.sizeBytes`           | 全部产物字节数；超过 [errors.md](./errors.md) 的 `PACKAGE_TOO_LARGE` 阈值时阻断 Continue                                                                                |
| `package.artifactCount`       | 固定 3（content/evidence/handoff）；manifest 不计入 `artifacts`                                                                                                         |
| `source.fingerprint`          | 与 manifest `source.fingerprint` 同值                                                                                                                                   |
| `source.fresh`                | 重新计算后的新鲜度；`false` 时 MUST 有 `SOURCE_ADVANCED` blocker                                                                                                        |
| `source.advanced`             | 自审核以来是否观测到推进；用于 UI 文案区分                                                                                                                              |
| `summary.outcome`             | `succeeded` / `failed` / `unknown`；`unknown` 时不得自动重试                                                                                                            |
| `child.exists`                | `null`（尚未核对）/ `true` / `false`；`false` 且存在 create intent 时属于恢复路径                                                                                       |
| `child.ownership`             | `owned` / `foreign` / `unknown`；`foreign` MUST 阻断并 `CHILD_IDENTITY_AMBIGUOUS`                                                                                       |
| `checkpoint.state`            | `none` / `intent` / `committed`；只有 `committed` 且摘要匹配才能进入 readiness                                                                                          |
| `checkpoint.checkpointDigest` | 与 journal 同值；`committed` 时非空                                                                                                                                     |
| `checkpoint.promptDigest`     | 与授权记录同值；`CONTINUATION_READY` 时非空                                                                                                                             |
| `prompt.state`                | `none` / `intent` / `accepted` / `unknown`                                                                                                                              |
| `attempts`                    | journal `attempts[]` 的只读投影；不含结果缓存                                                                                                                           |
| `readiness.continueReady`     | 仅当 §4.3 五个条件全部成立才为 `true`                                                                                                                                   |
| `nextActions`                 | 与 `blockers`、`stage` 一致的可执行动作；`id`/`kind` 同 `actions`；每项含 `actionOwner ∈ {local, remote, none}`，用于多窗口时禁用本窗口写按钮；不得提供会绕过门禁的捷径 |
| `otherActiveHandoffIds`       | 仅在检测到不变量破坏时非空；不得作为多事务并行执行的许可                                                                                                                |

### 7.3 视图缺失原则

任何未知/不可读的值 MUST 表示为 `null` 或显式 `unknown` 枚举，MUST NOT 猜测、MUST NOT 用默认值填平。Client 必须把 `null` 渲染为“未核对”，而不是“未发生”。

---

## 8. 幂等记录与 GC

### 8.1 权威结构

幂等记录就是 [journal.schema.json](./journal.schema.json) 的 `attempts[]`，不另建平行存储。每个 `handoffId` 一条 journal 记录：

| 字段                       | 规定                                                           |
| -------------------------- | -------------------------------------------------------------- |
| `attemptId`                | 人工确认 id；重试复用                                          |
| `operation`                | `prepare` / `continue` / `recover` / `abandon` / `mark-opened` |
| `approvalDigest`           | §2.3 的摘要；v1 的变更操作 MUST 非空                           |
| `outcome`                  | `pending` / `dispatched` / `succeeded` / `failed` / `unknown`  |
| `fencingToken`             | 创建时的 fencing 纪元                                          |
| `startedAt` / `finishedAt` | RFC 3339 UTC；`finishedAt` 可为 `null`                         |
| `errorCode`                | 失败时的 SCREAMING_SNAKE 码；见 [errors.md](./errors.md)       |

key 为 `(handoffId, operation, attemptId)`。同一 `sourceSessionId` 下不同 `handoffId` 的 journal 互相独立；Client 跨 handoff 复用 attempt id 属于错误用法，Host 无法把它与“另一个事务里的同名 attempt”区分，因此 MUST NOT 假定可去重。

### 8.2 投递规则

1. attempt 记录 MUST 在**任何外部副作用之前**持久化；journal 写失败 MUST 返回 `JOURNAL_WRITE_FAILED`，且不得产生副作用。
2. 相同键、相同 `approvalDigest`：返回既有 `outcome`。若 `outcome ∈ {pending, dispatched}` 且 lease 有效 → 返回当前视图或 `LEASE_ACTIVE`；lease 过期 → 走恢复，不得直接重做。
3. 相同键、不同 `approvalDigest`：MUST 返回 `IDEMPOTENCY_CONFLICT`（`surface: rpc-error`），MUST NOT 覆盖原记录。
4. 不同键：视为新的用户尝试；但仍受来源互斥锁、活动租约与非终态事务约束。
5. `status` / `watch` 不创建 attempt。
6. journal 结果为权威；Client 不得用本地缓存覆盖。

### 8.3 GC

GC 语义完全遵循 [README.md](./README.md) §7.2，要点：

- **不自动删除**：`maxTransactionsRetained`（默认 50）是**显式清理的触发阈值**，不是自动回收许可。超过阈值时，新事务 MUST 失败关闭并提示用户清理。
- **永不回收**：非终态、`RECOVERY_REQUIRED`、`ABANDON_REQUESTED`、`lease != null`、存在 `pending`/`dispatched`/`unknown` attempt、外部结果未核对的事务。
- **可压缩**：仅终态 `OPENED` / `ABANDONED` / `FAILED` / `SOURCE_ADVANCED`，且无活动 lease、无未决 attempt；压缩必须保留 attempt 的 `attemptId + approvalDigest + outcome`，从而保持“同 id 同摘要返回原结果 / 不同摘要拒绝”。
- **完整删除**：仅在包已被用户显式删除、用户显式确认、无活动 lease/未决 attempt 时允许；删除后未知 attempt MUST 被拒绝，不得因“记录不存在”而重放副作用。
- **不做后台定时 GC**；清理是显式维护操作。
- 保留阈值耗尽时 MUST 返回 `RETENTION_LIMIT_EXCEEDED`（`blocker`、`retryClass: none`），不得复用 `LEASE_ACTIVE`，也不得自动删除旧事务。

---

## 9. `watch` 与显式刷新

### 9.1 事件语义

- 首帧 MUST 为 `snapshot`，携带完整 `TransactionView`。
- 后续帧 MUST 携带单调递增的 `revision` 与完整视图；允许合并中间状态，不承诺逐阶段投递。
- 断线、丢弃、乱序、重复都必须由 `revision` 处理：Client MUST 丢弃 `revision <= localRevision` 的帧，并在任何空档后调用 `status` 重新同步。
- `watch` 不是授权来源，也不是持久化证明；服务端 MUST NOT 因 `watch` 连接存在而推进任何阶段。
- `closed` 帧的 `reason` 取值：`server-shutdown` / `abandoned` / `terminal` / `error` / `unauthorized`。

### 9.2 显式刷新回退

T0 未证明 `watch` 时：

- `capabilities.watch = false`；
- Client MUST 在每次变更调用返回后、每次用户打开卡片时、以及 `inProgress` 期间以不超过 1 次/秒且不低于 1 次/5 秒的节奏调用 `status`；
- 刷新 MUST 由用户操作或明确的轮询状态机触发，MUST NOT 由 React effect 自主推进 Prepare/Continue/Open；
- `status` 的 `notModified` 可用于减少渲染，但不得跳过用户显式 `refresh`。

### 9.3 刷新与导航

`markOpened` 只记录发起点击的 Client 回执；其他窗口通过 `status`/`watch` 看到 `OPENED` 时 MUST NOT 自动导航。多窗口共享同一 Host 事务，但导航永远本地。

---

## 10. 授权与安全

- Host MUST 校验调用方 principal 对 `sourceSessionId` 的访问权；跨 profile/跨 Host 一律拒绝（`REMOTE_UNAVAILABLE` 或授权错误）。
- Host MUST 重新计算 `packageHash`、`checkpointDigest`、`promptDigest`、`approvalDigest`，不得信任 Client 送来的哈希。
- `markOpened` MUST 校验 `childSessionId` 与 `handoffId` 的归属；不得通过 Client 提供的 id 打开任意 Session。
- 所有错误消息与 `details` 在返回前 MUST 经过脱敏；原始 provider 错误、提示、绝对路径、凭据不得出现。
- 视图大小 SHOULD ≤ 64 KiB；超出时截断 `nextActions`/`warnings` 并保持必需字段，不得截断 `blockers` 的 `code`。
- 本协议不提供“模型可调用”的变更入口；未来若存在模型工具，也只能创建内存草稿。

---

## 11. 与 DESIGN / schema 的关系

DESIGN v3.2 已回写本文的变更摘要、`manifestSha256`、`{algorithm,value}` source、37 码错误枚举、journal promptDigest/language 和 `RETENTION_LIMIT_EXCEEDED`。本文保留的扩展仅是：

1. `status` 的 `notModified` 与 `NONE`：DESIGN 只声明返回 `TransactionView`；本文增加只读短路和空闲视图。
2. `watch` 事件 schema：DESIGN 只写“若 T0 支持；否则显式刷新”，本文定义帧与版本语义。
3. `TransactionView.sizeBytes` / `otherActiveHandoffIds` / `attempts`：只读观测字段，不影响持久状态机。

错误码全集与 CLI 映射见 [errors.md](./errors.md)；`CONTINUE_AUTHORIZED` 起 `promptDigest` 必须非空。
