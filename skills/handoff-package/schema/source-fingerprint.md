# DSH 会话交接 — 来源指纹与依赖摘要 v1

> **状态**：规范性协议草案，落实 [DESIGN.md](../../docs/DESIGN.md) §5.1–§5.3，并与 [canonicalization.md](./canonicalization.md)、[manifest.schema.json](./manifest.schema.json) 对齐
> **适用面**：`SourceSnapshotReader`、`manifest.source.fingerprint` / `source.input`、新鲜度门禁、`SOURCE_ADVANCED` 判定
> **日期**：2026-12-08
> **关联**：[README.md](./README.md)、[remote.md](./remote.md)、[errors.md](./errors.md)

本文中 **MUST**、**MUST NOT**、**SHOULD**、**MAY** 为规范性用语。指纹是**语义变化检测器**，不是快照、不是安全边界、不是 worktree 全量校验；指纹一致只证明“按本描述符覆盖的来源语义未变”。

---

## 1. 目标与非目标

### 1.1 目标

- 对“父会话中会改变任务含义的状态”给出稳定、可复现的 SHA-256 摘要。
- 让写入交接包、命令日志、文件时间戳等**不改变任务语义**的活动不使包失效。
- 让来源消息面、inbox、goal/todos/plan、cwd、模型、预设、权限、显式文件依赖的任何语义变化都被检测。
- 为 `CONTINUE_AUTHORIZED` 之前的 `SOURCE_ADVANCED` 提供唯一判定依据。
- 作为 L1 `validationProfile` 的一部分，用实际捕获重算并与 manifest 比较（[README.md](./README.md) §4）。

### 1.2 非目标

- 不声称覆盖整个 worktree；未声明的文件变化 MUST NOT 使包失效，UI 必须说明。
- 不提供跨 Session、跨 Host 的等价性。
- 不把 Git `commit`/`dirty` 当作内容哈希；它们只是信息性元数据（`workspace.git`），不进入指纹。
- 不提供可逆编码；哈希前像（preimage）MUST NOT 持久化、MUST NOT 输出。

---

## 2. 算法 id 与存储位置

### 2.1 固定 id

| 用途                      | 固定 id                                                                                             |
| ------------------------- | --------------------------------------------------------------------------------------------------- |
| manifest 摘要算法         | `jcs-sha256-v1`（`manifest.source.fingerprint.algorithm` 与 `source.input.algorithm` 的唯一合法值） |
| DSH 来源描述符 profile    | `chatobuild.handoff.source.dsh/v1`                                                                  |
| L0 通用来源描述符 profile | `chatobuild.handoff.source.l0/v1`                                                                   |
| 依赖摘要域                | `chatobuild.handoff.dependency/v1`                                                                  |
| 单组件诊断域              | `chatobuild.handoff.source-component/v1`                                                            |
| 摘要输入描述符 profile    | `chatobuild.handoff.input.dsh/v1`                                                                   |

`jcs-sha256-v1` 的定义见 [canonicalization.md](./canonicalization.md) §4.1：`H(UTF-8(JCS(object)))`，不追加 LF、不做 Unicode 规范化、不做域前缀拼接。本文件中的 `profile` 是**描述符成员**，用于声明描述符形状；它不是哈希算法，也不是 manifest 的 `algorithm` 值。

### 2.2 存储位置

| 位置                                        | 字段                                                               | 要求                                                                |
| ------------------------------------------- | ------------------------------------------------------------------ | ------------------------------------------------------------------- |
| `manifest.source`                           | `fingerprint: {algorithm, value}`                                  | 必填；`algorithm = "jcs-sha256-v1"`；`value` 见 §5                  |
| `manifest.source`                           | `input: {algorithm, value}`                                        | 必填；描述实际送入摘要的选定输入（§5.2）                            |
| `manifest.extensions["dev.chatobuild.dsh"]` | `fingerprintProfile`、`sourceDependencyDigest`、`componentDigests` | DSH 生产者 SHOULD 写入；reverse-DNS 键是 schema 强制要求            |
| journal 事务记录                            | `capturedThroughSeq` 等                                            | 按 [journal.schema.json](./journal.schema.json)；不重复存描述符前像 |
| `ReadinessView.fingerprint`                 | `{algorithm, value, profile, dependencyDigest}`                    | Remote 视图，见 [remote.md](./remote.md) §5                         |

- `extensions` 的键 MUST 是 reverse-DNS（至少两段小写标签）；DESIGN §4.3 示例里的 `extensions.dsh` 在本协议中写作 `dev.chatobuild.dsh`（见 README §9.2）。
- **profile 判定**：manifest 含 `dev.chatobuild.dsh` 扩展且 `validationProfile = L1-source-verified` 时，来源描述符 MUST 按 `chatobuild.handoff.source.dsh/v1` 解释；`fingerprintProfile` 可省略，省略即取 dsh/v1。显式存在但与扩展冲突时失败关闭。L0 包无该扩展时按 `chatobuild.handoff.source.l0/v1` 解释。
- 未知 `source.*.algorithm` MUST 失败关闭：持久化记录 → `JOURNAL_VERSION_UNSUPPORTED`；导入包 → `PACKAGE_INVALID`。
- 未知 `profile` MUST 失败关闭；不得回退到“当前实现默认 profile”。

---

## 3. DSH 生产者：规范化描述符

### 3.1 顶层结构

```json
{
  "profile": "chatobuild.handoff.source.dsh/v1",
  "surface": [
    {
      "ordinal": 0,
      "kind": "message",
      "role": "user",
      "contentSha256": "sha256:...",
      "tool": null,
      "summary": null
    }
  ],
  "inbox": {
    "nextTurn": [
      {
        "kind": "user-message",
        "textSha256": "sha256:...",
        "attachmentCount": 0
      }
    ],
    "nextStep": []
  },
  "pending": {
    "questions": [
      {
        "refHash": "sha256:...",
        "promptSha256": "sha256:...",
        "optionCount": 2
      }
    ],
    "approvals": [
      {
        "refHash": "sha256:...",
        "requestSha256": "sha256:...",
        "scopeKind": "tool"
      }
    ]
  },
  "goal": {
    "present": true,
    "objectiveSha256": "sha256:...",
    "status": "active"
  },
  "todos": [
    {
      "index": 0,
      "idHash": "sha256:...",
      "status": "pending",
      "textSha256": "sha256:..."
    }
  ],
  "plan": {
    "present": false,
    "steps": []
  },
  "cwd": {
    "path": "/normalized/absolute/path",
    "relation": "workspace-root"
  },
  "workspaceRoot": "/normalized/absolute/path",
  "model": {
    "provider": "route-id",
    "model": "model-id",
    "routeId": "route-id"
  },
  "agentPreset": {
    "id": "preset-id",
    "revision": "rev-7",
    "compositionDigest": "sha256:..."
  },
  "permission": {
    "sandboxMode": "workspace-write",
    "approval": "never",
    "readOnly": false,
    "preset": { "id": "preset-id", "revision": "rev-3" },
    "root": "/normalized/absolute/path",
    "writeRoots": ["/normalized/absolute/path"],
    "grants": ["fs.read", "fs.write"]
  },
  "dependencyDigest": "sha256:..."
}
```

规则：

- 顶层对象 MUST 严格匹配上述字段集合；新增字段需要 profile 版本升级与 fixtures。
- 描述符 MUST 能被 JCS 规范化：只含对象/数组/字符串/整数/布尔/null；禁止浮点、重复键、控制字符；字符串按输入码点保留，**不做 NFC/NFD 折叠**（与 canonicalization.md §3 一致）。
- 所有数组必须显式排序或保持已定义顺序；禁止依赖对象键、Map 或文件系统顺序。
- 绝对路径只存在于内存中的前像；MUST NOT 写入包、journal、日志或 UI。指纹输出只有哈希。
- 布尔与枚举使用小写字面量；未知值 MUST 失败关闭，不得默认为 `false`/`unknown`。
- 描述符本身 MUST NOT 持久化到包或 journal；只在计算瞬间存在于内存。

### 3.2 `surface`

`surface` 是**模型可见消息面**在捕获边界内的有序节点序列：

| 字段            | 规则                                                                                                                       |
| --------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `ordinal`       | 从 0 开始的连续整数，按包含节点顺序递增；不沿用原始事件 seq                                                                |
| `kind`          | `message` / `tool-call` / `tool-result` / `system` / `summary`                                                             |
| `role`          | `user` / `assistant` / `system` / `tool`；`kind` 与 `role` 必须相容                                                        |
| `contentSha256` | 规范化内容字节的 SHA-256；内容按 §3.3 规范化；只有哈希进入描述符                                                           |
| `tool`          | `tool-call`/`tool-result` 时为 `{ "name": string, "argsSha256": "sha256:...", "resultSha256": "sha256:..." }`；否则 `null` |
| `summary`       | `kind: "summary"` 时为 `{ "coversFromSeq": int, "coversToSeq": int, "isCompaction": true }`；否则 `null`                   |

内容规范化（哈希前）：

1. `CRLF`/`CR` → `LF`；
2. 每行删除行尾空格与制表符；
3. 连续 3 个及以上 `LF` 折叠为 2 个；
4. 不删除行首空白（代码/引用缩进可能有语义）；
5. 不折叠正文中的连续空格；
6. 不做 Unicode 规范化。

排除规则（`surface` 层）：

- MUST 排除恰好属于本插件的命令生命周期记录：事件类型为 `command/run` 或 `command/done`，且命令 id 属于 `/handoff-preview`、`/handoff-prepare`、`/handoff-continue`、`/handoff-status`、`/handoff-recover`、`/handoff-abandon`。
- MUST 排除不进入模型可见面的纯日志事件、插件文件写入事件、token 计量事件。
- MUST NOT 仅因“是命令事件”而排除其他命令；若其他命令改变了模型可见内容或状态，其效果必须通过相应组件（如 `model`、`permission`）或包含的 `surface` 节点体现。
- 排除判断 MUST 使用“精确事件类型 + 精确命令 id”，不得使用前缀模糊匹配或“看起来像日志”的启发式。
- 排除后若无法确认某节点是否属于模型可见面，MUST 包含它（fail-closed：宁可误报 `SOURCE_ADVANCED`，不可漏报语义变化）。

`seq` 的作用：

- 捕获边界 `asOfSeq` 只作为读取范围与 journal 的 `capturedThroughSeq` 观测值；**MUST NOT 进入描述符**，否则任何被排除的事件也会因游标递增而使包失效。
- 描述符只包含被包含节点的内容哈希与顺序；这是“排除命令生命周期”能够生效的必要条件。
- `tokenMeter.logRevision` 与 `asOfSeq` 语义不同：前者是已消费数量，后者是包含端点的游标；两者 MUST 分别记录，MUST NOT 互换，也 MUST NOT 进入描述符。

### 3.3 消息内容哈希

```text
contentSha256 = H( UTF8("chatobuild.handoff.surface-content/v1" || "\n") || normalizedContentBytes )
```

- `H(x)` 为 `sha256:` + 小写十六进制 SHA-256（[canonicalization.md](./canonicalization.md) §4）。
- 只哈希规范化后的完整内容；不哈希事件元数据、时间戳、消息 id。
- `tool-call` 的 `argsSha256` 对规范化参数 JSON 计算，域为 `chatobuild.handoff.tool-args/v1`；`tool-result` 的 `resultSha256` 对规范化结果字节计算，域为 `chatobuild.handoff.tool-result/v1`。
- 内容为二进制/附件时，使用其字节哈希；在节点中标记 `"contentKind": "binary"`（该字段参与描述符，必须显式）。

### 3.4 `inbox` / `pending`

- `inbox.nextTurn`、`inbox.nextStep` 是**有序队列**；顺序是语义的一部分，MUST 保留原顺序。
- 每项哈希文本，不保留原文；附件只计数，不哈希内容。
- `pending.questions` / `pending.approvals` 按 `refHash` 升序排序；`optionCount`、`scopeKind` 参与描述符，时间戳与 UI 文案不参与。
- 空数组与缺失字段语义不同：空数组表示“明确为空”，缺失表示“不可读”；后者 MUST 使 Preview 降级为 blocker（`SOURCE_PENDING_INPUT` 或 `SESSION_LOG_UNREADABLE`，按原因），而不是当作空。

### 3.5 `goal` / `todos` / `plan`

- `goal.present` 为 `false` 时，`objectiveSha256` MUST 为 `null`，`status` 为 `null`。
- `todos` 数组顺序即用户可见顺序；每项 `index` 为数组下标，`idHash` 为任务 id 的哈希（不输出原始 id）。
- 参与字段：`status`、`textSha256`、`index`、`idHash`；排除 `createdAt`、`updatedAt`、`completedAt` 等时间戳。
- `plan.steps` 每项 `{ "index": int, "status": string, "textSha256": "sha256:..." }`；顺序固定。
- 新增/删除/重排/状态变化 MUST 改变摘要；仅时间戳变化 MUST NOT。

### 3.6 `cwd` / `workspaceRoot`

- 使用 `path.resolve` 后按原码点保留；去除尾随分隔符（根目录除外）。
- 不做 `realpath`/符号链接解析：符号链接根目录属于歧义状态，由就绪门禁阻断（`SOURCE_CWD_MISMATCH`），而不是在指纹中“修平”。
- `cwd.relation`：`workspace-root` / `workspace-subdir` / `outside-workspace` / `ambiguous`。
- v1 Prepare/Continue 只接受 `workspace-root`；其他关系可 Preview，但 MUST 阻断变更。
- `cwd`/`workspaceRoot` 的绝对路径只进入前像，不进入任何输出。

### 3.7 `model` / `agentPreset` / `permission`

- `model`：使用当前生效的 provider/model/routeId；缺失任一即不可准备（`POLICY_UNSUPPORTED` 或 `SUMMARY_CAPACITY_UNAVAILABLE`，按原因）。
- `agentPreset`：`id`、`revision` 必须精确；`compositionDigest` 由 DSH 适配器对组合后的 preset 规范化 JSON 计算，域为 `chatobuild.handoff.composition/v1`；无法计算时 MUST 阻断，不得省略字段。
- `permission`：
  - `sandboxMode` ∈ `read-only` / `workspace-write` / `danger-full-access`；
  - `approval` 以 DSH 实际枚举为准，T0 冻结后写入 protocol 勘误；
  - `readOnly` 为布尔；
  - `preset` 为具名预设 id/revision；
  - `root`、`writeRoots` 为解析后的绝对路径，`writeRoots` 去重并按 UTF-8 字节序排序；
  - `grants` 为有效授权集合，按字节序排序；
  - 不包含会话级 UI 状态、审批历史、时间戳。
- 运行时额外可写根目录不自动继承；若它改变了有效权限，必须体现在 `grants`/`writeRoots` 中，从而使指纹变化。

### 3.8 显式排除项

以下 MUST NOT 进入 DSH 描述符：

- 插件自身的 `command/run` / `command/done`（按 §3.2 精确匹配）；
- `handoffDir`（默认 `docs/handoff`）下的全部路径与文件内容；
- `.git/` 内部内容（HEAD 变化、索引、对象、引用、锁文件）；
- 当前 `packageDir` 本身及其临时文件；
- Git `commit` / `dirty` 元数据（信息性，另存于 `manifest.workspace.git`）；
- 时间戳、日志长度、文件 mtime/ctime、inode；
- `tokenMeter.logRevision`、`asOfSeq`；
- 展示用文案、locale、Host 窗口状态。

> **与 DESIGN 的差异**：DESIGN §5.2 只写“排除当前 `packageDir` 和 `.git` 内部内容”。本文把排除面扩大到整个 `handoffDir`，否则清理/写入其他历史包会误判 `SOURCE_ADVANCED`。该扩大意味着“用户手工编辑 `docs/handoff` 下其他包”不会使当前包失效；这是有意的取舍。

### 3.9 依赖集合

依赖集合来自 `content.json.claims` 中 `file-observation` 证据（经 `evidenceIds` 解析到 `evidence.json`）的 `filePath`。Prepare 时用户额外选中的文件 MUST 先落为 `file-observation` 证据，再进入依赖集合；包内不另存 `sourceDependencies` 数组，避免 manifest 与其哈希输入形成第二事实源。L1 重算因此只需 `content.json` 的 claim 引用即可复原有序依赖集。

规则：

- 路径必须是 Workspace 相对 POSIX 路径，满足 [evidence.schema.json](./evidence.schema.json) 的 `filePath` 约束；绝对路径、`..`、反斜杠、NUL 一律拒绝。
- 去重后按 UTF-8 字节序升序排序；排序发生在计算前。
- `handoffDir` 与 `.git/**` MUST NOT 出现在依赖集合中；声明它们属于策略错误（`POLICY_UNSUPPORTED`）。
- 未声明的文件（包括未选中的 tracked/untracked/ignored 文件）不参与；其变化 MUST NOT 使指纹失效，UI 必须说明。
- 被选中的 ignored 文件与 tracked/untracked 文件同等对待。
- 依赖缺失是合法状态（文件可被删除），必须编码为 `exists: false`，而不是从数组中删除。

---

## 4. `dependencyDigest`

### 4.1 条目结构

```json
{
  "path": "src/handoff/renderer.js",
  "entryType": "file",
  "exists": true,
  "size": 18342,
  "contentSha256": "sha256:...",
  "symlinkTarget": null,
  "quoteSpans": [
    { "quoteSha256": "sha256:...", "startByte": 120, "endByte": 480 }
  ]
}
```

| 字段            | 规则                                                                      |
| --------------- | ------------------------------------------------------------------------- |
| `path`          | 排序后的 Workspace 相对 POSIX 路径                                        |
| `entryType`     | `file` / `directory` / `symlink` / `missing` / `other`                    |
| `exists`        | 布尔；`missing` 时 `false`                                                |
| `size`          | 普通文件字节数；非文件为 `null`                                           |
| `contentSha256` | 普通文件字节哈希；目录/符号链接/缺失为 `null`                             |
| `symlinkTarget` | 符号链接的**原始目标字符串**（不解析、不 realpath）；其他为 `null`        |
| `quoteSpans`    | 捕获引文在该文件中的字节区间；按 `(startByte, endByte, quoteSha256)` 升序 |

规则：

- 符号链接不跟随：只记录链接目标；目标变化 MUST 改变摘要。
- 文件内容变化、增删、类型变化 MUST 改变摘要。
- `quoteSpans` 记录“捕获引文的位置”，用于检测引文锚点漂移；`startByte`/`endByte` 未知时为 `null`，不得猜测。
- 目录只记录类型与存在性，不递归；需要递归时必须显式声明每个文件。
- 单个依赖文件超过 16 MiB 时 MUST 拒绝 Prepare（`PACKAGE_TOO_LARGE` 或 `SANDBOX_DENIED`，按原因），不得只哈希前缀。

### 4.2 算法

```text
entries = [按 path 排序的条目对象]

dependencyDigest = H(
  UTF8("chatobuild.handoff.dependency/v1" || "\n") ||
  UTF8(JCS({ "entries": entries }))
)
```

- `JCS` 为 RFC 8785；只允许整数；不做 Unicode 规范化（与 canonicalization.md 一致）。
- 依赖集合为空时仍计算摘要（对空数组），结果是一个固定值，不得用 `null` 代替。
- `handoffDir` 与 `.git` 的排除发生在条目构建之前；不得先加入再过滤。
- `dependencyDigest` 作为 `manifest.extensions["dev.chatobuild.dsh"].sourceDependencyDigest` 与 `ReadinessView.fingerprint.dependencyDigest` 暴露；不新增 manifest 顶层字段。

---

## 5. `source.fingerprint` 与 `source.input`

### 5.1 `source.fingerprint`

```text
fingerprint.value = H( UTF8(JCS(descriptor)) )
fingerprint.algorithm = "jcs-sha256-v1"
```

- `descriptor` 为 §3.1 对象（含 `dependencyDigest`），不含 `asOfSeq`、`logRevision`、`capturedAt`、Session id、绝对路径输出。
- 输出必须是小写十六进制 `sha256:`；不追加 LF。
- 指纹相同不代表包内容相同；指纹只覆盖“来源语义状态”。
- DSH 自动化要求 `manifest.validationProfile = "L1-source-verified"`；L1 校验 MUST 用实际捕获重算该值（README §4）。

### 5.2 `source.input`

```text
input.value = H( UTF8(JCS(inputDescriptor)) )
input.algorithm = "jcs-sha256-v1"
```

```json
{
  "profile": "chatobuild.handoff.input.dsh/v1",
  "provider": "route-id",
  "model": "model-id",
  "routeId": "route-id",
  "redactionPolicyVersion": 1,
  "inputBudget": 60000,
  "outputBudget": 4096,
  "systemPromptSha256": "sha256:...",
  "messages": [{ "role": "user", "contentSha256": "sha256:..." }]
}
```

- 覆盖“实际发送给模型的选定输入”，用于证明重试没有偷换输入；不覆盖结果。
- 消息内容只以哈希进入；不得持久化前像。
- 非 DSH 生产者可省略 `source.input`？**不可以**：manifest.schema 将 `source.input` 设为必填；L0 生产者必须定义一个自洽的输入描述符（可为空消息集 + 材料清单）。

### 5.3 单组件诊断摘要

为定位 `SOURCE_ADVANCED` 的变化来源，Host SHOULD 额外计算：

```text
componentDigest(name) = H(
  UTF8("chatobuild.handoff.source-component/v1" || "\n" || name || "\n") ||
  UTF8(JCS(componentValue))
)
```

`name` ∈ `surface` / `inbox` / `pending` / `goal` / `todos` / `plan` / `cwd` / `model` / `preset` / `permission` / `dependencies`。

- 组件摘要只用于 `details.changedComponents` 与日志；MUST NOT 作为授权或新鲜度的替代依据。
- 新鲜度判定 MUST 使用完整 `source.fingerprint.value`，不是组件摘要的组合。
- 组件值中的绝对路径同样只进入内存前像。

---

## 6. L0 通用来源指纹

L0 面向离线 Skill / 其他 Agent，不依赖 DSH 字段。manifest 结构相同：

```json
{
  "fingerprint": { "algorithm": "jcs-sha256-v1", "value": "sha256:..." },
  "input": { "algorithm": "jcs-sha256-v1", "value": "sha256:..." }
}
```

### 6.1 描述符

```json
{
  "profile": "chatobuild.handoff.source.l0/v1",
  "selection": {
    "ruleId": "conversation-tail-and-pinned",
    "ruleVersion": 1
  },
  "messageSet": [
    { "role": "user", "ordinal": 0, "contentSha256": "sha256:..." },
    { "role": "assistant", "ordinal": 1, "contentSha256": "sha256:..." }
  ],
  "materials": [
    { "ref": "README.md", "role": "file", "contentSha256": "sha256:..." }
  ],
  "dependencyDigest": "sha256:..."
}
```

规则：

- `selection.ruleId` 与 `ruleVersion` 必须由生产者文档化并保持稳定；选择规则变化必须升级 `ruleVersion`。
- `messageSet` 按生产者选择的顺序；`ordinal` 从 0 连续递增。
- `materials` 使用生产者相对引用或稳定别名，MUST NOT 使用绝对路径、用户名或主机名。
- `dependencyDigest` 可省略；若提供，必须使用 §4 的算法与域。
- MUST NOT 包含 DSH 专属字段（inbox/goal/todos/plan/model/preset/permission）。
- 不得包含时间戳、Session id、Host 信息、locale。

### 6.2 算法

```text
fingerprint.value = H( UTF8(JCS(descriptor)) )
fingerprint.algorithm = "jcs-sha256-v1"
```

L0 的 `source.input` 描述符由生产者声明，MUST 至少包含 `profile`、`selection.ruleId/ruleVersion` 与实际消费的材料引用；结构自洽即可，不要求 DSH 字段。

### 6.3 算法字段的兼容解释

- `manifest.source.fingerprint.algorithm` 缺失或不是 `jcs-sha256-v1`：`PACKAGE_INVALID`；不得按 L0 或当前实现默认值猜测。
- `manifest.extensions["dev.chatobuild.dsh"].fingerprintProfile` 存在时，必须是 `chatobuild.handoff.source.dsh/v1`；否则 `PACKAGE_INVALID`。
- 无 `dev.chatobuild.dsh` 扩展的纯 L0 包，按 `chatobuild.handoff.source.l0/v1` 解释描述符；这是唯一允许的 profile 默认。
- 任何显式声明的 profile 与描述符结构不符，均失败关闭。

---

## 7. 新鲜度门禁

使用指纹的时点（DESIGN §5.3）：

1. 分发摘要前；
2. 写入 `COMMITTED.json` 前；
3. 记录子会话创建意图前；
4. 分发提示前；
5. 任何外部歧义之后的自动恢复前；
6. 持久化 `CONTINUE_AUTHORIZED` 前（最终检查）。

规则：

- 一次 Prepare 捕获内，指纹 MUST 稳定；后续事件不得改变该次捕获的指纹。
- 每次检查 MUST 重新读取来源并重新计算，而不是复用 Preview 缓存。
- 不匹配 MUST 产生 `SOURCE_ADVANCED`，并在 `details.changedComponents` 中给出组件名（可多个）。
- `CONTINUE_AUTHORIZED` 之后，父会话变化不再追溯否决；`SOURCE_ADVANCED` 只能作为 warning 披露并发工作。
- 指纹相同不得被解释为“已审核”或“包仍安全”；它只说明来源语义未变。
- DSH 自动 Continue 要求包为 `L1-source-verified`；仅 L0 的包可人工阅读，但 MUST NOT 自动 Continue（README §4）。

---

## 8. 测试向量要求

目录：`test-vectors/source-fingerprint/v1/`。

### 8.1 文件格式

```json
{
  "name": "dsh-baseline",
  "profile": "chatobuild.handoff.source.dsh/v1",
  "algorithm": "jcs-sha256-v1",
  "descriptor": { "...": "§3.1 描述符，绝对路径用合成占位" },
  "dependencies": [],
  "expected": {
    "sourceFingerprint": "sha256:...",
    "dependencyDigest": "sha256:...",
    "componentDigests": { "surface": "sha256:..." }
  },
  "notes": "说明该向量固定了什么行为"
}
```

要求：

- 期望哈希 MUST 由参考实现生成并提交；MUST NOT 手写、猜测或从其他实现抄录。
- 绝对路径使用固定合成根（如 `/w/example`），不得出现真实用户名或私有路径。
- CI MUST 在 Node 22 与 24 上重算并逐字节比较。

### 8.2 必备向量

S0 已提供 `test-vectors/source-fingerprint/v1` 的 DSH/L0 基线各 1 组，可由 `verify.py` 离线复算。下列完整矩阵是 **P1/T3 的门禁**，在对应实现进入 CI 前补齐；S0 冻结不要求全部 24 组。

DSH（≥ 24 组）：

1. 基线（1 条用户 + 1 条助手 + 工具调用/结果）；
2. 对象键顺序不同、其余相同 → 同一指纹；
3. NFD 文本与 NFC 文本 → 不同指纹（禁止 Unicode 折叠）；
4. `CRLF` 与 `LF` → 同一指纹（内容哈希前已规范化）；
5. 行尾空格差异 → 同一指纹；
6. 消息文本变化 → 指纹变化；
7. 角色变化 → 指纹变化；
8. 节点顺序变化 → 指纹变化；
9. 捕获边界内新增语义事件 → 指纹变化；
10. 边界后新增事件 → 指纹不变；
11. 只新增 `command/run`/`command/done`（handoff 命令） → 指纹不变；
12. 新增其他命令且改变模型可见内容 → 指纹变化；
13. 只改变 `asOfSeq`/`logRevision` → 指纹不变；
14. `inbox.nextTurn` 变化 → 指纹变化；
15. `inbox.nextStep` 变化 → 指纹变化；
16. pending question/approval 变化 → 指纹变化；
17. goal 变化 → 指纹变化；
18. todos 状态/顺序变化 → 指纹变化；
19. plan 步骤变化 → 指纹变化；
20. cwd 变化 → 指纹变化；
21. model 变化 → 指纹变化；
22. preset revision 变化 → 指纹变化；
23. permission 扩大/缩小 → 指纹变化；
24. 未声明文件变化、只写 `handoffDir`、只改 `.git` → 指纹不变。

依赖（≥ 10 组，可与 DSH 组合）：

1. 依赖新增/删除；
2. 普通文件字节变化；
3. 文件 → 目录、文件 → 符号链接；
4. 符号链接目标变化（不跟随）；
5. 被选中的 ignored 文件变化；
6. 未选中文件变化 → `dependencyDigest` 不变；
7. 声明但缺失的文件 → `exists:false` 条目；
8. 引文 span 变化；
9. 路径排序（非 ASCII、大小写、`-`/`/` 边界）；
10. `handoffDir` / `.git` 声明 → 策略错误。

L0（≥ 8 组）：

1. 基线；
2. 选择规则版本变化 → 指纹变化；
3. 消息顺序变化 → 指纹变化；
4. 材料内容变化 → 指纹变化；
5. 材料引用改为绝对路径 → schema 拒绝；
6. DSH 字段混入 → schema 拒绝；
7. 时间戳/locale 字段注入 → 描述符拒绝（未知成员）；
8. 无依赖摘要与有依赖摘要 → 结构合法且可区分。

### 8.3 属性测试

- **确定性**：任意输入重复计算 N 次结果相同。
- **键序无关**：对象键重排不改变结果。
- **码点保真**：NFC/NFD 不等价文本必须得到不同结果。
- **敏感性**：对每个语义字段做单字段变异，指纹必须变化（`asOfSeq`、`logRevision`、时间戳、`handoffDir` 写入除外）。
- **排除性**：插入/删除 handoff 命令生命周期记录、包写入、`.git` 变化，指纹不变。
- **无泄漏**：输出、日志、错误 `details` 中不出现绝对路径、原始消息文本、Session id。
- **跨版本**：Node 22/24、不同 `TZ`、不同 locale 下一致。

### 8.4 失败处理

- 向量失败时 MUST 先判断是算法/实现缺陷，还是设计变更；设计变更必须升级 profile 版本并新增向量，不得直接改写旧期望值。
- 不得通过删除向量、放宽比较或“更新快照”来修复失败。

---

## 9. 与 DESIGN 的关系

DESIGN v3.2 已回写本文件的以下收紧项：

1. `source.fingerprint` / `source.input` 使用 `{algorithm, value}`；`algorithm` 唯一值 `jcs-sha256-v1`。
2. `dependencyDigest` 排除整个 `handoffDir` 与 `.git`，不仅是当前 `packageDir`。
3. `asOfSeq`/`logRevision` 不进入指纹，否则命令生命周期排除失效。
4. 扩展键使用 reverse-DNS，DSH 为 `dev.chatobuild.dsh`。
5. `source.input` 为必填；L0 也必须提供自洽的输入描述符，不能留空。
6. 依赖条目的 `entryType`、`symlinkTarget`、`quoteSpans` 和大小上限由本文补齐。
