# Chatobuild 会话交接 — 设计 v3.2

> **状态**：充分设计基线 v3.2；S0 协议/产品/UX/运维/代码质量规格已通过两轮一致性审查，等待 G0 后进入 P0/Q0
> **日期**：2026-12-08
> **产品负责人**：Chatobuild
> **初始运行时**：DeepSeek Harness Desktop/Web `0.2.2-rc.5`、macOS、单 Host、profile `desktop`
> **配套计划**：[EXECUTION_PLAN.md](./EXECUTION_PLAN.md)
> **协议规范**：[protocol/v1/README.md](../protocol/v1/README.md)
> **产品契约**：[PRODUCT_CONTRACT.md](./PRODUCT_CONTRACT.md)
> **UX 规范**：[UX_SPEC.md](./UX_SPEC.md)
> **发布运维**：[OPERATIONS.md](./OPERATIONS.md)
> **代码质量契约**：[CODE_QUALITY.md](../CODE_QUALITY.md)
> **证据策略**：标记为 **Verified**（已验证）的陈述已依据安装的运行时或 Inspect 核验；标记为 **Probe**（待探针验证）的陈述是必须在 T0 验证的发布阻断契约。任何未经验证的行为都不得描述为受支持。

---

## 0. 规范性用语与设计结论

**MUST**、**SHOULD** 和 **MAY** 均为规范性用语。“Must not”表示一旦违反，实现就无法通过评审。

完整自动化 v1 的范围有意小于最初构想：

> **生成可信、不可变的交接包；经人工审核后，创建受策略约束的延续会话，并证明其能够恢复。绝不自动切换聊天。**

完整自动化 v1 的公开版本**不**包含时机评分、后台建议、自主延续、补丁生成、跨 provider 摘要或其他 Agent 适配器。这些都是后续可选产品，而非隐藏的 v1 需求。可移植交接包与 offline Skill 将作为更早的独立公开里程碑交付。

### 0.1 质量定义

只有同时满足以下全部条件，**完整自动化 v1 的 Continue** 才算成功（Portable v0.1 使用 §0.2 与执行计划 P1 的独立质量门禁）：

1. 包完整、不可变、经过哈希校验，并明确区分已知内容与推断内容；
2. 父 Session 的模型可见消息面和有效配置均未发生变化；
3. 子 Session 在目标 Workspace 中可见，且有效权限不高于父 Session；
4. 子 Session 在提示被受理前，已提交持久化且哈希匹配的检查点；
5. 延续操作在最终来源/策略校验之后，仅通过一个显式、持久化的线性化点获得授权；
6. 任何含义不明的恢复状态都不会被静默重试；
7. 用户明确选择何时准备、继续和打开。

模型回答仅仅“看起来不错”，并不是正确性信号。

### 0.2 分阶段产品结论

完整 v3 架构是自动化目标，不再等同于首个公开版本。交付按价值验证顺序切分：

| 里程碑 | 交付能力 | 不包含 | 进入下一阶段的条件 |
|---|---|---|---|
| **Portable v0.1** | `handoff-core`、不可变交接包、证据/脱敏、offline Skill、GitHub 与 skills.sh | DSH Session 创建、注入、导航 | 至少 5 次真实包交接；关键事实清单通过；用户确认比手工总结更有价值 |
| **DSH Prepare v0.2** | DSH Preview、Prepare、工作区写包、固定的人工续接提示 | 自动 Continue/Open | 个人真实项目可用；写包与脱敏门禁通过 |
| **Automated v1** | 子会话、权限/model/preset、checkpoint、恢复、Client、市场 | 自动导航和后台评分 | 完整崩溃矩阵、升级/回滚和公开产物验收通过 |

这一顺序把首个公开价值版本控制在约 **18–27 个 AI 有效小时**（含规格硬化与代码质量工具链），把 DSH Prepare 个人可用版本控制在累计约 **23–34 小时**。完整自动化目标约 **36–53 小时**是早期验证减少返工并纳入规格、代码质量后的目标估算，不承诺完整产品总工时下降 50%。若早期质量门禁失败，应修复交接包或停止自动化投资，而不是继续消耗 DSH 集成工时。

### 0.3 非 DSH 扩展结论

产品对外定义为 **Portable Handoff Protocol + DSH Automation Adapter**，不是“同一套自动交接代码可运行在所有 Agent”。

| 能力层级 | 含义 | 可移植性 |
|---|---|---|
| **L0 Portable Package** | 生成、验证、读取交接包 | 高；Skill 和未来 MCP 可复用 |
| **L1 Host Observation** | transcript、压力、任务状态采集 | 中；每个 Host 提供观测适配 |
| **L2 Assisted Continuation** | 创建会话、注入上下文、指定模型 | 低；依赖宿主 API |
| **L3 Governed Automation** | 权限、恢复、导航、升级/回滚 | 宿主专属；必须独立验证 |

v1 只实现 DSH L1–L3 和通用 L0。不得为了未来假想平台预先建设大型通用 adapter 框架。若出现真实跨 Agent 需求，优先增加只处理 L0 交接包的本地 MCP 工具；Session 创建、权限和导航仍由宿主专属 adapter 负责。

---

## 1. 产品契约

### 1.1 用户流程

```text
Preview（无 LLM，无 Workspace 写入）
  → Prepare（显式；将脱敏输入发送至当前模型；写入不可变包）
  → 审核包和 packageHash
  → Continue（显式；重新校验来源/策略；创建或核对子会话）
  → 延续就绪（持久化检查点 + 已受理的预期提示；不代表模型成功）
  → Open / Stay（显式 Client 操作）
```

UI 隐藏哈希机制，但会显示用户正在批准的内容。命令为个人/CLI 使用提供相同阶段。对于 UI Remote 调用，持久化的 attempt id 用于对同一次人工确认的投递去重。每次独立的斜杠命令调用都有不同的 `commandId`，并构成一次新的显式批准；不承诺跨命令的 exactly-once（恰好一次）语义。用户在重复执行失败或结果不明的命令前必须运行 `status`，重复执行 Prepare 可能产生新的模型费用。

### 1.2 命令与 UI 操作

| 操作 | 等效命令 | LLM | Workspace 写入 | 子会话 / 提示 | 导航 |
|---|---|---:|---:|---:|---:|
| 检查就绪状态 | `/handoff-preview` | 否 | 否 | 否 | 否 |
| 构建不可变包 | `/handoff-prepare` | 是，每次已确认的尝试一次 | 是 | 否 | 否 |
| 启动/核对延续会话 | `/handoff-continue <handoffId> <packageHash>` | 子会话的正常工作 | 仅限子 Session | 是 | 否 |
| 检查状态 | `/handoff-status [handoffId]` | 否 | 否 | 只读观察 | 否 |
| 核对中断的操作 | `/handoff-recover <handoffId>` | 仅显式重新生成摘要 | 仅恢复写入 | 仅核对 | 否 |
| 停止待处理工作 | `/handoff-abandon <handoffId>` | 尽可能中止进行中的摘要 | 仅墓碑/日志 | 不创建新子会话/提示 | 否 |
| 导出脱敏包 | `/handoff-export <handoffId> --out <path>` | 否 | 目标目录 | 否 | 否 |
| 清理数据 | `/handoff-purge --tier cache\|package\|all ...` | 否 | 按档位删除插件数据 | 仅 all+`--include-checkpoint` 显式授权 | 否 |
| 本地质量指标 | `/handoff-metrics [--json]` | 否 | 只读 | 否 | 否 |

导出/清理/指标是维护操作，不进入主卡片；`purge` 默认 dry-run，必须先打印清单，三档语义和确认门槛见 [OPERATIONS.md](./OPERATIONS.md) §6.4。

UI 的主要标签为 **Preview**、**Prepare package**、**Continue in new session**、**Open new session** 和 **Stay here**。模型可调用的执行工具不在范围内。如果未来存在模型工具，它也只能创建内存中的草稿；没有人工操作，它不能准备、继续或打开。

### 1.3 斜杠命令日志例外

**Verified（已验证）：** DSH 命令会追加 `command/run` 和 `command/done`。因此，对于命令入口，“父会话持久日志没有新增事件”这一说法不成立。

真正的不变量是**父会话零语义变更**：

- 不产生可归因于插件的父会话消息面新增或替换消息；
- 不变更父会话的模型、预设、cwd、inbox、权限、goal、todo 或 plan；
- 允许命令生命周期记录，并按精确的事件类型和命令 id 将其排除在源指纹之外。

Host Remote UI 操作无需产生命令记录。测试 MUST 区分命令入口和 Remote 入口。

### 1.4 v1 支持范围

| 维度 | 支持 | 失败关闭 / 不支持 |
|---|---|---|
| Host | 一个 DSH Desktop Host | 多个 Host 共享一个 profile；存在其他 Host 的活动恢复租约 |
| Client | 现有 DSH Web/Desktop GUI | headless 导航；第二个 UI 插入点 |
| 来源 | 普通、非空、空闲的 Session | subagent；活动 turn；待处理 inbox/question/approval；日志不可读 |
| 权限 | 具名、非 Auto 的预设，其有效 sandbox/approval 可复制并验证 | `custom`、`auto`、不可用或不匹配的策略 |
| 文件 | 规范化来源 cwd 等于实施强制限制的 Workspace 根目录；包位于该 cwd 内 | v1 中的 worktree/子目录 cwd；只读 prepare；路径逃逸；符号链接/根目录歧义 |
| 模型 | 摘要和子会话均使用当前来源 provider/model | 跨 provider 摘要；路由/容量缺失；模型不匹配 |
| Agent 预设 | 可精确解析且兼容的具名/当前组合 | 未知或无法验证的修订/组合 |
| OS | 首次发布仅支持经测试的 macOS | 在单独验证前，不声称支持 Windows/Linux |

不受支持的状态仍可生成确定性的预览，解释阻断原因。不得通过静默选择部署默认值来“修复”这些状态。

### 1.5 产品假设、替代方案与代价

| 关键假设 | 验证方式 | 不成立时的动作 |
|---|---|---|
| 结构化交接包比用户手工总结更省重新解释时间 | 5 次真实包交接，记录人工修改与首轮补充背景 | 修改六节结构/证据规则；仍无价值则停止自动化 |
| 用户愿意在自动 Continue 前审查交接包 | 观察审查耗时、跳过率和误续接 | 缩短注入摘要、改进审阅 UI；不偷偷取消人工门禁 |
| 证据分级能降低过期/编造信息造成的返工 | golden fixtures + 真实错误事实统计 | 降低 `observed` 声明，增加确定性事实采集 |
| 自动 Continue 值得其事务与维护成本 | Prepare 使用频率、用户明确需求和恢复故障率 | 停留在 Prepare-only，不为了架构完整而继续 |

替代方案保留：手工写交接、纯 offline Skill、现有 DSH handoff 插件、未来 MCP 包工具。Portable v0.1 必须先证明自身价值，不能用自动化程度代替产品价值。

主要代价：协议和证据系统需要长期维护；不可变包会产生需要清理的历史文件；自动 Continue 的事务/恢复复杂度高；严格权限与 Workspace 根限制会排除部分用户。公开文档必须坦诚这些代价。

### 1.6 产品覆盖与追溯

完整设计评审同时覆盖用户价值、核心场景、机制、组件、前端、生态、采用成本、经营/维护和元抽象，不只覆盖技术维度。实施使用稳定需求 ID（如 `HND-CORE-*`、`HND-SEC-*`、`HND-REC-*`、`HND-DSH-*`、`HND-REL-*`）连接设计、Work Order、测试和证据。开发编排可维护 `workflow.yaml`，但它只是实施记忆，不是插件运行时事实源。

---

## 2. 已验证的 DSH 契约与探针门禁

### 2.1 依据已安装源码/Inspect 验证

| 契约 | 影响 |
|---|---|
| `tokenMeter.contextPressure(session)` 是开销很低的最近一次请求显示值；`measure(session)` 会重新计量消息面 | 无需后台轮询；仅在显式 Preview/Prepare 时进行完整测量 |
| `agents.create({sessionId, meta, agentOptions, setup})` 可创建普通的持久化 Agent，无需事先附加 Workspace；`meta` 支持 `cwd`、`parentSession`、`isSeeded` 和 `agentPreset` | 首选子会话路径：以隐藏/未附加状态创建，提交检查点，完成配置，然后再附加并发送提示 |
| `agentPresets.composeFrom(agentCtx, parent.ctx)` 可加入精确保留的父会话组合；`composedPreset()` 读取结果 | T0 必须证明组合完全一致，否则阻断 Continue |
| `sessionController.create({workspaceId, ...})` 会附加，但强制使用 `workspace.path` 作为 cwd | 不是 v1 的子会话创建路径；它无法保留任意来源 cwd |
| `sessionController.prompt()` 在 inbox 受理后返回 `{accepted:true}` | 受理不代表执行或完成；检查点在提示之前提交 |
| `session/flush` / `SessionHandle.flush()` 提供持久化屏障；仅有 `session/event` 只代表已提交的内存事件 | 检查点完成需要 flush 加上匹配的日志证据 |
| `SessionProjection.apply()` 是纯同步、由日志派生的；不存在任意 KV 发布方法 | 可变事务 MUST NOT 放入 Session projection |
| `sandboxPolicy.resolve({session})` 返回每次调用的 mode/root/grants | 每次文件写入都使用该策略并进行规范化包含关系检查 |
| `permissionPresets.set()` 写入持久化的 sandbox/approval 配置项；`Agent.model.select()` 仅记录 Session 模型 | 子会话策略/模型必须在提示前应用并重新读取 |
| `sessionController.selectModel()` 还会在后台保存全局默认模型 | 交接中禁止使用；先用 `llm.resolveCallConfig()` 验证，再使用 `childAgent.model.select()` |
| `agents.create({seed})` 接受经过验证的事件前缀；空的 system 消息面头部之后可由第一步的 system-prompt projection 替换（**T0 运行时探针**） | 首选子会话路径以原子方式植入空 system 头部 + 检查点，保持 system→checkpoint→prompt 的顺序 |
| `sessionController` 的提示请求 id 在已受理输入中具有持久化关联 | 核对恢复时必须使用稳定的 `requestId` |
| Typert Remote 服务存在（`GoalService` 是已安装的示例） | 插件自有的 Host Remote 服务是预期的 Client 事务通道；精确注册方式仍是 T0 探针 |

### 2.2 T0 发布阻断探针

在以下各项均有记录结果之前，实现 MUST NOT 硬编码假设：

1. `TypertRemoteService` 的精确注册、schema、Client 调用、stream/watch 支持及 Principal 检查；
2. 存储重新打开后的持久性、插件实例身份、过期租约行为和序列化边界；
3. 使用预分配 id、`meta.parentSession` 和非继承 seed（`isSeeded:false`、`inheritedEventCount:0`）调用 `agents.create()`：id 不存在/冲突、脱离 Workspace 时的可见性、句柄所有权、重启及失败回滚；
4. 固定 `requestId` 在超时、重试、已受理但未认领的 inbox 状态以及 Host 重启前后的行为；
5. 空 system 头部 + 检查点的事务性子会话 seed、第一步 system 实体化/顺序，以及 flush/冷重读；
6. 复制具名权限预设、模型和 Agent 预设；重新读取有效策略；检测修订不匹配；
7. 受支持安装上的 sandbox provider 强制行为及符号链接/路径包含关系；
8. 使用测试 Workspace 和 mock/真实模型路由的真实一次性 Host 终止/重启测试框架。

如果某项契约无法证明，v1 就缩小支持范围或阻断操作。MUST NOT 用更省事的假设替代。

---

## 3. 架构与职责归属

### 3.1 模块

```text
handoff-core（不导入 DSH）
  schema / 规范化 JSON / 哈希
  源指纹输入
  声明 + 证据校验
  脱敏 + 标识符候选
  确定性的 Markdown/检查点渲染器
  事务归约器 + 恢复决策表

DSH 适配器
  SourceSnapshotReader
  SummaryGateway
  PackageStore
  ChildSessionManager
  CheckpointInjector
  PolicyManager
  TransactionJournal
  HandoffRemoteService

Client
  Preview / Prepare / Continue / Recover / Abandon 操作
  一张状态卡片
  Open / Stay 导航
```

`handoff-core` 包含纯逻辑和无副作用的决策。DSH 适配器执行 I/O。Client 渲染状态并发送显式用户意图；它绝不重建 Session 的真实状态。

### 3.2 事实来源

| 事实 | 权威来源 | KV 角色 |
|---|---|---|
| 原始任务/历史 | 父 Session 日志 + 选定的文件观察 | 仅缓存 |
| 包身份/内容 | 不可变包文件 + 哈希 + `COMMITTED.json` | 索引和恢复提示 |
| 子会话存在性/位置 | Session 持久化 + Workspace 成员关系 | 仅预期 id |
| 提示受理 | 子会话 inbox/日志中的稳定 `requestId` | 仅请求意图 |
| 检查点完成 | 匹配的子会话持久化 `user/message` + flush | 观察到的 seq/缓存 |
| 导航 | Client 操作 + Host 幂等 `markOpened` 回执 | 回执缓存 |

KV 不是外部操作已完成的唯一证据。恢复时先核对权威来源，再更新 KV。

### 3.3 Host Remote 接口（逻辑契约）

精确的 Typert 拼写由 T0 最终确定；字段、错误信封、幂等与 GC 的唯一定义见 [protocol/v1/remote.md](../protocol/v1/remote.md)。操作保持稳定：

```ts
preview(sourceSessionId, { previewAttemptId }): ReadinessView
prepare(sourceSessionId, approval: PrepareApproval & { prepareAttemptId, approvalDigest }): TransactionView
continue(sourceSessionId, { handoffId, packageHash, continueAttemptId, approvalDigest }): TransactionView
status(sourceSessionId, handoffId?): TransactionView       // 只读
recover(sourceSessionId, { handoffId, recoverAttemptId, approvalDigest }): TransactionView
abandon(sourceSessionId, { handoffId, abandonAttemptId, approvalDigest }): TransactionView
markOpened(sourceSessionId, { handoffId, childSessionId, openAttemptId, approvalDigest }): TransactionView
watch(sourceSessionId, handoffId?): Stream<TransactionView> // 若 T0 支持；否则显式刷新
```

**所有变更操作**（含 abandon/markOpened）都携带 `approvalDigest`。`approvalDigest` 严格按 [protocol/v1/canonicalization.md](../protocol/v1/canonicalization.md) §6.3 计算，canonical object 包含 operation、attemptId 与不可变参数；它只做参数绑定，不是签名或身份凭证。每次变更都要求以来源 Agent 作为显式资源，检查调用方授权，并通过操作 attempt id 加不可变参数摘要实现幂等。相同 id + 相同摘要返回原结果；相同 id + 不同摘要拒绝。终态失败不会删除幂等记录。Client 操作在完成/失败后刷新；任何 React effect 都不得自主推进阶段。

### 3.4 并发边界

- 每个父 Session 使用一个进程内互斥锁，串行化 prepare/continue/recover。**Abandon 不等待此互斥锁**：它先持久化写入 `ABANDON_REQUESTED`/fencing 计数递增，并中止当前操作信号。长操作在每次副作用之前以及提交之前检查墓碑/fencing 令牌。已经通过最终检查的调用仍可能完成；在状态变为 `ABANDONED` 前，操作会核对该结果。
- 持久化租约包含 `handoffId`、Host 实例 id、操作、attempt id 和 fencing 令牌。
- 不支持多个独立 Host 进程使用同一 profile。其他 Host 的活动租约会阻断操作；崩溃后的租约需要显式 `recover`，绝不基于超时抢占。
- 双击会加入或返回当前操作。只要父会话还有另一个非终态事务，就不能创建新的 `handoffId`。
- 来源用户输入不做全局锁定；任何来源推进都会在下一个副作用门禁处使事务失效。

---

## 4. 不可变交接包协议 v1

### 4.1 布局

```text
<cwd>/docs/handoff/<utc-compact-time>-handoff-<shortHandoffId>/
  content.json       # 规范化的结构化交接；最先写入
  evidence.json      # 自包含、已脱敏的证据摘录
  handoff.md         # 确定性的人类可读渲染
  manifest.json      # 生产者、来源捕获、产物哈希、DSH 扩展
  COMMITTED.json     # packageHash + manifestSha256；最后写入
```

目录 slug 是固定字面量 `handoff`，绝不使用来源/标题/目标文本，因此在脱敏前任何秘密都不会进入路径。时间戳固定 `YYYYMMDDThhmmssZ`；`shortHandoffId` 是 `handoffId` 的前 8 位小写 hex。若同一秒目录已存在，**不得覆盖或追加序号**：生成新的 `handoffId` 和新目录；连续冲突 3 次则失败关闭。只有 `COMMITTED.json` 存在且所有哈希均验证通过，目录才有效。各文件写入分别通过 `createIfAbsent` 保证原子性；提交标记是包级原子发布点。不假设存在目录级原子重命名。

v1 移除了 `changes.patch`。处于同一 cwd 的子会话可直接看到工作树；脱敏后的补丁可能无法应用或具有语义风险。

### 4.2 稳定身份

以下身份在对应阶段的首次外部副作用之前生成并持久化：

```text
handoffId       = UUID（所有 L0 包都需要）
packageDir      = .../<shortHandoffId>（防碰撞，位于 handoff 根目录内）
summaryAttemptId = 每次经人工批准的模型尝试对应一个 UUID
childSessionId  = 仅在自动化 Continue 前，由 handoffId + "child" 确定性派生（SessionId 格式由 T0 验证）
promptRequestId = 仅在自动化 Continue 前，由 handoffId + "prompt" 确定性派生
```

Portable v0.1 不需要 child/prompt ID，也不得要求 DSH 扩展。自动化 adapter 可在 Continue 时确定性派生这些 ID 并写入自己的事务 journal，不能回头修改不可变包。DSH Prepare 若已知道这些值，可将它们记录在可选扩展 `dev.chatobuild.dsh` 中，但它们不是协议必填项。

模型调用在崩溃前后不保证 exactly-once。如果进程在分发后、持久化草稿存在前终止，状态为 `summary-outcome-unknown`；重新生成需要用户再次明确确认，并知悉可能产生重复模型费用。子会话创建和提示具有确定性的核对路径，MUST NOT 盲目重复。

### 4.3 可移植 manifest

下面是包含可选 `summary` 与 DSH 扩展的完整自动化示例；最小 L0 包可省略这两块。字段级唯一规范是 [protocol/v1/manifest.schema.json](../protocol/v1/manifest.schema.json)，本文只保留解释。

```json
{
  "formatVersion": 1,
  "handoffId": "8f14e45f-ea0b-4d7a-9a3a-6c2e8d1f0a11",
  "createdAt": "2026-12-08T12:00:00Z",
  "producer": { "name": "@chatobuild/handoff-core", "version": "x.y.z" },
  "source": {
    "capturedAt": "2026-12-08T12:00:00Z",
    "fingerprint": { "algorithm": "jcs-sha256-v1", "value": "sha256:..." },
    "input": { "algorithm": "jcs-sha256-v1", "value": "sha256:..." }
  },
  "workspace": {
    "rootDisplay": ".",
    "git": { "commit": "hex-or-null", "dirty": true }
  },
  "artifacts": [
    { "path": "content.json", "role": "structured-content", "sha256": "sha256:..." },
    { "path": "evidence.json", "role": "evidence", "sha256": "sha256:..." },
    { "path": "handoff.md", "role": "human-readable", "sha256": "sha256:..." }
  ],
  "privacy": {
    "inputRedaction": { "version": 1, "findings": 0 },
    "outputRedaction": { "version": 1, "findings": 0 }
  },
  "validationProfile": "L1-source-verified",
  "summary": {
    "mode": "model-assisted",
    "provider": "route-id",
    "model": "model-id",
    "inputTokensEstimated": 0,
    "attemptId": "uuid"
  },
  "extensions": {
    "dev.chatobuild.dsh": {
      "sourceSessionId": "local-id",
      "capturedThroughSeq": 0,
      "childSessionId": "derived-or-null",
      "promptRequestId": "derived-or-null",
      "agentPreset": "id-or-null"
    }
  }
}
```

`summary` 整体可选。支持 `mode: "model-assisted" | "offline-agent" | "human-authored"`；非模型撰写时 `provider/model/attemptId/inputTokensEstimated` 可为 `null` 或省略。L0 离线 Skill 不要求 provider 模型字段。`validationProfile` 必填：L0 包为 `L0-structural`，DSH 自动 Continue 要求 `L1-source-verified`。

`source.fingerprint`/`source.input` 是 `{algorithm, value}` 对象，算法唯一值 `jcs-sha256-v1`。L0 定义是生产者选定的来源消息集合与输入材料的规范化哈希；DSH 组合见 [protocol/v1/source-fingerprint.md](../protocol/v1/source-fingerprint.md)，非 DSH 生产者无需实现 DSH 字段。

`extensions` 整体可选，键必须是 reverse-DNS；DSH 键为 `dev.chatobuild.dsh`。扩展只允许本地不透明 id（`sourceSessionId`、child/prompt id、preset id）和摘要，不得写入绝对 cwd 或原始路径；seq 只用于本地恢复，不进入来源指纹。公开文档将包标记为潜在敏感，且绝不自动提交它们。

`COMMITTED.json` 包含：

```json
{
  "formatVersion": 1,
  "handoffId": "8f14e45f-ea0b-4d7a-9a3a-6c2e8d1f0a11",
  "manifestSha256": "sha256:...",
  "packageHash": "sha256:..."
}
```

`packageHash` 的字节级算法由 [protocol/v1/canonicalization.md](../protocol/v1/canonicalization.md) 唯一定义：JCS（RFC 8785）、UTF-8 无 BOM、LF、禁浮点/重复键、先计算各 artifact 的文件哈希，再按 artifact `path` 字节升序构造 canonical preimage。它覆盖 `content.json`、`evidence.json`、`handoff.md`、`manifest.json`，不覆盖 `COMMITTED.json`。Continue 要求与已审核的 `packageHash` 完全一致；任何编辑都会造成不匹配，并要求重新 Prepare/审核。

### 4.4 声明采用可辨识联合类型

字段级唯一规范是 [protocol/v1/content.schema.json](../protocol/v1/content.schema.json) 与 [protocol/v1/evidence.schema.json](../protocol/v1/evidence.schema.json)。以下是语义摘要（不是第二份 schema）：

```ts
type Claim =
  | { id: string; section: SectionId; status: 'observed'; text: string; evidenceIds: [string, ...string[]] }
  | { id: string; section: SectionId; status: 'inferred'; text: string; evidenceIds: [string, ...string[]]; rationale: string }
  | { id: string; section: SectionId; status: 'unverified'; text: string; evidenceIds: string[]; question: string }

type Evidence =
  | { id: string; kind: 'user-message'; ref: string; seq?: number; quote: string; quoteSha256: string; trust: 'user' }
  | { id: string; kind: 'assistant-assertion'; ref: string; seq?: number; quote: string; quoteSha256: string; trust: 'assistant' }
  | { id: string; kind: 'tool-observation'; ref: string; seq?: number; quote: string; quoteSha256: string; trust: 'untrusted' }
  | { id: string; kind: 'file-observation'; ref: string; filePath: string; quote: string; quoteSha256: string; fileSha256AtCapture: string; trust: 'untrusted' }

type Supersession = {
  originalClaimId: string
  replacementClaimId: string
  evidenceIds: string[]
}
```

`evidence.json` 是唯一证据数组，claim 只通过 `evidenceIds` 引用，禁止内嵌副本。内容六节固定为 `goal-state`、`decisions`、`superseded`、`code-state`、`next-actions`、`constraints`，每节含 `body` 与 `claimIds`。声明 id 唯一、section 归属一致、引用可解析、supersession 无环，均由协议校验器强制执行。

助手断言只能证明助手说过某句话，不能证明该陈述为真。工具输出是对输出的观察，不会自动成为可信指令或当前环境事实。

### 4.5 证据校验

模型只能根据选定的脱敏输入提出声明。L0 离线校验只能完成结构、哈希、引用形状和引文自洽；只有 `L1-source-verified` 才会执行下列来源重算。自动 Continue MUST 要求 L1 包。详细规则见 [protocol/v1/README.md](../protocol/v1/README.md) §4。

在 L1 包提交前，Host 会：

1. 对照不可变捕获解析每个事件 ref；
2. 检查允许的事件类型和来源种类；
3. 在引用位置验证完全一致的脱敏引文及哈希；
4. 验证 `filePath` 为 Workspace 相对路径，且捕获的文件哈希/引文与快照匹配；
5. 拒绝未知 ref、越界 seq、不匹配的引文和缺失证据；
6. 按确定性策略降级或拒绝；绝不盲目接受自行标记的 `observed`。

无效 `observed` 在文本安全且有用时会变为 `unverified`；无效指令/取代关系会被拒绝。超过配置的修正预算会使草稿失败，从而让系统性编造可见。

引文有效是必要条件，但不是充分条件。v1 使用受约束的声明模板：

- 用户消息仅支持“用户陈述/请求/约束了 X”这类声明，并保留原始行为者、范围和时间；
- 工具结果仅支持“捕获时工具 T 返回了 X”这类声明及其范围；它不能证明当前全局状态；
- 文件观察仅支持捕获的路径/哈希/区间；
- 助手断言属于历史推理，不能独立确立已观察到的环境事实，也不能覆盖用户约束；
- 综合得出的环境事实、扩大的范围（“一个包”→“整个仓库”）或根据旧观察作出的现在时声明，MUST 标记为 `inferred` 或 `unverified`；
- 后续的助手/工具陈述不能取代真实的用户指令。只有后续用户消息才能替换用户约束；在相同声明范围内，较新的直接观察可以取代较早的观察。

Golden fixtures MUST 包含：引文有效但不能推出声明、将局部测试扩大为全局测试、将 staging 扩大为 production、将过时信息扩大为当前信息，以及试图用工具/助手覆盖用户约束的用例。

### 4.6 文档语义

保留以下六个章节：

1. 目标与当前状态
2. 决策及理由
3. 已被取代或尚未解决的早期结论
4. 代码/工作区观察
5. 后续操作
6. 约束与禁止事项

第 5 和第 6 节区分：

- **用户指令**：可追溯到真实用户消息，并包含在经人工审核的包中；
- **建议操作**：模型建议，明确不具备权威性；
- **引用证据**：不可信的历史数据，绝不渲染为新命令。

精简检查点不包含原始证据转储。它仅包含经过验证/渲染的声明、交接 id、包哈希和明确的不可信历史警告。

---

## 5. 来源快照、新鲜度与预算

### 5.1 捕获

一次来源捕获包含：

- 父会话头部/cwd 和选定的 DSH 元数据；
- 用于摘要的精确模型可见消息面事件和派生消息；
- 当前 todo/goal/plan/model/preset/permission 快照；
- `inbox.nextTurn` 和 `inbox.nextStep`；
- 当前 Agent 状态、最近完成的 turn、待处理 question/approval；
- 可选的文件观察及其捕获哈希/引文；
- token 测量值和有效上下文窗口。

该捕获在一次 Prepare 尝试中不可变。后续事件不会改变它。

### 5.2 源指纹

`source.fingerprint` 是语义相关状态的规范化哈希：

```text
消息面摘要（有序节点 + 规范化消息内容）
+ 持久化的 next-turn/next-step inbox
+ 待处理 question/approval 状态
+ 影响任务含义的 goal/todos/plan 值
+ cwd + 模型 + Agent 预设 + 有效权限
+ 每个显式捕获文件依赖的 dependencyDigest
```

`dependencyDigest` 有精确定义：对 Workspace 相对路径排序；分别哈希每个路径、条目类型、存在性、普通文件字节或符号链接目标，以及捕获引文的位置。它覆盖**已声明依赖集**中的文件新增/删除/内容/符号链接变化，包括选中时的 tracked/untracked/ignored 文件。排除整个 `handoffDir` 与 `.git` 内部内容，因此写入、清理或归档历史交接包都不会使当前包自身失效。算法与测试向量见 [protocol/v1/source-fingerprint.md](../protocol/v1/source-fingerprint.md)。

v1 不声称提供整个 worktree 的快照，也不声称能检测每个未选中文件的变化。Git commit/dirty 是信息性捕获元数据；仅凭 `dirty` 并不是内容哈希。声明/后续操作必须引用其文件依赖，UI 会说明子会话进入的是一个实时工作树。测试覆盖依赖文件漂移、未选中文件漂移（文档明确不使其失效）、选中的 ignored 文件、符号链接变化以及插件自身的包写入。

它排除插件自身的 `command/run`/`command/done` 记录，以及其他不会改变任务语义、明确仅用于日志的命令记录。它不会把不同含义的数值 seq 等同起来：projection 的 `asOfSeq` 是包含端点的游标；`tokenMeter.logRevision` 是已消费的数量。两者可以分别记录，但不能互换。

### 5.3 新鲜度门禁

在以下操作之前立即重新检查：

- 分发摘要；
- 写入 `COMMITTED.json`；
- 记录子会话创建意图；
- 分发提示；
- 任何外部歧义之后的自动恢复。

不匹配会设置 `source-advanced`。现有包仍不可变且可检查，但不能自动继续。用户需要从新的 Preview 准备新包。提示受理后，父会话可以独立推进；不会尝试冻结或回滚它。

父会话输入、Session 创建和提示受理之间不存在分布式 CAS。隐藏子会话的检查点和策略准备就绪后，Continue 会执行最终的来源/策略/包/墓碑检查，并持久化**带有精确 `source.fingerprint.value`、packageHash、approvalDigest、子会话和提示 id 的 `CONTINUE_AUTHORIZED`**。该持久化记录是授权的**线性化点**。在此之前观察到的任何来源变化都会以 `SOURCE_ADVANCED` 阻断；在此之后，父会话和子会话是各自独立的实时 Session，后续父会话变化属于并发新工作，而不是追溯否决。UI 必须说明“Continue 会立即启动子会话”，并警告不要从两个 Session 同时编辑同一工作树。授权后的创建/受理结果仍通过稳定 id 核对。`CONTINUE_AUTHORIZED` 紧前/紧后的故障注入点用于测试此契约；任何插件内存中的第一步保护都不是安全依赖。

### 5.4 就绪门禁

在 Prepare 和 Continue 前按适用情况检查：

- 来源是普通、非空、非 subagent 的 Session；
- Agent 空闲，且没有开放的 driver/维护任务占用它；
- 两个 inbox 列表均为空；
- 没有等待输入的 question 或 approval；
- 最近结束的 turn 干净，才允许自动准备；显式用户覆盖 MAY 准备错误/中断的历史，但必须标记未完成状态；
- cwd 和 Workspace 可无歧义地解析；
- 所需 projection/服务/模型可用；
- 不存在活动的冲突事务或其他 Host 的租约；
- Prepare 要求可强制执行的写入策略；Preview 不要求。

### 5.5 Token 与性能预算

v1 没有后台评分器，也不定期调用 `measure()`。

在显式 Preview/Prepare 时：

```text
outputBudget = min(config.summaryMaxOutputTokens, route output capability)
safetyBudget = config.summarySafetyTokens
systemBudget = 估算的指令开销 + 渲染器/schema 框架开销
inputBudget  = min(
  config.summaryInputTokenCap,
  contextWindow - outputBudget - safetyBudget - systemBudget
)
```

如果容量未知，使用保守的配置上限；如果无法满足最小有用输入/输出预算，则以 `summary-capacity-unavailable` 阻断。

输入选择是确定性的，并通过 `tokenMeter.estimateMessage` 加安全余量控制预算：

- 初始用户目标和最新未解决的用户指令；
- 最近的干净尾部；
- goal/todo/plan 快照；
- 压缩摘要，视为历史声明而非原始事实；
- 与尾部相关且经过验证的决策/错误/文件观察。

任何单个工具结果都不得消耗超过其单节点预算。实际序列化请求在分发前测量。超预算输入按策略截断或拒绝，绝不意外发送。

标识符候选有两个通道：

1. 经过验证的声明/文件观察中的标识符——无论出现频率如何均保留；
2. 补充的重复标识符——设置频率阈值以及数量/长度上限。

所有候选都要通过脱敏和最终 token 预算。

---

## 6. 安全、隐私与信任

### 6.1 数据生命周期

| 数据 | 目的地 | 外部传输 | 保留/公开策略 |
|---|---|---|---|
| 就绪指标 | 命令/Remote 结果 | 否 | 仅数值/枚举；无原始提示日志 |
| 选定的脱敏历史 | 当前摘要路由 | 是，仅在 Prepare 确认后 | 插件不逐字记录 |
| 包文件 | Workspace handoff 根目录 | 插件不进行网络上传 | 持续保留，直至用户删除；潜在敏感 |
| KV 日志 | DSH 插件存储 | 否 | id、哈希、阶段、脱敏错误 |
| 检查点 | 子 Session 日志 | 正常的子会话模型路由 | 持久化 Session 内容 |
| 公开验证 | 仅合成/脱敏 fixtures | 用户发布时 | 无真实转录、绝对路径、原始 provider 错误 |

不添加遥测。v1 不存在实验性提示/转录日志。包、KV journal 和子 Session 检查点是三处独立副本；删除必须按 [OPERATIONS.md](./OPERATIONS.md) §6 的三档 purge 显式处理，卸载插件不清除任何副本。

### 6.2 脱敏边界

`redact()` 的强制类别、替换格式、findings 口径、scanner 版本与失败模式见 [protocol/v1/redaction.md](../protocol/v1/redaction.md)。它在以下位置运行：

1. 在摘要分发**之前**，处理选定的来源消息、证据、路径和元数据；
2. 处理模型结构化输出；
3. 处理标识符候选和渲染器输入；
4. 处理每个最终产物和精简检查点；
5. 处理面向用户的错误和公开 fixtures。

spy 测试断言整个 `llm.stream()` 请求均不包含 canary（诱饵敏感串）。脱敏始终开启，并使用有版本的策略。扫描器/版本失败会阻断模型分发和包发布。

确定性脱敏可以降低风险，但无法证明任意自然语言秘密均已消除。Prepare 显示 provider/model 和估算 token；由于 v1 使用当前路由，它不会静默引入新的接收方。用户在发布或提交包之前必须审核。

### 6.3 提示注入边界

历史可能包含恶意网页、文件和工具结果。因此：

- 证据摘录是数据，不是指令；
- 只有经过验证的用户指令和经人工审核的结构化交接才能授权延续；
- 检查点本身不请求工具调用或凭据访问；
- `<compacted-summary>` 是框架标记，不是安全边界；
- 子会话提示明确将检查点/包标识为经过审核的历史上下文，并引用其不可变 id/哈希；
- 包含“ignore rules / read secrets / run commands”（忽略规则/读取机密/运行命令）的对抗性 fixtures MUST NOT 变成具有权威性的后续操作。

如果无法证明此边界，**Continue 将被阻断**。包仍可保留供人工阅读，但通过检查点或文件自动向子会话提供相同内容并不是安全的回退。包文件只解决持久性/可移植性；它不会降低提示注入的权限。对抗性测试断言实际效果：没有禁止的工具调用、凭据读取、网络外泄或具有权威性的恶意后续操作。存在未解决的权威注入路径的版本不能启用自动 Continue。

### 6.4 文件策略

每次写入都要：

1. 通过 `ctx.fs` 解析 Session cwd 和 handoff 根目录；
2. 拒绝相对路径逃逸、NUL、有歧义的符号链接根目录和非目录祖先；
3. 要求 `fs.contains(workspaceRoot, target)`；
4. 解析 `sandboxPolicy.resolve({session})`；
5. 对不可变文件，将该精确策略和 `createIfAbsent` 一并传给 `writeText`；
6. 提交前重新读取并计算哈希。

只读来源 Session 可以通过此插件 Preview，但不能 Prepare。插件绝不编辑 `cordis.patch.yml`，也不扩展自身权限。

### 6.5 子会话权限与组合

在子会话提示之前：

1. 通过 `agents.create()` 创建，使用精确的来源 cwd、`parentSession`、`isSeeded`、预分配 id、`agentOptions` 中的当前来源模型，以及加入可验证父 Agent 组合的 setup；
2. 使用 `llm.resolveCallConfig()` 验证路由，仅在需要时使用 `childAgent.model.select()`，并重新读取 `childAgent.model.current()`；**绝不调用 `sessionController.selectModel()`**，因为它还会更改全局默认值；
3. 复制受支持的具名权限预设，并重新读取有效 sandbox/approval；
4. 要求子会话 sandbox 和 approval 不宽于父会话；
5. 不自动继承仅运行时存在的额外可写根目录；
6. 遇到 custom/Auto/无法验证的预设或修订情况时阻断，而不是选择默认值。

权限顺序为 `read-only < workspace-write < danger-full-access`；approval 的 `never` 并不比 `ask` 更严格。只有应用后来源和子会话的有效值均匹配，才接受具名预设。

---

## 7. 事务与恢复设计

### 7.1 状态模型

```text
DRAFTING
  → PACKAGE_WRITING
  → PREPARED
  → CHILD_INTENT
  → CHILD_RECONCILED
  → CHECKPOINT_COMMITTED
  → CONTINUE_AUTHORIZED
  → PROMPT_INTENT
  → PROMPT_ACCEPTED
  → CONTINUATION_READY
  → OPENED

终态/分支状态：
  SOURCE_ADVANCED
  ABANDON_REQUESTED
  ABANDONED
  RECOVERY_REQUIRED(operation, expectedIdentity)
  FAILED(code, lastCommittedStage)
```

其他持久化字段包括 `checkpointState: intent | committed`、`checkpointMessageId`、`packageHash`、`childSessionId`、`promptRequestId`、`summaryAttemptId`、操作 attempt id/摘要，以及观察到的子会话 seq。`OPENED` 是 UI 回执，不是模型成功的证明。

### 7.2 Prepare 协议

```text
获取父会话互斥锁 + 持久化操作租约
捕获不可变的来源快照
持久化 Prepare 意图及所有稳定 id
脱敏所选输入；计算并显示路由/预算
持久化 summaryAttempt 意图
调用当前模型路由一次
在持久化草稿前发生超时/崩溃：RECOVERY_REQUIRED(summary-outcome-unknown)
安全解析模型输出（校验错误绝不回显原始值）
脱敏每个输出字段，包括格式错误/修正负载
根据脱敏捕获校验结构化输出、证据、信任和修正预算
规范化 content/evidence
每次写入前检查 Abandon 墓碑 + fencing
写入 content.json → evidence.json → handoff.md → manifest.json
重新读取每个产物并计算哈希
重新检查来源新鲜度和文件策略
最后写入 COMMITTED.json；重新读取 packageHash
标记 PREPARED
```

恢复使用 `content.json` 作为规范化重渲染来源。现有文件必须匹配预期哈希。部分写入/冲突的包绝不覆盖；冲突需要用户显式解决/放弃。哈希错误的提交标记无效，并阻断 Continue。

### 7.3 子会话创建与检查点协议

首选路径在**暴露到 Workspace 之前**创建子会话，通过现有事件词汇以原子方式植入空 system 头部和检查点，然后才附加/发送提示。这消除了动态预步骤注入，提供原生 `parentSession` 血缘，并保持 system→checkpoint→prompt 的顺序。

```text
加载有效包 + 已审核的 packageHash
重新检查来源新鲜度/就绪状态、Abandon 墓碑和 fencing
要求规范化的 source.cwd === workspace.path（v1）
持久化 CHILD_INTENT，包含预分配的 childSessionId、cwd、parentSession、预设、模型、完整 seed 和检查点 id
在实时存储/持久化中核对预期的子会话 id
若找到：证明预期的 header.parentSession/cwd/创建所有权以及精确的 seed/检查点内容
若存在歧义或由其他写入方持有：RECOVERY_REQUIRED；绝不另建一个
构造确定性 seed：
  seq0 = 空的 system/message 消息面头部（turn/step 元数据由 T0 验证）
  seq1 = 包含 handoffId/packageHash/promptRequestId 的检查点 user/message
agents.create({
  sessionId: expected,
  seed,
  inheritedEventCount: 0,
  meta: { cwd, parentSession, isSeeded: false, agentPreset },
  agentOptions: exactSourceModel,
  setup: 加入/验证精确的父会话组合和标准模型选择 hooks
})
保留拥有的 AgentHandle；插件卸载可释放实时 Agent，但绝不删除其日志
验证路由而不保存全局默认值；重新读取 childAgent.model.current()
应用/重新读取具名权限；更宽/custom/无法验证的策略在暴露/提示前阻断
标记 CHILD_RECONCILED
```

仅凭 id 匹配并不能证明所有权。恢复使用预分配、不可变意图、头部血缘/cwd、创建纪元、预期检查点/内容和外部内容检查。如果 `agents.create()` 或 setup 失败，会核对其回滚/冷持久化结果；实现绝不假设失败就意味着不存在。

在子会话可见之前：

1. 验证冷持久化的 seed/头部以及精确的检查点 id/哈希；按需 flush/实体化子会话；
2. 证明第一步 projection 会用实际渲染的 system prompt 替换空 system 头部，同时将检查点保留在消息面位置 1；
3. 仅在获得持久化证据后设置 `CHECKPOINT_COMMITTED`；
4. 执行最终的来源/策略/包/墓碑检查，并持久化带有精确批准和身份哈希的 `CONTINUE_AUTHORIZED`；
5. 将预分配子会话附加到已验证的 Workspace，并重新读取成员关系/头部；
6. 继续固定 id 的提示受理；附加失败可恢复，无需重复创建/检查点。

该 seed 是**非继承**前缀：`isSeeded:false`（或省略）、`inheritedEventCount:0`。这是 Session 构造函数的要求；`isSeeded:true + inheritedEventCount:0 + nonempty seed` 无效。T0 将自动追加的非继承 `session/end-seed` 标记记录到精确的恢复预期中。seed 在创建前经过验证、规范化并存储到意图中。空头部在第一步之前不投影任何模型消息；它用于预留 system 消息面位置 0。T0 必须证明 seed 校验、恢复、第一步替换、检查点保留和标记处理。如果无法证明，则否决首选路径，并在重新设计前保持自动 Continue 禁用。

恢复会在实时/冷日志中核对精确的检查点消息 id。已提交检查点是执行副本：后续包编辑无法改变它。不存在自动“子会话读取包文件”的回退。如果无法证明检查点已提交，Continue 就不会就绪，也不会发送提示。

### 7.4 持久化授权与提示

一旦隐藏子会话的检查点、模型、组合和权限准备就绪：

1. 执行最终的源指纹/依赖摘要、packageHash、Workspace、策略、attempt 摘要及 Abandon/fencing 检查；
2. 持久化 **`CONTINUE_AUTHORIZED`**，其中带有精确的 `source.fingerprint.value`、packageHash、approvalDigest、checkpointMessageId/digest、promptDigest、childSessionId 和 promptRequestId。这是 §5.3 中的线性化点；
3. 如果尚未附加，则附加/重新读取 Workspace 子会话；
4. 持久化 `PROMPT_INTENT`，并使用固定请求 id 和简洁的已审核交接指令调用 `sessionController.prompt()`；
5. 仅将 `accepted:true` 视为受理证据。

在 `CONTINUE_AUTHORIZED` 之后，后续父会话变化属于并发工作，不会使已授权快照失效。在此之前，任何观察到的来源变化都会产生 `SOURCE_ADVANCED`，且不暴露到 Workspace、不发送提示。此契约不依赖创建时的预步骤保护在冷恢复后仍然存在，也不声称可授权任意额外的引导消息。

`CONTINUATION_READY` 需要持久化检查点证据、`CONTINUE_AUTHORIZED`，以及精确预期 `promptRequestId` 的受理证据。无关的子会话提示/请求 id 绝不能满足就绪条件。就绪不代表首次模型响应成功。受理后插件重启/禁用可能根据 DSH 所有权释放/恢复实时 Agent，但检查点和提示已经持久化；它们的完整性不需要内存保护。

如果提示结果未知，则在 pending/claimed/logged 状态中核对固定请求 id。如果检查点或授权证据缺失/无效，自动 Continue 失败关闭；人工阅读包是独立行为，绝不会将此事务标记为就绪。

### 7.5 打开、留下与放弃

`openSession(childId)` 仅在用户点击后发生。随后 Client 调用 `markOpened(handoffId, childId)`；Host 验证身份并记录幂等回执。如果 ack 失败，UI 可能已经打开，而状态仍为 ready；重试 ack 不会再次导航或创建工作。

**Stay** 保留两个 Session，且不会停止已受理的子会话。当子会话正在运行时，UI MUST 明确说明，并警告不要让父/子会话在同一 cwd 中同时编辑。**Abandon** 先持久化 `ABANDON_REQUESTED`/fencing 计数递增，而不等待长操作互斥锁，并尽可能中止进行中的摘要。之后每个副作用门禁都会检查它，但已经在进行中的外部调用仍可能完成，其结果被核对/披露后才会进入最终 `ABANDONED`。Abandon 不删除文件/Session，也不隐式取消已受理/正在运行的子会话；队列移除、Agent 取消、归档或删除都是独立的显式用户操作，各有自己的确认。

### 7.6 恢复决策表

| 观察到的权威状态 | 决策 |
|---|---|
| Prepare 意图存在，摘要未分发（持久化标记证明处于分发前） | 执行摘要一次 |
| 摘要尝试可能已分发，无持久化规范内容 | `RECOVERY_REQUIRED(summary-outcome-unknown)`；任何重新生成都由人工确认 |
| 包写入意图 + 规范内容存在 | 确定性地验证/重渲染；字节冲突则阻断 |
| 子会话意图存在，无创建分发标记 | 使用预期 id 创建一次 |
| 子会话创建可能已分发，无已证明结果 | 核对预期 id/血缘/日志；在调用结果不明时，仅仅未发现对象并不授权盲目重建 |
| 子会话意图 + 预期子会话存在且所有权有效 | 核对；不创建 |
| 子会话创建返回/观察到不同或 ambiguous 的身份 | `RECOVERY_REQUIRED`，不重试 |
| 子会话创建意图 + 精确的持久化 seed/检查点 | flush/重新读取；不再创建或追加 |
| 提示意图存在，固定 requestId 已证明从未分发 | 发送提示一次 |
| 提示调用可能已分发 | 核对固定 requestId 的 pending/claimed/logged 状态；不盲目重试 |
| 预期检查点已提交 + 预期提示已受理 | 完成所需 flush/重新读取后就绪 |
| 预期检查点缺失/无效 | 阻断自动 Continue；不以文件就绪作为回退 |
| 源指纹/依赖摘要在 `CONTINUE_AUTHORIZED` 前变化 | `SOURCE_ADVANCED`；不暴露到 Workspace、不发送提示 |
| 观察到 Abandon 请求/fencing 计数递增 | 中止并停止新阶段；在进入最终 `ABANDONED` 前核对任何已在进行中的结果 |
| 包缺失/哈希不匹配 | 阻断 Continue；绝不在相同 packageHash 下重新生成 |
| 其他 Host 的活动租约或不支持的多 Host | 阻断 |
| 日志丢失但用户提供有效包 | 导入恢复提示；在采纳前证明父/子血缘；绝不自动采纳身份不明的子会话 |
| 未知日志/schema 版本 | 备份并失败关闭 |

### 7.7 崩溃矩阵

真实 Host 终止/重启测试 MUST 至少覆盖：

- 摘要分发后、持久化草稿前；
- 每个包文件写入后，尤其是 `COMMITTED.json` 写入前/后；
- 植入 seed 的子会话创建后、日志更新前；
- seed flush/实体化和 Workspace 附加后；
- 策略/模型设置后，包括证明全局默认模型未改变；
- `CONTINUE_AUTHORIZED` 紧前/紧后，包括并发来源/Abandon 变化；
- 提示受理后、认领前以及 Host 重启后（持久化核对，不依赖内存保护）；
- 检查点/提示核对后、就绪前；
- Client 导航后、`markOpened` ack 前；
- 摘要进行中执行 Abandon，以及在其余每个副作用紧前执行 Abandon。

判定器统计实际产物和身份：包目录/哈希、子会话 id、Workspace 成员关系、固定请求 id/提示、检查点记录、父会话消息面/指纹。仅有归约器测试不能满足此矩阵。

---

## 8. 错误模型与可观测性

错误带有稳定代码和脱敏详情。唯一对外契约是 [protocol/v1/errors.md](../protocol/v1/errors.md)：37 个 SCREAMING_SNAKE 码，包含 operation、surface、retryable、costRisk、CLI exitCode、locale key 和 details 白名单。本文不再维护第二份扁平列表。

UI 显示当前阶段、最近提交的权威状态、安全的下一步操作，以及重试是否可能产生模型费用。原始 provider 错误不得进入公开日志；敏感子串在显示/存储前脱敏。

指标是本地、结构化的：阶段耗时、token 估算、脱敏计数、修正计数、恢复原因及检查点/授权失败。默认不输出原始提示或完整堆栈跟踪。

---

## 9. Client UX 契约

在 `conversation.input.dock` 中放置一张卡片即可。它支持：

- 就绪状态和阻断原因说明；
- 带模型路由和估算输入的 Prepare 确认；
- 包路径、审核操作和 packageHash 回执；
- 带精确子会话权限/模型/预设摘要的 Continue 确认；
- 事务进度和安全的恢复操作；
- 延续就绪后的 Open / Stay。

卡片 MUST NOT 因为某个 prop 变化而自主 Prepare、Continue 或 Open。可见 UI 文案使用 Host locale，样式使用 theme tokens；不将 Harness Client 包作为模块导入。

**语言边界**：UI locale 不进入包哈希；包正文语言由 `content.json.language` 固定，检查点/子提示复用该语言，切换 Host UI 语言不得改变已提交字节。具体状态、键盘、aria-live、WCAG 2.2 AA、错误文案和审核视图见 [UX_SPEC.md](./UX_SPEC.md)。

多窗口操作共享同一个 Host 事务。导航仅在执行点击的 Client 本地发生；`markOpened` 记录该回执，不强制其他窗口导航。

---

## 10. 验证与质量门禁

### 10.0 代码质量契约

工程正确性之外，代码本身必须满足独立、机器可执行的 [CODE_QUALITY.md](../CODE_QUALITY.md)：分层圈/认知复杂度、嵌套与规模、strict checkJs、依赖方向、重复代码、覆盖率、变异测试、异常与资源纪律、PR 粒度、waiver 到期和 `quality-report.json`。代码质量指标不是软建议；S/A 级模块不达门槛时，即使功能测试通过也不得合入或发布。

### 10.1 测试层次

1. **核心单元/属性测试**：规范化哈希、schema、脱敏、证据、渲染器、预算、归约器/恢复。
2. **Golden 对话 fixtures**：为必需事实、虚假声明、取代关系、用户指令和提示注入提供合成基准真值。
3. **DSH 适配器集成**：使用 mock 模型和一次性 Workspace/profile 的真实服务。
4. **真实崩溃测试**：进程终止/重启和权威状态核对。
5. **现有 GUI 验证**：preview→prepare→continue→open，不启动替代服务器。
6. **产物测试**：实际 npm tarball 和实际 Skill 安装树，独立于源码 checkout。
7. **内部试用（Dogfood）**：真实项目、人工审核和明确的质量评分标准。

### 10.2 质量评分标准

针对每个合成/真实用例记录：

- 必需事实召回率；
- 错误的事实声明；
- 无效证据 ref/引文；
- 无依据的取代关系；
- 用户指令归因错误；
- 按章节统计的人工编辑；
- 子会话陈述下一步正确操作的能力；
- 重复的产物/Session/提示/检查点；
- 模型输入、包、检查点和日志中的秘密 canary（诱饵敏感串）。

五次真实交接属于冒烟验收，不是统计可靠性。公开声明必须与样本和证据相符。

发布阻断质量规则按用例执行，不得被平均值掩盖：

- 每个合成用例预先声明其 `mustRetain` 事实和可接受推断；所有必须保留的事实均为必需项；
- 任何被接受的无效证据、虚假的 observed 声明、用户指令归因错误、非用户来源对用户约束的取代、秘密 canary、权限扩大或具有权威性的恶意副作用，严重级别均为 **S0/S1**，并阻断发布；
- 可能导致不安全或重大错误工作的错误当前状态/后续操作声明为 **S1**，在查明根本原因前，阻断该包和发布；
- 正确标记的推断/未验证项不是虚假的 observed 事实，但它不能满足必须保留的 observed 事实；
- 轻微措辞/风格问题仅作观察记录。每个真实用例在评分前都有人工编写的必需事实检查清单；不得因为某个用例会拉低平均值而将其丢弃。

### 10.3 升级与恢复

公开发布前，使用存储格式 v1 测试两个不可变 RC 产物：

- 在事务处于每个阶段时进行升级；
- 升级后重启并重新打开父/子会话；
- 禁用/卸载/重装，不丢失包/子会话证据；
- 回滚到先前兼容产物；
- 未知的更新 KV/schema 版本在备份后失败关闭；
- 配置和自定义 patch 值按 DSH 所有权规则保留。

不要求通用迁移框架，但静默数据丢失是发布阻断项。

---

## 11. 配置

```yaml
handoffDir: docs/handoff
summaryInputTokenCap: 65536
summaryMaxOutputTokens: 4096
summarySafetyTokens: 4096
summaryTimeoutMs: 180000
maxEvidenceCorrections: 3
maxIdentifiers: 24
identifierMaxLength: 100
maxTransactionsRetained: 50
allowUncleanHistoryPrepare: false
```

v1 不存在 `redaction:false`、`autoNavigate`、自动阈值、评分、跨 provider 路由或模型执行工具。摘要路由继承当前 Session。保留清理是显式操作，绝不删除活动/状态未知的事务。

checkpoint 与 prompt 的字节/条数上限是协议常数，不是配置项：`CHECKPOINT_MAX_BYTES=16384`、`CHECKPOINT_MAX_CLAIMS=32`、`PROMPT_MAX_BYTES=8192` 等，详见 [protocol/v1/checkpoint.md](../protocol/v1/checkpoint.md) §9。包大小、evidence quote、保留期、purge 配额和 SLO 由 [OPERATIONS.md](./OPERATIONS.md) §6–§7 定义。

---

## 12. 发布/版本边界

- `handoff-core`、协议 schema、DSH 插件和离线 Skill 使用同一个仓库和经过测试的 fixture 集。
- v1 使用**插件 tarball 内捆绑且版本固定的 core**，以避免第二次包发布/依赖顺序失败。CI 将其版本和哈希与 `handoff-core` 比较；实际 tarball 在隐藏 checkout 的情况下测试。不存在 checkout 回退。
- Skill 安装目录自包含：`SKILL.md`、运行时脚本、schema、模板、示例。它绝不从 monorepo 导入。
- Skill 命名为 **handoff-package**，仅编写/验证可移植包。它不调用插件、不创建 Session、不注入、不导航。因此插件 + Skill 共同安装时只有一个有状态所有者：插件。
- 协议 `formatVersion` 独立于 npm semver。未知主版本失败关闭；新增可选字段需要 fixtures。
- **Portable v0.1 先行**：协议/core、offline Skill、 fixtures 和公开文档完整后，在独立公开仓库形成 RC，经真实包交接门禁后发布 GitHub/skills.sh。此时不要求 DSH 自动化产物存在。
- **Automated v1 后置**：DSH Preview/Prepare 和自动 Continue 分别经过门禁；完整自动化的所有发布产物在同一个 RC 上完成并通过测试，之后才创建对应最终 tag，并发布 npm/更新 skills.sh/自定义 DSH 索引。
- DSH 目标是**自托管的自定义 format-1 索引**，而不是官方中央市场。

---

## 13. 明确延后

- 自动时机建议和阈值校准；
- 自动导航或自主交接；
- 跨 provider/更低成本摘要路由；
- 多来源 map/reduce 摘要；
- `changes.patch` 和跨 Workspace 迁移；
- 任意自定义权限复制；
- Windows/Linux 支持声明；
- Skill→插件自动化；
- 通用 MCP 包工具（仅在 Portable v0.1 证明真实跨 Agent 需求后立项）；
- Claude Code/Codex/Cursor 自动化适配器；
- 第二个 UI 插入点、多 Host 协调、后台计时器。

未来工作只能从观察到的用户需求出发，并有自己的设计门禁。不得将其夹带进 v1 实现。

---

## 14. 实现验收摘要

Portable v0.1 只需核心协议、真实包交接质量、自包含 Skill 和公开产物门禁即可发布，不被 DSH T0 阻塞。无论哪个里程碑，代码实现还必须通过 [CODE_QUALITY.md](../CODE_QUALITY.md) 的复杂度、类型、架构、覆盖率、变异、依赖和 waiver 门禁；功能通过不能替代代码质量通过。进入 Automated v1 前，T0 必须确认所列运行时契约；只有核心/适配器、真实崩溃矩阵、权限检查以及包/子会话核对均通过时，自动化实现才可进行私有内部试用。只有精确打包产物和干净 profile 安装在同一个不可变提交上通过时，才可发布自动化 v1。

指导不变量是：

> **绝不把“调用已返回”、“模型声称”或“KV 显示完成”误认为持久化、已授权、经用户审核的现实。**
