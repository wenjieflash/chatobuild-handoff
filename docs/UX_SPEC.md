# Chatobuild 会话交接 — Client UX 规范

> **状态**：P0 配套契约；客户端实现契约，不构成开发或发布授权
> **日期**：2026-12-08
> **上层设计**：[DESIGN.md](./DESIGN.md) §9（Client UX 契约）、§8（错误模型）、§7（事务与恢复）
> **协议契约**：[protocol/v1/errors.md](../protocol/v1/errors.md)（错误码/信封/details 白名单）、[remote.md](../protocol/v1/remote.md)（视图与动作）、[renderer.md](../protocol/v1/renderer.md) 与 [checkpoint.md](../protocol/v1/checkpoint.md)（包语言）
> **产品契约**：[PRODUCT_CONTRACT.md](./PRODUCT_CONTRACT.md)
> **执行计划**：[EXECUTION_PLAN.md](./EXECUTION_PLAN.md) §7（T4 Client 卡片）
> **代码质量**：[CODE_QUALITY.md](../CODE_QUALITY.md) §2（U 级模块）、§12
> **规范性用语**：**MUST** / **MUST NOT** / **SHOULD** / **MAY**。

**本文档解决一件事**：把“一张卡片”从描述变成可实现的**状态机 + 文本骨架 + 无障碍契约**，使每一条约束都能被测试判定。凡本文未写明的 UI 行为，一律按“不做”（fail closed）处理。

`HND-UX-00`（MUST）：v1 只有一个 Client 插入点 `conversation.input.dock`，只有一张卡片（DESIGN §9、§13）。不得新增第二个插入点、不得用 modal 替代卡片、不得在会话区插入独立视图。

---

## 1. 信息层级与布局骨架

### 1.1 结构性骨架（BNF）

```text
Card              := Header Body Footer?
Header            := Heading(level=3, 可聚焦) [StageBadge] [DetailToggle]
Body              := StatusLine                 // 一句话状态，role=status
                     ProgressLine?              // 仅异步阶段
                     WarnBanner*                // 0..n，按严重度降序
                     ReviewPanel?               // 仅 prepared / continuing / recovery-required
                     ActionRow
Footer            := MetaLine                   // 默认收在 DetailToggle 内
StatusLine        := 一句话原因 / 一句话结果（见 §4）
ActionRow         := PrimaryAction (SecondaryLink)?   // 恰好 1 个主按钮
ReviewPanel       := PanelHeading + MetaGrid + SectionAccordion(6) + PackagePathRow
```

### 1.2 视觉与布局约束

| 约束 | 要求 |
|---|---|
| 宽度 | 卡片宽度跟随 dock 容器；≤320 CSS px 时单列、无横向滚动（WCAG 1.4.10） |
| 高度 | 审核面板 inline 展开，使用页面滚动；**禁止** `max-height` + 内部滚动裁剪声明正文 |
| 层级 | 标题 `h3`；审核面板标题 `h4`；六节标题 `h5`；不跳级（2.4.6） |
| 主题 | 只用 theme tokens，不硬编码颜色；不 import Harness Client 包作为模块（DESIGN §9） |
| 图标 | 装饰性图标 `aria-hidden="true"`；状态不得只靠颜色表达（1.4.1） |
| 动效 | 见 §9.6 |
| 焦点 | 不自动抢焦点；不设 focus trap（审核面板不是 modal） |

---

## 2. 状态机

### 2.1 状态定义

| 状态 ID | 状态 | 含义 | 可写操作 |
|---|---|---|---|
| **S0** | `bootstrapping` | 已挂载，尚未取得只读状态 | 无（`aria-busy`） |
| **S1** | `blocked` | 只读预览给出确定性阻断；`reason` 必填 | 仅只读重查 |
| **S2** | `ready` | 就绪，可 Prepare | `prepare` |
| **S3** | `preparing` | Prepare 进行中（本窗口或他窗口发起） | `abandon` |
| **S4** | `prepared` | 包已提交、哈希已读回，等待人工审核 | `continue`（+ 只读查看） |
| **S5** | `continuing` | Continue 进行中（本窗口或他窗口发起） | `abandon` |
| **S6** | `recovery-required` | 存在结果不明的操作，必须核对 | `recover`（+ 只读） |
| **S7** | `continuation-ready` | 检查点 + `CONTINUE_AUTHORIZED` + 精确 prompt 受理均已证明 | `open` / `stay` |
| **S8** | `opened` | 已收到打开回执（本窗口导航，或他窗口已打开，`owner` 区分） | 无（终态回执） |
| **S9** | `staying` | 用户选择留下，两个会话并存 | `open` |
| **S10** | `failed` | 终态失败，带稳定错误码 | `repreview` |
| **S11** | `abandoned` | 事务已放弃（文件与 Session 保留） | `repreview` |
| **S12** | `remote-unavailable` | Host Remote 不可达或超时 | `reconnect` |

`HND-UX-01`（MUST）：`S1` 的 `reason` 必须是 §4 表中的稳定原因码之一，不得使用自由文本；无码即视为实现缺陷。

#### 2.1.1 Client 状态 ← Host 视图（派生关系）

`HND-UX-01a`（MUST）：卡片状态必须由 Host 视图**派生**，不得由 Client 自行判断事务阶段。字段定义以 [protocol/v1/remote.md](../protocol/v1/remote.md) §5/§7 为准。

| 来源 | 条件 | Client 状态 |
|---|---|---|
| 无视图 / 首次读取中 | — | `S0` |
| `ReadinessView.readiness = "ready"` | 无 blocker | `S2` |
| `ReadinessView.readiness = "blocked"` 或 `"unsupported"` | `blockers[0]` | `S1`（reason = `blockers[0].code`） |
| `TransactionView.stage` ∈ `{DRAFTING, PACKAGE_WRITING}` 或 `inProgress = true` 且 stage 在准备段 | — | `S3` |
| `TransactionView.stage = "PREPARED"` | `package.reviewState` ∈ `{unreviewed, current, stale}` | `S4`（`stale` 时主按钮禁用 + `REVIEW_STALE`） |
| `TransactionView.stage` ∈ `{CHILD_INTENT, CHILD_RECONCILED, CHECKPOINT_COMMITTED, CONTINUE_AUTHORIZED, PROMPT_INTENT}` | — | `S5` |
| `TransactionView.stage = "PROMPT_ACCEPTED"` 且 `readiness.continueReady = false` | — | `S5`（等待就绪证据；有 `blockers` 时显示阻断原因，但**禁止**任何新 prompt） |
| `TransactionView.stage = "CONTINUATION_READY"` | — | `S7` |
| `TransactionView.stage = "OPENED"` | 本窗口导航过 | `S8`（`owner = local`） |
| `TransactionView.stage = "OPENED"` | 本窗口未导航（他窗口打开） | `S8`（`owner = remote`；不导航、不重复 ack） |
| `TransactionView.stage = "SOURCE_ADVANCED"` | — | `S1`（reason = `SOURCE_ADVANCED`） |
| `TransactionView.stage = "RECOVERY_REQUIRED"` | `recovery.reasonCode` | `S6` |
| `TransactionView.stage = "FAILED"` | `failure.code` | `S10` |
| `TransactionView.stage = "ABANDON_REQUESTED"` | — | `S5`（显示“正在放弃”，禁止新写操作） |
| `TransactionView.stage ∈ {ABANDONED, NONE}` | — | `S11` / `S0→S2` |
| RPC `REMOTE_UNAVAILABLE` | — | `S12` |
| `stage = "NONE"` 且无事务 | `status` 无事务 | `S0` → 重新读取 readiness |

`HND-UX-01b`（MUST）：`null` / `unknown` 一律渲染为“未核对”，**不得**渲染为“未发生”（remote.md §7.3）。例如 `child.exists = null` 不得显示“子会话不存在”。

### 2.2 状态迁移图

```text
 mount / refresh
        │
        ▼
 ┌──────────────┐
 │ S0 bootstrapping │
 └──────┬───────┘
   ok   │  blocked            unreachable
        ├──────────────┐      ├──────────────┐
        ▼              ▼      ▼              │
   ┌────────┐    ┌─────────┐ ┌───────────────┐
   │S2 ready│    │S1 blocked│ │S12 remote-... │
   └───┬────┘    └────┬────┘ └──────┬────────┘
 prepare│             │ recheck     │ reconnect
        ▼             └─────────────┘
  ┌────────────┐
  │S3 preparing│──── fail ────▶ S10 failed
  └─────┬──────┘
   done │
        ▼
  ┌───────────┐  continue
  │S4 prepared│────────────┐
  └─────┬─────┘            ▼
   abandon│          ┌─────────────┐
        │            │S5 continuing│── unknown ──▶ S6 recovery-required
        ▼            └──────┬──────┘
     S11 abandoned     done  │
                            ▼
                    ┌───────────────────┐
                    │S7 continuation-ready│── stay ──▶ S9 staying
                    └─────────┬─────────┘              │
                        open  │                        │ open
                              ▼                        ▼
                         ┌────────┐              ┌────────┐
                         │S8 opened│              │S8 opened│
                         └────────┘              └────────┘

S6 ── recover ──▶ S4 / S1 / S10（由权威状态决定，不由 UI 猜测）
S10 / S11 ── 重新预览 ──▶ S0（新事务，旧事务不复活）
```

### 2.3 事件

| 事件 ID | 事件 | 来源 | 允许产生副作用 |
|---|---|---|---|
| **E0** | `mount` | 组件挂载 | 否（只读） |
| **E1** | `refresh` | 用户点击“重新检查” | 否（只读） |
| **E2** | `preview-ok` | Host Remote 响应 | 否 |
| **E3** | `preview-blocked(code)` | Host Remote 响应 | 否 |
| **E4** | `prepare-click` | 用户点击 | **是** |
| **E5** | `prepare-done(packageHash)` | Host 回执 | 否 |
| **E6** | `prepare-failed(code)` | Host 回执 | 否 |
| **E7** | `continue-click` | 用户点击 | **是** |
| **E8** | `continue-ready` | Host 回执 | 否 |
| **E9** | `continue-failed(code, outcomeUnknown)` | Host 回执 | 否 |
| **E10** | `recover-click` | 用户点击 | **是** |
| **E11** | `recover-done(state)` | Host 回执 | 否 |
| **E12** | `abandon-click` | 用户点击（需一次内联确认） | **是** |
| **E13** | `abandon-done` | Host 回执 | 否 |
| **E14** | `open-click` | 用户点击 | **是**（仅本窗口导航） |
| **E15** | `open-ack(ok\|fail)` | Host 回执 | 否 |
| **E16** | `stay-click` | 用户点击 | **否**（仅本地 UI 状态，protocol 无 Stay RPC） |
| **E17** | `view-updated(view)` | 只读刷新 / `status` 重读 / 他窗口结果 | 否 |
| **E17b** | `status-poll` | `TransactionView.inProgress = true` 时的有界只读轮询（remote.md §7.2） | 否（只读，指数退避，`inProgress=false` 即停） |
| **E18** | `transport-lost` | 连接错误 | 否 |
| **E19** | `locale-change` | Host locale 变化 | **否（强禁止）** |
| **E20** | `unmount` | 卸载 | 否 |

`HND-UX-02`（MUST NOT）：除 `E4 / E7 / E10 / E12 / E14` 外，任何事件都不得产生写操作。特别是：`mount`、`refresh`、`locale-change`、`view-updated`、prop 变化、可见性变化、定时器都**不得**触发 Prepare/Continue/Open（DESIGN §9、EXECUTION_PLAN §2 全局不变量）。

`HND-UX-02a`（MUST）：`E17b` 是唯一的定时读取例外：仅当 `inProgress === true`（remote.md 明确要求 Client 轮询 `status`）时允许，且必须满足：只读、指数退避（上限 5s）、`inProgress` 变 `false` 或卡片不可见时立即停止、不改变事务阶段；它**不得**被实现为“后台定时器驱动 UI 推进”。`Stay` 同理不产生任何 Remote 写入。

### 2.4 迁移表（可测）

| 当前 | 事件 | 前置 | 下一状态 | 副作用 | 播报与焦点 |
|---|---|---|---|---|---|
| S0 | E2 | — | S2 | 无 | 播报“可以准备交接包”；不移动焦点 |
| S0 | E3 | — | S1(code) | 无 | 播报一句话原因 |
| S0 | E18 | — | S12 | 无 | 播报“无法连接 Host” |
| S2 | E4 | 已展示代价（§6.1） | S3 | `prepare(attemptId, approvalDigest)` | 焦点留在按钮→变为 `aria-disabled`，播报“正在准备” |
| S3 | E5 | — | S4 | 无 | 焦点移到审核面板标题（`h4`, `tabindex="-1"`） |
| S3 | E6 | — | S10(code) 或 S6（若 `outcomeUnknown`） | 无 | 播报失败码 + 安全下一步 |
| S3 | E12 | — | S11 | `abandon` | 播报“已放弃，包与会话保留” |
| S4 | E7 | 审核面板已至少渲染一次 | S5 | `continue(attemptId, approvalDigest)` | 播报“正在创建新会话”；焦点留在按钮 |
| S5 | E8 | — | S7 | 无 | 焦点移到状态标题；播报“延续已就绪（模型是否成功是另一回事）” |
| S5 | E9 | `outcomeUnknown=false` | S10(code) | 无 | 播报失败码 |
| S5 | E9 | `outcomeUnknown=true` | S6(op, code) | 无 | 播报“结果不明，需要核对” |
| S5 | E12 | — | S11 | `abandon` | 播报“已放弃” |
| S6 | E10 | 已展示“可能产生重复费用” | S6→等待 | `recover(attemptId)` | 焦点留在按钮；播报“正在核对” |
| S6 | E11 | 权威状态 = 已准备 | S4 | 无 | 播报“核对完成：包已就绪，可重新审核” |
| S6 | E11 | 权威状态 = 不可继续 | S1(code) 或 S10(code) | 无 | 播报对应原因 |
| S7 | E14 | — | S8 | `openSession` + `markOpened` | 仅本窗口导航 |
| S7 | E15(fail) | 已导航 | S8（回执未达） | 仅重试 ack | 播报“已打开，未记录回执” |
| S7 | E16 | — | S9 | 无 Remote 写入（仅本地 UI 状态） | 焦点移到“打开新会话” |
| S7 | E17 | view 含 `warnings[]` | S7（不变） | 无 | 常驻提示条；不改变主按钮 |
| S7 | E17 | `source.advanced = true` 且 `stage` 仍为 `CONTINUATION_READY` | S7（不变） | 无 | 播报 `SOURCE_ADVANCED` 的 **warning** 文案（“父会话已独立前进，属于并发工作”），不得用阻断文案 |
| S8 | — | — | 终态 | 无 | 播报“已在新会话打开”（`owner = remote` 时播报“已在另一个窗口打开”） |
| S9 | E14 | — | S8 | 导航 | 播报同 S7 |
| S1 | E1 | — | S0 | 无 | 播报“正在重新检查” |
| S12 | E1 | Remote 已恢复 | S0 | 无（只读） | 播报“连接已恢复，正在检查” |
| S10/S11 | E1 | 用户确认新事务 | S0 | 新 `preview`（只读） | 播报“开始新的交接检查” |
| 任意 | E19 | — | 不变 | **无** | 仅重渲染文案；不得改变 `packageHash`、不得重发请求 |
| 任意 | E18 | 非 S0 | S12 | 无 | 播报“连接中断” |

`HND-UX-03a`（MUST）：上表未逐行列出的 `E17`（视图更新）迁移，由 §2.1.1 的派生表**唯一**决定；`E17` 与 `E17b` 在任何状态下都不得产生写操作。

### 2.5 不变量

`HND-UX-03`（MUST）实现必须满足以下全部不变量，并被属性测试覆盖：

| ID | 不变量 |
|---|---|
| **INV-01** | 不存在到 `S3 / S5 / S8` 的迁移，除非该迁移由**本窗口**的 `prepare/continue/open` 点击引起，或由只读观察得知“他窗口已发起”。后者必须渲染唯一主按钮但 `aria-disabled="true"`、全部写按钮不可用，并播报 `actionOwner = remote`；不得出现“无主按钮”的空动作区。 |
| **INV-02** | 任何写操作按钮在点击前，其代价信息已在 DOM 中可见（Prepare：provider/model/token 估算/费用性质；Continue：立即启动子会话）。 |
| **INV-03** | 一次人工确认 = 一个 `attemptId`。重复点击同一按钮复用同一 `attemptId`；参数摘要不同则返回 `IDEMPOTENCY_CONFLICT`，UI 进入“先核对状态”提示，**不得**自动换 id 或自动重试。 |
| **INV-04** | `S6` 下不存在可用的 `continue` / `open` 动作。 |
| **INV-05** | `S10 / S11` 是终态，不得因刷新、watch、locale 变化自动回到可操作状态；只能由用户显式触发新事务（`E1` 且确认）。 |
| **INV-06** | UI locale 变化不改变 `packageHash`、不改变已提交检查点、不触发任何 Remote 写调用。 |
| **INV-07** | 卡片显示的状态永远来自最近一次 Host 只读读取或本窗口回执；不得从本地缓存**乐观**渲染 `prepared` 及以后的状态。 |
| **INV-08** | `openSession` 只在 `S7/S9` 的 `open-click` 中调用；其他任何路径不得导航。 |
| **INV-09** | 主按钮恰好一个；同一时刻可见的可写按钮 ≤1（不含“放弃”这一破坏性动作，它单独呈现且需内联确认）。 |
| **INV-10** | 卡片文本不得包含来源原始内容（引文除外，且引文只出现在审核面板的证据区）。 |
| **INV-11** | 所有异步阶段必须有非动画的文本状态（屏幕阅读器与 reduced-motion 可用）。 |
| **INV-12** | `aria-live` 区域同一文本不重复播报；连续快速变化合并为一句，间隔 <1s 的更新只播报最终态。 |
| **INV-13** | `only-recover` 类错误下**不得渲染**重试/继续按钮；`after-action` 类错误下按钮文案必须是“解除外部状态后重新检查”，不得暗示等待超时会自动恢复。 |
| **INV-14** | **写**按钮集合必须等于 Host 视图中唯一 `enabled: true` 的写动作；只读刷新（重新检查/重新预览/重新连接）不属于 `actions[]`，可独立存在。`blockers` 非空与写动作 `enabled` 必须一致（remote.md §5/§7.2）。不一致时按 UI 缺陷处理：显示阻断、禁止写操作、记录诊断，**不猜测**用户意图。 |
| **INV-15** | `null` / `unknown` 渲染为“未核对”，不得渲染为“未发生”（§2.1.1）。 |
| **INV-16** | `warnings[]` 只产生常驻提示，不得改变 `stage`、不得启用/禁用主按钮、不得取代 `blockers`。 |

---

## 3. 文本骨架

### 3.1 结构骨架

```text
┌───────────────────────────────────────────────────────────────┐
│ [icon] 会话交接 · {stageLabel}                       [详情 ⌄] │  h3
├───────────────────────────────────────────────────────────────┤
│ {statusSentence}                        ← role=status, polite │
│ {progressText}                          ← 仅异步阶段，纯文本  │
│ ⚠ {warnBanner}                          ← 0..n               │
│                                                               │
│ [ {primaryLabel} ]     [ {secondaryLabel} ]                   │
│                                                               │
│ {metaLine}                              ← 默认在“详情”内     │
└───────────────────────────────────────────────────────────────┘
```

### 3.2 文案键表

`HND-UX-04`（MUST）：所有可见文本来自 `locale/<lang>.json`，代码内不得硬编码中文/英文；缺失键在 CI 中失败（禁止回退到硬编码）。

| 键 | 位置 | zh-Hans 示例 | en 示例 | 约束 |
|---|---|---|---|---|
| `handoff.card.title` | 标题 | 会话交接 | Session handoff | 固定，不含来源内容 |
| `handoff.stage.<state>` | 徽标 | 待准备 / 准备中 / 已准备 / 延续中 / 已就绪 / 已打开 / 已留下 / 需核对 / 已阻断 / 不可用 / 已放弃 / 已失败 | … | ≤6 字（zh）/ ≤18 字符（en） |
| `handoff.error.<lower_snake_code>` | 一句话原因 | 见 §4；键名与 [protocol/v1/errors.md](../protocol/v1/errors.md) §5 完全一致，**不得**另建 `handoff.reason.*` | 同左 | ≤60 全角字符（zh）/ ≤140 字符（en），单句 |
| `handoff.action.<action>` | 主按钮 | 准备交接包 / 继续到新会话 / 打开新会话 / 重新检查 / 核对并恢复 / 放弃本次交接 / 重新预览 / 重新连接 | … | ≤12 字（zh）/ ≤32 字符（en） |
| `handoff.action.detail` | 次链接 | 查看详情 | | 非按钮视觉，但必须可聚焦 |
| `handoff.action.openPackage` | 次链接 | 打开包目录 | | 无副作用 |
| `handoff.confirm.prepare` | 确认区 | 将向 {provider}/{model} 发送一次脱敏请求，估算输入 {tokens} tokens，可能产生费用。 | | 占位符仅允许 §11 白名单 |
| `handoff.confirm.continue` | 确认区 | 继续会立即在新会话中写入已审核的检查点并发送提示。 | | |
| `handoff.confirm.abandon` | 内联确认 | 放弃不会删除包或会话，但本次交接无法再用。 | | |
| `handoff.progress.prepare` | 进度 | 正在生成交接包… | | 同时给 `aria-busy` |
| `handoff.progress.continue` | 进度 | 正在创建新会话并提交检查点… | | |
| `handoff.warn.unverified` | 提示条 | 存在 {n} 条未验证或推断内容，请人工核对第 6 节约束。 | | |
| `handoff.warn.stay` | 提示条 | 已留下。新会话仍在运行；不要让两个会话同时修改同一工作树。 | | |
| `handoff.warn.multiWindow` | live 文本 | 另一个窗口正在执行此交接。 | | |
| `handoff.meta.package` | 页脚 | 包 {slug} · {sections} 节 · 声明 {observed}/{inferred}/{unverified} · 证据 {evidence} 条 | | 相对路径 |
| `handoff.meta.hash` | 页脚 | 包哈希 {hashPrefix}… | | 前 12 位 + `…` |
| `handoff.meta.cost` | 页脚 | 上次模型调用估算输入 {tokens} tokens | | 仅数值 |

`HND-UX-05`（MUST）：文案中禁止出现：绝对路径、原始 provider 错误、模型原始输出、引文原文、完整 Session id、token/凭据样式字符串、堆栈。详见 §11。

---

## 4. 状态字典：原因 → 唯一主动作 → 禁止动作

`HND-UX-06`（MUST）：每个状态**恰好一个**主按钮。写操作主按钮必须对应 Host 视图里**唯一可用**的写动作（`ReadinessView.actions` / `TransactionView.nextActions` 中 `enabled: true` 的写项）；只读刷新（重新检查/重新预览/重新连接）可作为阻断态主按钮，不属于 `actions[]` 的写集合。次要可交互项只允许：`查看详情`、`打开包目录`（均无副作用）、以及“留在当前会话”这类不可逆性为零的显式选择。**禁止动作必须不渲染**；只有“语义上属于本流程但当前不可用”的按钮才可渲染为 `aria-disabled="true"` 并附 `aria-describedby` 说明。

### 4.1 码表来源与派生规则

`HND-UX-06a`（MUST）：**本文不新增错误码**。原因码一律取自 [protocol/v1/errors.md](../protocol/v1/errors.md)（37 个稳定码），文案键为 `handoff.error.<lower_snake_code>`，`message` 由 Host 提供或由 Client 用同一 locale 键渲染。本文只规定“码 → UI 行为”的映射。

**派生规则**（实现必须是确定性函数，不得逐码手写分支）：

| `surface` | `retryClass` | 主按钮 | 说明 |
|---|---|---|---|
| `blocker` | `none` | 重新检查（只读） | 外部状态解除后再查；不提供重试 |
| `blocker` | `after-action` | 重新检查（只读） | 用户先解除外部状态（关其他 Host、等空闲） |
| `blocker` | `only-recover` | 核对并恢复（`recover`） | **不渲染**重试按钮 |
| `blocker` | `new-attempt` | 重新预览并准备新包 | 需新的人工确认；`REVIEW_STALE` 例外为“重新审核” |
| `blocker` | `same-attempt` | 重新连接（同 `attemptId` 有界重投） | 仅传输类 |
| `terminal` | `new-attempt` | 重新预览 | 新事务 |
| `terminal` | 其他 | 重新检查（只读） | 环境类（平台/日志/脱敏/信任） |
| `rpc-error` | `only-recover` | 核对并恢复（`recover`） | 结果不明或附加失败 |
| `rpc-error` | `same-attempt` | 重新连接 | 不推进阶段 |
| `rpc-error` | `none` | 重新检查（必须刷新） | 如 `IDEMPOTENCY_CONFLICT` |
| `warning` | — | **不改变主按钮** | 常驻提示条；不得取代任何 blocker/terminal |

`HND-UX-06b`（MUST）：`costRisk ∈ {model, duplicate-model}` 时，主按钮与其确认区必须显示费用提示；`duplicate-model` 必须出现“可能产生重复模型费用”字样（errors.md §1.2、§5）。

`HND-UX-06d`（MUST）：上表规则有且只有一个显式例外——`PACKAGE_HASH_MISMATCH`（`retryClass = none`）的主按钮为“重新预览并准备新包”。理由：协议禁止的是**在同一 Continue 上重试**，而“新 Prepare + 新审核”属于新事务；UI 必须在详情中写明这一点，不得让用户以为是在重试旧操作。

`HND-UX-06c`（MUST）：`TransactionView.recovery.reasonCode` 决定 `S6` 的一句话原因；`recovery.expectedIdentity` 必须以短 id 展示（审计用），不得显示完整 UUID。

### 4.2 必需的九种情形（映射到协议码）

| 情形（协议码） | 一句话原因 | 唯一主动作 | 禁止动作 |
|---|---|---|---|
| **custom/Auto**<br>`POLICY_UNSUPPORTED`（blocker / none） | 来源会话使用 custom 或 Auto 权限，无法复制成可验证的子会话策略。 | **重新检查**（只读）<br>详情按 `details` 显示 `sandboxMode`/`approval`/`presetKind`，并给出修复步骤：改成具名预设后重查。 | 自动选择默认策略；复制或改写 custom 策略；阻断下仍执行 Prepare/Continue；改 `cordis.patch.yml` 提权；渲染“忽略并继续”。 |
| **cwd / workspace 不匹配**<br>`SOURCE_CWD_MISMATCH`（blocker / none） | 当前会话 cwd 不是 Workspace 根目录，v1 不支持 worktree 或子目录。 | **重新检查**（只读）<br>详情按 `cwdMode`（`workspace-subdir` / `outside-workspace` / `ambiguous`）给出对应修复步骤。 | 自动 `cd` 或切换会话；静默回退到 Workspace 根写入；在子目录写包；为此新建第二个 Session。 |
| **只读来源**<br>`SANDBOX_DENIED`（blocker / none） | 来源会话是只读的：可以预览，但没有可强制执行的写入策略。 | **重新检查**（只读）<br>详情显示 `mode`/`operation`/`pathRel`；预览摘要仍展示。 | 提升 sandbox 权限；申请一次性写例外；只读下强行 Prepare；把包写到 Workspace 之外；引导关闭沙箱。 |
| **非 macOS**<br>`PLATFORM_UNSUPPORTED`（terminal / none） | 首次发布仅支持经测试的 macOS，当前平台未验证。 | **重新检查**（只读）<br>详情显示 `platform`/`arch`/`dshVersion`。 | 静默继续“试试看”；宣称该平台受支持；降级为无门禁；把平台写进兼容性声明。 |
| **租约冲突 · 他 Host**<br>`LEASE_ACTIVE`（blocker / after-action） | 另一个 Host 持有活动租约，本插件不支持多 Host 并发。 | **重新检查**（只读）<br>详情显示 `hostInstanceId` 短 id 与 `expiresAt`。 | 抢占或等超时接管；新建第二个事务；伪造 fencing；自动 recover 他方租约。 |
| **租约冲突 · 本方失效**<br>`LEASE_LOST`（blocker / only-recover） | 本操作的租约/fencing 已失效，需要显式核对。 | **核对并恢复**（`recover`） | 超时自动抢占；凭内存保护推进；重复创建子会话；跳过核对直接 Continue。 |
| **source-advanced**<br>`SOURCE_ADVANCED`（blocker→warning / new-attempt） | 来源会话在审核之后已推进，当前包不能自动继续。 | **重新预览并准备新包** | 用旧包 Continue；自动重试 Continue；原地更新旧包；静默删除旧包；把旧包标记为“仍可用”。 |
| **summary unknown**<br>`SUMMARY_OUTCOME_UNKNOWN`（blocker / only-recover / costRisk `duplicate-model`） | 上一次摘要调用的结果不明，可能已经产生模型费用。 | **核对并恢复**（`recover`；若选择重新生成须二次确认并再次提示费用） | 自动重试模型调用；直接 Continue；把上次草稿当成功；未核对前再次 Prepare。 |
| **checkpoint missed**<br>`CHECKPOINT_MISSED`（blocker / only-recover） | 子会话检查点未能在提示之前提交，自动继续已阻断。 | **核对并恢复**（`recover`）<br>核对确认无法继续后，主按钮才变为**放弃本次交接（保留包）**。 | 重试 Continue；把“子会话能读包文件”当就绪回退；手动注入检查点；因 `prompt accepted` 判定 ready；自动发第二条提示。 |
| **package hash mismatch**<br>`PACKAGE_HASH_MISMATCH`（blocker / none） | 包内容与审核时的哈希不一致。 | **重新预览并准备新包**（新事务，重新审核；不是对同一 Continue 的重试） | 以当前字节继续；静默修复或覆盖包；在相同 `packageHash` 下重生成；删旧包“重来”。 |

### 4.3 其余协议码的动作类别

下表只列“规则不足以推导”的例外与关键禁止项；其余码按 §4.1 规则自动派生。

| 协议码 | surface / retryClass | 一句话原因（要点） | 关键禁止 |
|---|---|---|---|
| `SOURCE_BUSY` | blocker / after-action | 来源会话正在运行或维护占用。 | 打断 turn；强制 Prepare。 |
| `SOURCE_PENDING_INPUT` | blocker / after-action | 有未处理 inbox 或待答 question/approval。 | 自动清空 inbox；代答。 |
| `SOURCE_EMPTY` | blocker / none | 来源没有可用的模型可见消息面。 | 编造摘要；用空白历史准备。 |
| `SOURCE_SUBAGENT` | blocker / none | 来源是 subagent Session。 | 视为普通来源；跳过血缘检查。 |
| `SESSION_LOG_UNREADABLE` | terminal / none | Session 日志缺失、损坏或 schema 未知。 | 猜测内容；用缓存重建；自动迁移。 |
| `PACKAGE_INVALID` | blocker / new-attempt | 包 schema/产物/提交标记/渲染配置非法。 | 以不完整包继续；跳过校验；把 Markdown 当有效包。 |
| `PACKAGE_CONFLICT` | blocker / none | 部分写入、重复提交或目录冲突。 | 覆盖冲突文件；自动清理；静默合并。 |
| `PACKAGE_MISSING` | blocker / none | 包目录、`COMMITTED.json` 或必需产物缺失。 | 用别的包顶替；凭缓存继续。 |
| `PACKAGE_TOO_LARGE` | blocker / none | 包体积或产物数超上限。 | 截断产物；跳过校验。 |
| `RETENTION_LIMIT_EXCEEDED` | blocker / none | journal 达保留上限，需显式清理。 | 静默删除旧事务；丢弃未决 attempt；跳过清理直接新事务。 |
| `REVIEW_STALE` | blocker / new-attempt | 批准对象摘要与当前重算值不一致。 | 用旧批准继续；自动重新批准。 |
| `POLICY_ESCALATION` | blocker / none | 子会话 sandbox/approval 宽于父会话。 | 接受更宽权限；改写对比结果。 |
| `CHILD_POLICY_MISMATCH` | blocker / none | 应用后子会话有效策略与预期不符。 | 忽略不匹配；继续提示。 |
| `IDEMPOTENCY_CONFLICT` | rpc-error / none | 同一 `attemptId` 绑定了不同参数摘要。 | 自动换 id 重投；静默覆盖。 |
| `CHILD_IDENTITY_AMBIGUOUS` | blocker / only-recover | 子会话 id/血缘/所有权无法唯一确认。 | 再建一个；猜测身份；自动采纳未知子会话。 |
| `PROMPT_OUTCOME_UNKNOWN` | blocker / only-recover | 提示是否被受理无法确认。 | 盲目重发；重建子会话；凭日志缺失判定未发生。 |
| `WORKSPACE_ATTACH_FAILED` | rpc-error / only-recover | 附加 Workspace / 重读成员关系失败。 | 重复创建子会话/检查点。 |
| `JOURNAL_WRITE_FAILED` | rpc-error / same-attempt | journal/KV 写入失败，无副作用提交。 | 无界重试；跳过 journal。 |
| `JOURNAL_VERSION_UNSUPPORTED` | terminal / none | journal/schema 版本未知。 | 自动迁移；降级读取；覆盖或删除日志。 |
| `REMOTE_UNAVAILABLE` | rpc-error / same-attempt（有界） | Remote 不可达、超时或流中断。 | 本地伪造状态；离线写；无界重投。 |
| `SUMMARY_CAPACITY_UNAVAILABLE` | blocker / none | 无法满足最小输入/输出预算。 | 超预算发送；自动换 provider；截断后静默发送。 |
| `SUMMARY_TIMEOUT` | blocker / only-recover / `duplicate-model` | 摘要调用超时，可能已分发。 | 自动重试模型；把超时当未发生。 |
| `SUMMARY_SCHEMA_INVALID` | terminal / new-attempt / `duplicate-model` | 模型输出无法安全解析或超修正预算。 | 回显原始输出；跳过校验；把部分结果当成功。 |
| `EVIDENCE_INVALID` | terminal / new-attempt | ref/seq/quote/hash/信任校验失败。 | 忽略无效证据；`observed` 静默降级后通过。 |
| `TRUST_VIOLATION` | terminal / none | 声明类型、取代关系或权威边界被违反。 | 渲染为可执行建议；让工具/助手覆盖用户约束。 |
| `REDACTION_FAILED` | terminal / none | 脱敏扫描器缺失/版本不符/命中失败。 | 跳过脱敏；降级为“只打日志”。 |
| `USER_CANCELLED` | terminal / new-attempt | 用户显式取消/放弃。 | 自动恢复；把取消当可重试失败。 |

### 4.4 非阻断状态的主按钮

| 状态 | 唯一主动作 | 备注 |
|---|---|---|
| `S0 bootstrapping` | 无 | `aria-busy="true"`，只播报“正在检查” |
| `S2 ready` | 准备交接包（`actions[prepare]`） | 点击前必须已展示 `actions.cost` 与 `approvalDigest` 对应内容 |
| `S3 preparing` | 放弃本次交接（`abandon`） | 破坏性动作，内联确认一次 |
| `S4 prepared` | 继续到新会话（`continue`） | 需 `package.reviewState === "current"` 且审核面板已渲染（§5） |
| `S5 continuing` | 放弃本次交接 | 若 `inProgress`，仅允许只读 `status` 轮询 |
| `S6 recovery-required` | 核对并恢复（`recover`） | 费用提示按 `costRisk` 显示 |
| `S7 continuation-ready` | 打开新会话（`markOpened`） | 次链接“留在当前会话” |
| `S8 opened` | 无（终态回执） | 仅保留“打开包目录” |
| `S9 staying` | 打开新会话 | 常驻风险提示，不自动导航 |
| `S10 failed` / `S11 abandoned` | 重新预览（新事务） | 旧事务不复活 |

`HND-UX-07`（MUST）：`S3/S5` 的“放弃”在视觉与语义上都是破坏性动作，使用 `aria-describedby` 说明“不会删除包或会话”，且需要一次内联确认（不是系统弹窗）。

---

## 5. Prepare 审核视图

`HND-UX-08`（MUST）：`S4` 必须能打开审核面板；`continue` 按钮在审核面板首次渲染之前不可用，避免“看不见包就点继续”。

### 5.1 面板结构

```text
审核交接包 · {slug}
{provider}/{model} · 估算输入 {tokens} tokens · 脱敏 {findings} 处 · 超时 {timeoutMs}ms
包哈希 {hashPrefix}…  [复制哈希]
⚠ 存在 {n} 条未验证或推断内容，请人工核对第 6 节约束。        ← 条件显示

[全部展开] [全部折叠]
▸ 1 目标与当前状态            已验证 {a} · 推断 {b} · 未验证 {c}
▸ 2 决策及理由                已验证 {a} · 推断 {b} · 未验证 {c}
▸ 3 已被取代或尚未解决的早期结论
▸ 4 代码/工作区观察
▸ 5 后续操作                  （用户指令 {x} / 建议操作 {y} / 引用证据 {z}）
▸ 6 约束与禁止事项

包目录  {handoffDir}/{slug}/     [打开包目录] [复制路径]

[ 继续到新会话 ]                     ← 唯一主按钮
```

### 5.2 六节可展开

| 要求 | 规格 |
|---|---|
| 节数与顺序 | 固定六节，顺序固定（DESIGN §4.6），不得增删或重排 |
| 默认状态 | **六节全部折叠**（避免超长页面与焦点跳动） |
| 折叠控件 | `<h5>` 内 `<button aria-expanded="false" aria-controls="sec-N">`；面板 `role="region" aria-labelledby="sec-N-title"` |
| 计数徽标 | 每节标题右侧显示 `已验证/推断/未验证/证据` 计数；计数为 0 时仍显示 `0`，不隐藏 |
| 空节 | 显示“本节无条目”，不得因为空而隐藏 |
| 批量操作 | `全部展开` / `全部折叠` 两个按钮；焦点保持在触发按钮 |
| 键盘 | `Tab` 进入、`Enter`/`Space` 切换；**不要求**方向键（这是 disclosure，不是 tablist） |
| 状态保持 | 展开状态只保留在本窗口本次查看内；`packageHash` 变化时全部折叠并重置 |
| 非批准语义 | 展开/折叠**不构成批准**；不得记录为审核完成回执 |
| 第 6 节 | 始终显示 `约束与禁止事项`；不得因内容为空而省略（安全优先） |

### 5.3 逐条 evidence 折叠

`HND-UX-09`（MUST）：证据折叠粒度为**单条声明**，不是单节、不是整个包。

声明行结构：

```text
[badge: 已验证 | 推断 | 未验证]  声明正文（包 locale）
  推断 → 理由：{rationale}
  未验证 → 待确认：{question}
  [证据 ({n}) ⌄]                       ← 该声明自己的 disclosure
    · [用户消息 #12] “{quote 原文，默认 3 行}” [展开全文] {quoteSha256 前 8 位}
    · [工具观察 #31] …  [不可信历史] badge
    · [文件观察] src/foo.ts · {fileSha256 前 8 位}
```

| 要求 | 规格 |
|---|---|
| 粒度 | 每条声明一个 `aria-expanded` 触发按钮；`n` = 该声明的证据条数；`n=0` 的 `unverified` 允许无按钮 |
| 引文语言 | 引文保留**原文**，容器加 `lang` 属性（`lang="zh-Hans"` 或 `lang="en"`），不得翻译（见 §10） |
| 引文长度 | 默认截断 3 行（CSS clamp），提供“展开全文”；展开必须是 `aria-expanded`，不是 `title` |
| 信任标记 | `tool-observation` 必须显示“不可信历史”徽标；`assistant-assertion` 显示“助手曾如此声称”；`file-observation` 显示相对路径 + `fileSha256` 前缀 |
| 哈希 | 只显示前 8 位 + `…`；完整值可复制，但不进入日志与公开证据 |
| 渲染安全 | 证据是**数据**：纯文本渲染，禁止 Markdown/HTML/链接化（DESIGN §6.3）；不得提供“按此执行”按钮 |
| 折叠状态 | 折叠时 `aria-expanded="false"` 且内容从可访问树隐藏（`hidden`），不得只靠 CSS 隐藏 |

### 5.4 打开 packagePath

| 要求 | 规格 |
|---|---|
| 显示 | 卡片内只显示 Workspace 相对路径 `{handoffDir}/{slug}/` |
| 动作 1 | `[打开包目录]`：若 Host 提供“在文件管理器显示”的能力则调用；失败降级为复制 + 文本提示“无法自动打开，路径已复制” |
| 动作 2 | `[复制路径]`：复制**绝对路径**到剪贴板（本机使用），不写入日志、不进入公开证据、不加遥测 |
| 无副作用 | 打开/复制**不得**改变任何事务状态、不得写入包、不得触发 Remote 写调用（测试断言写调用计数 = 0） |
| 能力缺失 | 若环境无“显示”能力，按钮**不渲染**（只显示文本路径），不得渲染不可用按钮 |
| 敏感路径 | 相对路径中的目录名受固定字面量 `handoff` 与防碰撞 slug 约束（DESIGN §4.1）；不得把绝对 cwd 显示在卡片可见区 |
| 错误文案 | 打开失败的错误文案不得包含绝对路径或原始系统错误（§11） |

---

## 6. Continue 审核视图

`HND-UX-10`（MUST）：点击 Continue 之前，用户必须已看到“将创建什么、以什么权限、用什么模型、cwd 在哪”。

| 行 | 内容 | 缺失时的行为 |
|---|---|---|
| 子会话权限 | sandbox 模式 + approval 模式（两者都要） | 不一致/缺失 → 阻断，不放行 |
| 模型 | `{provider}/{model}` | 无法验证 → 阻断 |
| Agent 预设 | 具名预设 id；不可解析 → 阻断 | 显示“未能验证”，禁用 Continue |
| cwd | Workspace 相对显示 `.`（v1 要求 == Workspace 根） | 不匹配 → `SOURCE_CWD_MISMATCH` |
| 父会话 | 短 id（前 8 位）+ 血缘说明 | 缺失 → 阻断 |
| 检查点 | `已提交 seq {n}` / `待提交` / `未就绪` | 非“已提交” → 不放行 |
| 成本与副作用 | “继续会立即启动子会话并发送提示” | 必须常显 |
| 并发警告 | “不要让两个会话同时修改同一工作树” | 必须常显 |

`HND-UX-11`（MUST）：子会话权限摘要必须**同时**显示 sandbox 与 approval；只显示其中一个视为泄漏风险，因为 approval 的 `never` 并不比 `ask` 更严格（DESIGN §6.5）。

`HND-UX-12`（MUST NOT）：审核视图不得提供“修改包/修改检查点/编辑权限”的入口。包的修改只能通过“重新 Prepare”这一独立事务发生。

---

## 7. Open 与 Stay

### 7.1 Open

| 要求 | 规格 |
|---|---|
| 显示 | `S7` 显示“延续已就绪”、子会话短 id、`checkpoint 已提交`、`提示已受理`，并明示“**提示已受理不代表模型已成功**” |
| 主按钮 | 打开新会话 |
| 导航 | 只有点击的窗口导航；`markOpened` 是回执，不是导航指令（DESIGN §7.5） |
| ack 失败 | 仍显示 `S7` 语义并加“已打开，未记录回执”；只能重试 ack，不得重建会话/重发提示 |
| 已打开 | `S8` 不再提供“打开”按钮；只保留“打开包目录” |

### 7.2 Stay 风险

`HND-UX-13`（MUST）：`Stay` 的语义必须在 UI 上说清楚，且风险提示在 `S9` **每次**呈现时都显示，不得只在首次显示。

| 要求 | 规格 |
|---|---|
| 语义 | “留在当前会话”不会停止已受理的子会话 |
| 常显警告 | “新会话仍在运行；不要让两个会话同时修改同一工作树。” |
| 运行状态 | 若子会话正在运行，显示“子会话运行中”，且**不得**显示“已成功”或“已完成” |
| 提供出口 | 保留“打开新会话”按钮（随时可切过去） |
| 不自动跟随 | 不自动导航；不因为 Stay 而关闭子会话 |
| 取消是独立操作 | 取消/归档/删除子会话需要单独的显式确认，不属于 Stay 的语义（DESIGN §7.5） |
| 父会话推进 | 若父会话产生新消息，显示“父会话已推进，子会话不会追平” |

---

## 8. 多窗口

`HND-UX-14`（MUST）：多窗口共享同一个 Host 事务；UI 只能是观察者，不能各自推进。

| 场景 | 规定行为 |
|---|---|
| 窗口 A 点击 Prepare | 窗口 B 经只读刷新显示 `S3`，`actionOwner = remote`，所有可写按钮不可用，播报一次“另一个窗口正在执行此交接。” |
| 同一人工确认被重投 | 复用同一 `attemptId`；Host 返回同一结果；UI 不得显示“失败” |
| 两个窗口同时点击同一操作 | 后到者加入既有操作（Host 串行化）；不得出现两条事务、两个子会话 |
| 参数摘要不同 | 返回 `IDEMPOTENCY_CONFLICT`（rpc-error）；UI 显示“先核对状态”，**不得**自动重试或自动换 id |
| 导航 | 只有执行点击的窗口导航；其他窗口显示“已在另一个窗口打开”，不得导航、不得重复 ack |
| 窗口重连 | 先做只读 `status`，不得从缓存乐观渲染 `S4` 及之后 |
| 关闭/重开 | 无粘性本地状态；状态一律来自 Host |
| 播报 | 多窗口提示在 live region 播报一次，文本变化才重播（INV-12） |

`HND-UX-15`（MUST NOT）：不得用本地状态判断“是否已有操作在跑”；必须读 Host。不得为了让 UI 好看而在窗口间广播“假进度”。

---

## 9. 无障碍

### 9.1 键盘可达

| 控件 | 键 | 行为 |
|---|---|---|
| 主按钮 | `Tab` + `Enter` / `Space` | 触发；`aria-disabled` 时不触发但可聚焦 |
| 次链接（查看详情/打开包目录） | `Tab` + `Enter` | 无副作用；Enter 触发 |
| 六节 disclosure | `Tab` + `Enter` / `Space` | 展开/折叠；焦点留在触发按钮 |
| 全部展开/折叠 | 同上 | 焦点留在触发按钮 |
| 证据 disclosure | 同上 | 折叠时焦点不得留在被隐藏内容里：若焦点在内部则先移回触发按钮 |
| “放弃”内联确认 | `Tab` + `Enter`；`Esc` 取消 | `Esc` 关闭确认并把焦点还给“放弃” |
| 无键盘陷阱 | — | 审核面板不是 modal，`Tab` 可正常离开卡片（2.1.2） |
| 显式豁免 | 不提供方向键语义 | `disclosure` 不需要方向键；测试不得要求 |

`HND-UX-16`（MUST）：所有功能可达必须只用键盘完成一次完整链路：`ready → prepare → 审核 → continue → open`。

### 9.2 焦点管理

| 时机 | 规则 |
|---|---|
| 卡片首次渲染 | **不抢焦点**；不 `autofocus` |
| 异步阶段开始 | 焦点留在触发按钮（按钮变 `aria-disabled` 但仍可聚焦） |
| 进入 `S4`（审核可看） | 焦点移到审核面板标题 `h4[tabindex="-1"]`，并播报 |
| 进入 `S6`（需核对） | 若由用户点击引起，焦点移到状态标题；若由后台观察引起，只播报、不移动焦点 |
| 进入 `S7 / S8` | 焦点移到状态标题；`S8` 导航后不再抢焦点 |
| 状态切换导致原按钮消失 | 焦点移到新状态标题，**不得**移到破坏性按钮 |
| `recovery-required` 出现 | 不自动聚焦“核对并恢复”以外的按钮；绝不默认聚焦破坏性动作 |
| 折叠含焦点的区域 | 先把焦点移回触发按钮，再隐藏内容 |
| 焦点可见 | 2px 实线 outline，与相邻背景对比 ≥3:1；不得 `outline: none`（2.4.7） |
| 焦点不被遮挡 | 若卡片处于 sticky 区域，滚动后焦点元素不得被遮挡（2.4.11） |

### 9.3 aria-live

| 要求 | 规格 |
|---|---|
| 区域数量 | **一个** live region，位于 StatusLine，`role="status"`、`aria-live="polite"`、`aria-atomic="true"` |
| 播报内容 | 只播报一句话状态（原因或结果），不播报整张卡片 |
| assertive | **禁止**使用 `aria-live="assertive"` 与 `role="alert"`（避免打断屏幕阅读器；失败也走 polite + 焦点移动） |
| 合并 | 1s 内的多次变化只播报最终态（INV-12） |
| 去重 | 文本未变化不重复播报 |
| busy | 异步阶段容器 `aria-busy="true"`，完成后移除 |
| 进度 | `role="progressbar"` + `aria-valuetext`；不确定进度用文本“正在生成交接包”，不依赖旋转动画 |
| 错误关联 | 错误文本通过 `aria-describedby` 关联到相关按钮/区域，并随焦点播报 |
| 状态徽标 | 徽标文本可读（`aria-hidden` 仅用于纯装饰） |

### 9.4 WCAG 2.2 AA 映射

`HND-UX-17`（MUST）：以下准则逐条满足，且每条有对应测试（§12）。

| 准则 | 要求在本卡片中的落点 | 测试方法 |
|---|---|---|
| 1.3.1 信息与关系 | 标题层级 h3→h4→h5；disclosure 用 `aria-expanded`/`aria-controls` | axe + DOM 断言 |
| 1.4.1 不只靠颜色 | 状态同时有文本徽标 + 图标 | 人工 + 去色截图 |
| 1.4.3 对比度（≥4.5:1 / 大字≥3:1） | 正文、徽标、提示条 | 对比度扫描 |
| 1.4.4 文本缩放 200% | 一句话原因可换行，不截断 | 200% 缩放走查 |
| 1.4.10 回流（320px） | 单列、无横向滚动 | 320px 视口截图 |
| 1.4.11 非文本对比 ≥3:1 | 按钮边框、徽标、焦点环 | 对比度扫描 |
| 2.1.1 键盘 | 全链路键盘可达 | 键盘脚本 |
| 2.1.2 无键盘陷阱 | 非 modal；`Tab` 可离开 | 键盘脚本 |
| 2.2.2 暂停/停止/隐藏 | 无自动播放、无闪烁；进度有文本 | 代码审查 |
| 2.4.3 焦点顺序 | 与视觉顺序一致 | 键盘脚本记录 |
| 2.4.6 标题与标签 | 每节有可读标题；按钮名可读 | axe |
| 2.4.7 焦点可见 | 自定义 outline ≥3:1、2px | 截图 + 计算 |
| **2.4.11 焦点不被遮挡（AA）** | sticky 容器下焦点不被覆盖 | 滚动后截图 |
| 2.5.7 拖动操作（AA） | 无拖动交互 | 代码审查 |
| **2.5.8 目标尺寸（AA，≥24×24 CSS px）** | 所有按钮/链接 ≥24px；主按钮建议 ≥44px | DOM 尺寸断言 |
| 3.2.2 输入时不变更上下文 | 不做“一展开就提交”；展开不改变状态 | 状态机测试 |
| **3.2.6 一致的帮助（A）** | “查看详情”在卡片固定位置 | DOM 断言 |
| 3.3.1 错误识别 | 错误码 + 一句话原因 + 安全下一步 | 文案测试 |
| 3.3.3 错误建议 | 阻断态必须给出修复步骤 | 文案完整性测试 |
| **3.3.7 冗余录入（A）** | 不要求重新输入/重新粘贴包哈希；审核状态自动带入 | 手动链路 |
| 3.3.8 无障碍认证（AA） | 不适用（无登录） | 声明不适用并记录 |
| 4.1.2 名称/角色/值 | 按钮名与行为一致，`aria-pressed` 仅在真正切换时使用 | axe |
| 4.1.3 状态消息 | 一句话状态经 live region 播报 | 屏幕阅读器抽查 |
| 4.1.1 解析 | （WCAG 2.2 已移除该条）不适用 | — |

### 9.5 其他

- 必须支持 forced-colors 下不丢失边框（SHOULD，非 AA 门禁）；
- 不依赖 hover 展示必要信息：所有必要信息都能在键盘焦点下获得；
- 卡片不自动滚动到视野；由用户导航触发。

### 9.6 reduced-motion

`HND-UX-18`（MUST）：

| 要求 | 规格 |
|---|---|
| 查询 | `@media (prefers-reduced-motion: reduce)` 必须覆盖所有动画 |
| 禁用 | 旋转 spinner、位移、淡入淡出 >100ms、平滑滚动、进度条动画 |
| 替代 | 纯文本进度（“正在生成交接包…”）+ 静态进度条；状态变化靠文本 |
| 非 reduce 环境 | 允许 ≤200ms 的透明度过渡；禁止无限循环位移 |
| 闪烁 | 禁止 >3Hz 闪烁 |
| 测试 | 在 `reduce` 下断言无运行中的 CSS animation/transition >100ms；截图与文本快照一致 |

---

## 10. 语言策略

`HND-UX-19`（MUST）：三类 locale 相互独立，不得互相当作默认值。包语言的权威字段是 `content.json.language`，规则见 [protocol/v1/renderer.md](../protocol/v1/renderer.md) §2 与 [protocol/v1/checkpoint.md](../protocol/v1/checkpoint.md) §3；本文只规定 Client 侧行为。

### 10.1 三类 locale

| 对象 | locale 来源 | 是否进入 `packageHash` | 变更后的影响 |
|---|---|---|---|
| **卡片 UI 文案**（标题、原因、按钮、错误、提示） | Host UI locale（`zh` / `en`），由 DSH 注入；不经 `navigator.language` 自行探测；缺失回退 `en` | **否** | 仅重渲染；不改变包、检查点、事务状态；不得触发任何 Remote 写调用 |
| **包正文**（`content.json.language` + `handoff.md` 六节） | **生成时刻**的来源 Session locale，写入 `content.language`；journal 的 `language` 保存该值，恢复/重放 MUST 复用，不得重新解析 | **是**（`content.json` 与 `handoff.md` 字节均被 `packageHash` 覆盖） | 改变即不同字节 → 不同 `packageHash`；旧包保持原语言，不得原地改写 |
| **证据引文 `quote`** | 原文语言 | **是**（参与引文哈希） | **绝不翻译、绝不改写**；翻译会破坏 `quoteSha256` 校验 |
| **检查点 / 提示正文** | 由包内容 + `content.language` 唯一决定（checkpoint.md：不得读取当前 Host locale） | 间接（检查点记录 `packageHash`） | 已提交检查点不得因 UI locale 变化而重写；切换 UI 语言不改变子会话看到的内容 |

### 10.2 是否进入 hash：结论与理由

`HND-UX-20`（MUST）：

1. **包语言必须进入 hash。** 理由：一致性——`content.json` 的规范化字节与 `handoff.md` 字节都被 `packageHash` 覆盖，语言是包语义的一部分；若不锁定，同一 `packageHash` 在重渲染时可能产生语言歧义，破坏“审核的就是执行的”。
2. **UI locale 不进入 hash。** 理由：UI 语言只是呈现层，进入 hash 会让“用户换语言”变成“包失效”，违反最小惊讶与幂等。
3. **包语言字段必须单一来源**：以 `content.language` 为准；不得由 Client 依据 Host 当前 locale 临时推导渲染语言。
4. **不支持语言的渲染回退**：`content.language` 是 BCP-47 标签；模板选择按 renderer §2：`en`/`en-*` → `en`，`zh-Hant*`/`zh-TW`/`zh-HK`/`zh-MO` → `en` + `localeFallback`，其他 `zh*` → `zh-CN`，其他 → `en` + `localeFallback`。Client **不得**自行回退或改写已提交字节。
5. **规范化**：`content.language` 按 schema 的 BCP-47 pattern 校验；按 canonicalization 规则参与字节哈希，不做隐式大小写折叠或 Unicode 归一化。UI 只读取 Host 已计算字段。

### 10.3 混排与语言标注

`HND-UX-21`（MUST）：

- 引文可能与 UI 语言不同；每个引文容器必须带正确的 `lang` 属性（如 `lang="en"`），屏幕阅读器才能用正确语音朗读；
- 声明正文用包 locale；UI 徽标用 UI locale。同一行可能出现两种语言，这是允许的，且必须保持各段 `lang` 正确；
- 数字、日期、token 估算按 UI locale 格式化显示，但底层值不变；复制出的哈希/ID 始终是原始 ASCII；
- 禁止把 UI locale 变化当作“重新生成文案内容”的触发条件；UI 文案变化不得写回包或检查点。

### 10.4 测试

| 测试 | 断言 |
|---|---|
| UI locale 切换 | `packageHash` 不变；已提交检查点/提示字节不变；Remote 写调用计数 = 0 |
| 包 locale 不同 | 同一内容 `en` / `zh-Hans` 生成不同 `packageHash`；旧包不被改写 |
| 引文语言 | 引文容器 `lang` 与原文一致；内容逐字未变 |
| 回退规则 | `zh-TW` → `en` 且 `localeFallback: true`；已存储非法值 → `PACKAGE_INVALID`，Client 不自行回退 |
| 恢复/重放 | 用 journal 中存储的 `content.language`，不重新解析；Host locale 改变后重渲染字节一致 |
| 缺键 | CI 失败，不出现硬编码兜底 |

---

## 11. 错误文案不泄漏原始内容

`HND-UX-22`（MUST）：所有面向用户的错误文本只能是“稳定错误码 + 一句话原因 + 安全下一步”的组合，且占位符必须来自白名单。错误信封字段语义以 [protocol/v1/errors.md](../protocol/v1/errors.md) §1 为准：`message` 已本地化、已脱敏、≤500 字符；`code`/`details`/`retryable`/`retryClass`/`costRisk`/`surface` 与 locale 无关。

### 11.1 插值白名单

只允许（与 errors.md §6 `details` 白名单一致）：

- 稳定错误码（枚举）；
- 计数（`findings`、`claims`、`tokens`、`seq`、`artifactCount`）；
- 受控枚举（sandbox 模式、approval 模式、`busyKind`、`cwdMode`、`reason` 枚举、provider 路由 id、模型 id）；
- 哈希前缀（≤12 位）；
- Workspace 相对路径中的 `{handoffDir}/{slug}`；
- 短 id 前缀（≤8 位，后接 `…`）；
- `details` 中已声明的数值字段（如 `contextWindow`、`inputBudget`、`sizeBytes`、`limitBytes`）。

Client 渲染前必须按码校验 `details` 的键集合；出现未知键即视为 Host 缺陷：**不渲染该键**，并记录诊断（errors.md §6“未知键被拒收”）。

### 11.2 明令禁止出现在错误文案与“复制诊断”中的数据

| 禁止 | 示例形式 | 原因 |
|---|---|---|
| 原始 provider 错误 | HTTP 状态体、鉴权错误原文 | 可能含 token/内部端点 |
| 模型原始输出 | 未通过 schema 的文本 | 可能含来源内容与编造事实 |
| 来源用户内容 | 用户消息原文、文件内容片段 | 隐私；且错误面无需展示 |
| 引文原文 | `quote` 全文 | 只允许在审核面板证据区展示 |
| 绝对路径 / 用户名 / 主机名 | `/Users/...` | 隐私；公开证据禁止 |
| 完整 Session / handoff id | 全长 UUID | 只需前缀用于对账；必要时改用哈希 |
| 堆栈 / 内部符号 | 异常栈 | 无诊断价值且泄漏实现 |
| 令牌样式字符串 | `sk-…`、`Bearer …` | 直接泄漏 |
| 未脱敏 canary | 测试诱饵串 | 直接泄漏 |

### 11.3 机制

1. Host 侧先脱敏再返回错误信封（DESIGN §6.2 第 5 点：面向用户的错误在脱敏范围内；errors.md §1）；
2. Client 侧再做一次渲染前检查：若插值值不在白名单类型内，**丢弃该插值**并显示通用占位，不渲染原值；
3. `复制诊断` 是显式动作，复制内容只包含：`code`、`stage`、`packageHash` 前缀、时间戳（UTC）、版本号；且必须经过同一脱敏函数；
4. 不得把错误原文写进 `console`/日志后再“隐藏 UI”；日志本身也必须脱敏；
5. 失败一律 fail closed：宁可少信息，不得多泄漏；
6. `message` 必须回答三件事：发生了什么（安全描述）、当前权威状态、安全的下一步（errors.md §5）；`costRisk ≠ none` 时必须写明“可能产生重复模型费用”。

### 11.4 测试

`HND-UX-23`（MUST）：建立 canary 矩阵，向以下来源逐一注入诱饵串，断言**卡片可见文本、live region 文本、剪贴板内容**均不含 canary：

provider 错误体 / 模型 schema 失败输出 / 用户消息 / 文件内容 / 文件名与目录名 / Session id / 包哈希 / 事务日志 / 依赖文件路径。

---

## 12. 测试方案

### 12.1 自动化

| ID | 测试 | 断言 |
|---|---|---|
| **T-STATE-1** | 迁移表驱动测试 | §2.4 每一行：下一状态、主按钮、live 文本、写调用次数 |
| **T-STATE-2** | 属性测试：随机事件序列 | 不出现“无点击进入 S3/S5/S8”（INV-01）；终态不复活（INV-05） |
| **T-STATE-3** | 幂等 | 双击同一按钮只产生一次 Remote 写调用（INV-03） |
| **T-NOAUTO-1** | 自主性 spy | `mount` / `refresh` / `locale-change` / prop 变化 / 可见性变化下写调用 = 0（HND-UX-02） |
| **T-TEXT-1** | 文案快照 | zh/en 每个状态句存在、长度合规；缺键 CI 失败 |
| **T-TEXT-2** | 禁止内容 | 所有 `reason`/`error` 文本匹配黑名单正则（绝对路径、`sk-`、`Bearer`、堆栈、UUID 全长）为 0 |
| **T-LEAK-1** | canary 矩阵 | 可见文本/live/剪贴板均无 canary（§11.4） |
| **T-A11Y-1** | axe-core | 规则集 `wcag2a`、`wcag2aa`、`wcag22aa`，违规数 = 0（除已登记并获批的例外） |
| **T-A11Y-2** | 结构断言 | disclosure `aria-expanded`/`aria-controls` 成对；live region 唯一且 `polite`；无 `autofocus`；无 `role="alert"` |
| **T-A11Y-3** | 尺寸断言 | 所有可交互元素 boundingRect ≥24×24 CSS px |
| **T-A11Y-4** | reduced-motion | 在 `reduce` 下无 >100ms 的 animation/transition 运行 |
| **T-A11Y-5** | 对比度 | 文本 4.5:1、大文本 3:1、非文本 UI/焦点 3:1；light/dark 两套主题都扫描（1.4.3/1.4.11） |
| **T-A11Y-6** | 焦点顺序 | DOM 顺序 = 视觉顺序；Tab 序列快照固定；无焦点陷阱；焦点可见（2.4.3） |
| **T-I18N-1** | locale 隔离 | UI locale 切换不改 `packageHash`、不写调用；包 locale 改变改 hash |
| **T-I18N-2** | 引文语言 | 引文 `lang` 正确、内容逐字一致 |
| **T-WIN-1** | 双窗口模拟 | 第二窗口不重复发起、不导航、ack 幂等 |
| **T-PKG-1** | 包路径动作 | 打开/复制不产生写调用；能力缺失时不渲染按钮 |
| **T-VIEW-1** | 视图派生 | 给定全部 stage/readiness/blockers fixture，§2.1.1 派生结果正确；`null` 渲染为“未核对”（INV-15） |
| **T-VIEW-2** | 动作一致性 | 写按钮 = Host 唯一 `enabled: true` 写动作；只读刷新是显式例外；`blockers` 与 `actions`/`nextActions` 冲突时不写、显示阻断（INV-14） |
| **T-VIEW-3** | warning 隔离 | `warnings[]` 不改变 stage/主按钮；`SOURCE_ADVANCED` warning 文案与 blocker 文案不同（INV-16） |
| **T-RETRY-1** | 重试语义 | `only-recover` 状态无重试按钮；`after-action` 文案不暗示超时自动恢复；`same-attempt` 用同 `attemptId` 有界重投（INV-13） |
| **T-POLL-1** | 轮询边界 | 仅 `inProgress === true` 时发生 `status` 轮询；退避；`inProgress=false`/不可见即停；全程写调用 = 0（HND-UX-02a） |
| **T-ERR-1** | 错误信封 | `message` ≤500 字符；`details` 未知键被丢弃；`costRisk ≠ none` 文案含重复费用提示；`code` 不参与 locale 变化 |
| **T-ERR-2** | 禁止内容 | 所有 `reason`/`message` 匹配黑名单正则（绝对路径、`sk-`、`Bearer`、堆栈、UUID 全长、用户名）为 0 |

### 12.2 手工（每次发布前，记录证据）

1. **键盘全链路**（12 步）：从卡片标题开始，仅用 `Tab`/`Shift+Tab`/`Enter`/`Space`/`Esc` 完成 `ready → prepare → 审核展开六节 → 展开一条证据 → continue → open`；每步记录焦点位置与 live 播报文本。
2. **屏幕阅读器抽查**（macOS VoiceOver）：确认一句话状态被播报、disclosure 状态可读、证据区被读作数据而非可执行操作。
3. **200% 文本缩放**：一句话原因不截断；按钮不被裁切。
4. **320px 视口**：无横向滚动；审核面板单列。
5. **多窗口**：两个窗口各点一次 Prepare/Continue，确认无重复事务。
6. **降级路径**：模拟“无打开目录能力”“ack 失败”“Remote 超时”，确认文案与主动作符合 §4、§7。
7. **审计可访问名**：每个按钮的可访问名必须包含动作语义（不得只有图标）。
8. **2.4.11 遮挡**：sticky 顶栏/底栏不得覆盖审核标题、主按钮或焦点元素；滚动到首尾各检查一次。
9. **3.2.6 一致帮助**：同一“打开包目录/复制路径”在卡片与详情中的帮助文本和位置一致。
10. **3.3.7 冗余录入**：审核流程不得要求重复输入已由 Host 提供的信息；如存在，记录为豁免并说明。
11. **3.3.8 不适用声明**：本卡片无认证/支付表单，必须在测试记录中显式写“不适用”，不得留空。

---

## 13. DOD（本文档的可验收定义）

- [ ] 卡片只有一个插入点、一张卡片，且不是 modal（HND-UX-00）。
- [ ] 状态机 13 个状态、22 个事件、完整迁移表；属性测试覆盖 INV-01 与 INV-05。
- [ ] 除 `prepare/continue/recover/abandon/open` 五个人工点击外，任何事件都不产生写操作（`stay` 仅本地状态）；`inProgress` 轮询只读且有界（T-NOAUTO-1、T-POLL-1）。
- [ ] 每个状态恰好一个主按钮；写按钮 = Host 唯一 `enabled` 写动作，只读刷新除外；阻断态的禁止动作**不渲染**（T-VIEW-2）。
- [ ] §4.2 的九种必需情形全部实现，且每条都有“一句话原因 + 唯一主动作 + 禁止动作”三重断言；原因码全部来自 `protocol/v1/errors.md`，本文未新增码。
- [ ] §4.1 的派生根规则以数据表实现（surface × retryClass → 主按钮），无逐码手写分支残留。
- [ ] 一句话原因长度合规、单句、无自由文本（T-TEXT-1/T-TEXT-2）。
- [ ] Prepare 审核视图：六节固定顺序、默认折叠、计数徽标、空节占位、全部展开/折叠可用。
- [ ] 逐条 evidence 折叠：每条声明独立 disclosure；引文 `lang` 正确、默认截断、可展开全文、信任徽标齐全。
- [ ] “打开包目录/复制路径”可用且写调用计数 = 0；能力缺失时不渲染不可用按钮。
- [ ] Continue 审核视图同时显示 sandbox 与 approval、模型、预设、cwd、父会话、检查点状态、成本与并发警告。
- [ ] Open 仅在点击本窗口按钮时导航；ack 失败只重试 ack。
- [ ] Stay 每次进入都显示运行中与并发编辑风险；不自动导航、不停止子会话。
- [ ] 多窗口：他窗口发起时本窗口按钮不可用、不重复写、不重复导航、ack 幂等。
- [ ] 键盘全链路 12 步通过；无键盘陷阱；焦点规则（§9.2）逐条验证。
- [ ] 单一 `polite` live region；无 `assertive`/`role="alert"`；1s 合并与去重生效。
- [ ] WCAG 2.2 AA 映射表逐条有测试或明确“不适用”声明；axe 零违规。
- [ ] `prefers-reduced-motion: reduce` 下无动画依赖；状态全部有非动画文本。
- [ ] UI locale / 包 locale / 引文语言 / 检查点语言四者隔离，符合 §10 与 T-I18N-*；`content.language` 在恢复/重放时使用 journal 的 `language` 副本，不重新解析。
- [ ] 语言权威字段只有 `content.language`；Client 只读 Host 视图，不自行解释/回退/双写。
- [ ] 错误文案与“复制诊断”通过 canary 矩阵与 `details` 白名单校验，零泄漏。
- [ ] `null` / `unknown` 一律渲染为“未核对”（T-VIEW-1）。
- [ ] `warnings[]` 不改变 stage 与主按钮；`SOURCE_ADVANCED` 授权后使用 warning 文案（T-VIEW-3）。
- [ ] 文案全部来自 locale 文件，无硬编码；缺键 CI 失败。
- [ ] 实现者仅凭本文即可写出卡片状态机、状态码、文案键、无障碍与 i18n 行为，**不需要自行发明原因码、文案键或字段**（EXECUTION_PLAN §2A S0 DOD）。
- [ ] U 级代码质量达标（CODE_QUALITY §2：单文件 ≤350 行、认知复杂度 ≤15、覆盖率 ≥85%）；文案与状态表用数据表驱动，不用深嵌套。
- [ ] 手工清单 7 项均有证据（截图/录屏/焦点日志），并与 commit 绑定。

---

## 14. 追溯与变更控制

| 本文条目 | DESIGN | EXECUTION_PLAN | PRODUCT_CONTRACT | protocol/v1 |
|---|---|---|---|---|
| 单卡片/单插入点 | §9、§13 | §7 T4 | HND-PROD-01 | remote.md §5/§7 |
| 禁止自主推进 | §9、§0.1(7) | §2 全局不变量、§7 DOD | GR-6 | remote.md §7.2（`inProgress`） |
| 状态与原因码 | §8 | §7 T4 | — | errors.md §4；本文不新增码 |
| 状态派生与视图字段 | §7.1 | §7 T4 | — | remote.md §5、§7.1–7.3 |
| 审核视图与哈希回执 | §4.3、§9 | §7 T4 | AS-2 | remote.md §6；`reviewState` |
| 恢复与不明结果 | §7.6 | §7 T4 | SC-4 | remote.md `recovery`；errors.md §4.4/4.6 |
| 审核前证据折叠 | §4.4–4.6 | §7 T4 | JTBD-3 | content.schema.json、evidence.schema.json |
| 多窗口与导航 | §9、§7.5 | §7 T4 | AM-1 | remote.md §4（`markOpened`）、§8 |
| 语言策略 | §9（Host locale） | §1 locale 文件 | HND-PROD-23 | renderer.md §2；checkpoint.md §3 |
| 错误脱敏与信封 | §6.2、§8 | §2 全局不变量 | GR-2 | errors.md §1、§5、§6 |
| 无障碍 | §9（未细化） | — | HND-PROD-03 | — |

**变更规则**：

- **冻结前提**：本文档是 S0 的冻结对象（EXECUTION_PLAN §2A S0）。冻结后每次修改必须递增版本号，并在 `docs/work-orders/S0.md` 记录差异、受影响的 schema/fixture 与测试。
- 新增原因码 → 必须同时更新：本文 §4、`locale/en.json`、`locale/zh.json`、错误码表与 fixtures；缺一即 CI 失败。
- 修改状态机 → 必须更新迁移表 + 属性测试；删除不变量必须由授权人批准。
- 降低无障碍要求（例如移除 2.4.11 检查）必须显式记录理由与替代措施，且不得低于 WCAG 2.2 AA。
- 修改 locale 进入 hash 的结论（§10.2）属于协议变更，必须走协议评审 + fixtures + 版本说明。
