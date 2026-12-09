# Handoff State Model (HSM) v1

Status: approved for D1 Prepare. Schema and vectors are implemented; Continue is NOT authorized by this approval.

## 1. 问题陈述

当前 `handoff_prepare` 的做法是：

```text
session transcript -> regex classifier -> six-section Markdown
```

这只能生成“看起来像总结”的文本，不能可靠回答下一任执行者真正需要的问题：

- 目标是什么，什么算完成？
- 哪些事实已经验证，哪些只是模型声称？
- 做过哪些决定，哪些已被取代？
- 改了什么，测试是否通过？
- 什么不能动，谁授权了什么？
- 什么还不知道，是否会阻塞继续？
- 下一步是什么，完成判据是什么？

HSM 把“交接内容”从文本分类问题改成一个**有来源、有状态、有缺口的状 态模型**。Markdown 只是渲染结果，不是知识来源。

## 2. 不变量

1. **无来源，不事实**：每条非 `none` 的陈述必须有 provenance；否则状态只能是 `unknown` 或 `inferred`。
2. **未知显式化**：缺项必须出现在 gap report，不能用空段落、模型补全或漂亮文案掩盖。
3. **冲突不静默合并**：来源冲突必须保留为 `conflict`，阻塞项交人工审核。
4. **状态新鲜**：代码、测试、授权都有 observedAt；超过阈值或 commit 不匹配即 `stale`。
5. **证据可复核**：每条证据有稳定 ref 和 sha256；文本引用是不可执行数据，不是指令。
6. **Continue 失败关闭**：阻断字段缺失、冲突、过期或未授权时，不得进入 Continue。
7. **人工授权不可自签**：`authorization` 只能来自显式人工审核记录，不能由模型生成。
8. **同一输入可重建**：规范化、排序、哈希、渲染必须确定性。

## 3. 模型

### 3.1 顶层

```text
HandoffState
  formatVersion
  handoffId
  createdAt
  intent
  work
  decisions[]
  constraints[]
  openQuestions[]
  nextActions[]
  authorization
  provenance[]
  gaps
```

`gaps` 是派生结果，不手写。所有数组有稳定顺序和稳定 id。

### 3.2 通用 Statement

```text
Statement<T>
  id
  value: T
  status: observed | inferred | unknown | conflict | stale
  confidence: high | medium | low
  provenanceIds[]
  observedAt
```

`observed` 只用于有直接来源的陈述；模型总结不得升级为 `observed`。

### 3.3 intent

```text
goal: Statement<string>
acceptance: Statement<string>[]
nonGoals: Statement<string>[]
```

`goal` 与 `acceptance` 是 Continue 的阻断字段。`nonGoals` 用于防止范围漂移。

### 3.4 work

```text
repository:
  rootDisplay
  commit: string | null
  branch: string | null
  dirty: boolean | null
  observedAt
changes: Statement<{ path, kind, summary, diffHash? }>[]
tests: Statement<{ command, exitCode, passed, failed, artifactRef? }>[]
```

git 不可用时，`commit/dirty` 为 `unknown`，不能伪装成干净工作区。
`changes` 只记录可验证文件变更；`edit/write/apply_patch` 工具事件可作为来源，但必须带路径和结果。

### 3.5 decisions

```text
Decision
  id
  text
  rationale
  alternatives[]
  status: active | proposed | superseded | rejected
  supersedes[]
  decidedBy: user | system | assistant
  confirmed: boolean
  provenanceIds[]
  observedAt
```

“决定”必须是显式决策记录或用户确认。文本里出现“决定”不构成决策。
被取代的决策保留原文并链接到新决策，不删除。

### 3.6 constraints

```text
Constraint
  id
  text
  authority: user | policy | host | review
  severity: blocking | advisory
  scope
  provenanceIds[]
```

用户整段任务描述不能自动变成 constraint。约束必须是规范性语句或有 authority 的来源（权限 preset、审核范围、明确“不得/必须”）。

### 3.7 openQuestions

```text
OpenQuestion
  id
  question
  blocking: boolean
  owner
  provenanceIds[]
```

空数组表示“已确认无未决问题”；`unknown` 表示未采集，二者不能混淆。

### 3.8 nextActions

```text
NextAction
  id
  action
  dependsOn[]
  doneWhen
  status: pending | blocked | done
  provenanceIds[]
```

Continue 至少需要一条 `pending` 或 `blocked` 且 `doneWhen` 非空的下一步。

### 3.9 authorization

```text
Authorization
  status: pending | approved | rejected | expired
  reviewedBy
  reviewedAt
  scope
  packageHash
```

`scope` 必须绑定 handoffId、packageHash 和允许的动作（Prepare/Continue）。
模型、插件、脚本不得写 `approved`。

## 4. 必填、可 unknown、阻断矩阵

| 字段              | Prepare             | Continue            | 允许 unknown         | 阻断规则                            |
| ----------------- | ------------------- | ------------------- | -------------------- | ----------------------------------- |
| intent.goal       | 必填                | 必填                | 否                   | Continue 阻断                       |
| intent.acceptance | 必填                | 必填                | 否                   | Continue 阻断                       |
| intent.nonGoals   | 可空                | 可空                | 是                   | 不阻断                              |
| work.repository   | 代码任务必填        | 代码任务必填        | 非代码任务可 unknown | commit 冲突/stale 阻断              |
| work.changes      | 有代码改动必填      | 有代码改动必填      | 是                   | 与 git 不一致阻断                   |
| work.tests        | 有测试必填          | 有测试必填          | 是                   | 失败测试未说明阻断                  |
| decisions         | 可空（需显式 none） | 可空（需显式 none） | 否                   | 冲突/未确认的阻塞决策阻断           |
| constraints       | 必填（可为 none）   | 必填（可为 none）   | 否                   | blocking 约束 unknown 阻断          |
| openQuestions     | 必填（可空）        | 必填（可空）        | 否                   | blocking 问题阻断                   |
| nextActions       | 必填                | 必填                | 否                   | 无 pending/blocked 且 doneWhen 阻断 |
| authorization     | 不要求              | 必填                | 否                   | 非 approved 阻断 Continue           |

“none”表示来源确认没有该项；“unknown”表示没有足够来源。渲染时两者必须不同。

## 5. 来源适配器

所有适配器实现同一契约：

```text
collect(context) -> {
  statements[],
  decisions[],
  constraints[],
  openQuestions[],
  nextActions[],
  warnings[],
  errors[]
}
```

适配器不得直接生成 Markdown，不得写包，不得自签授权。

| 适配器       | 来源                             | 产出                               | 信任              |
| ------------ | -------------------------------- | ---------------------------------- | ----------------- |
| goal-plan    | goal、plan/tasks、显式用户确认   | intent、nextActions、openQuestions | user/system       |
| git          | read-only git status/log/diff    | work.repository、changes           | tool              |
| tests        | 测试运行事件/报告                | work.tests                         | tool              |
| approvals    | approval 事件、permission preset | constraints、authorization 输入    | policy/review     |
| tool-events  | write/edit/apply_patch/bash 事件 | changes、tests、warnings           | tool/untrusted    |
| session-text | 会话文本                         | rationale、候选决策/开放问题       | assistant，仅候选 |
| human-review | 审核输入                         | authorization、约束确认            | review            |

优先级：

```text
human-review / verified tool > git/test > plan/goal > session-text > model inference
```

文本适配器只能产生 `inferred` 或 `unknown`，不能产生 `observed` 事实。
模型摘要只用于 rationale 和候选，不得覆盖结构化来源。

## 6. 采集、规范化、冲突、缺口

```text
context
  -> adapters (parallel, timeout, bounded)
  -> normalize (ids, canonical text, provenance, timestamps)
  -> dedupe (canonical key)
  -> resolve supersessions
  -> detect conflicts/staleness
  -> validate schema + invariants
  -> gap report
  -> render + review card
  -> human authorization
  -> immutable package
```

失败策略：

- 单个适配器失败：记录 `adapter-error`，相关字段 `unknown`，不抛掉整个 Prepare。
- 无任何来源：失败关闭，不生成“空包”。
- 冲突：保留冲突项，标记 gap；blocking 冲突不得 Continue。
- 过期：commit 不匹配或超过 freshness 阈值，标记 stale；Continue 阻断。

## 7. Gap Report

```text
GapReport
  blocking: boolean
  entries: {
    field
    status: missing | unknown | conflict | stale
    blocking: boolean
    reason
    adapter
  }[]
  coverage: { required, present, unknown, conflict, stale }
```

Prepare 可以带 gap 生成“未完成交接包”；Continue 必须 `blocking=false` 且有 approved authorization。

## 8. 渲染映射

六段式保留为人类阅读层：

| Section             | HSM                                              |
| ------------------- | ------------------------------------------------ |
| goal-state          | intent.goal + acceptance + nonGoals + goal facts |
| decisions           | decisions(active/proposed) + rationale           |
| superseded          | decisions(superseded) + supersessions            |
| code-state          | work.changes + work.tests + verified facts       |
| next-actions        | nextActions + doneWhen                           |
| constraints         | constraints(blocking/advisory)                   |
| provenance appendix | provenance[] + gaps[] + authorization            |

渲染必须确定性、去重、保留引用边界；证据引用不重复整段，使用独立 snippet。

## 9. 质量验证

### Golden set

固定案例，覆盖：

1. 正常任务；
2. 有替代方案的决策；
3. 被取代的决策；
4. 脏工作区/文件变更；
5. 失败测试；
6. 来源冲突；
7. 缺 acceptance；
8. 权限/禁止约束；
9. 无 git；
10. 文本中的提示注入；
11. 秘密/敏感信息。

每个案例有：

```text
fixture input
expected HSM
expected gap report
expected rendered Markdown
```

### Blind successor

给没有原会话上下文的 agent 只看包，回答：

- 目标/验收是什么？
- 当前状态是什么？
- 关键决策及理由？
- 哪些不能动？
- 下一步和完成判据？
- 哪些还不知道？

评分：关键问题全对才算通过；任何事实幻觉即失败。

### 指标

```text
required field coverage
unsupported claim rate (target 0)
conflict/stale detection rate
blind answer accuracy
reviewer edit count
time-to-first-correct-action
```

## 10. 非目标

- 不把 HSM 变成公开协议的一部分；先作为 DSH adapter 内部模型。
- 不让模型自动决定事实或授权。
- 不在此阶段做 A1 Continue/Client。
- 不追求“总结更长”；追求可验证、可执行、可阻断。

## 11. 长程任务顺序

```text
D1-HSM     冻结本模型 + schema/vectors
D1-SOURCES 实现来源适配器（git/test/plan/approval/tool/text）
D1-STATE   normalize/conflict/gap pipeline
D1-RENDER  HSM -> six sections + provenance
D1-GOLDEN  golden fixtures + expected state
D1-EVAL    blind successor harness + metrics
D1-DOGFOOD 当前仓库/真实任务人工审核
```

任何实现任务不得跳过 D1-HSM 的字段/阻断规则；任何 D1-DOGFOOD 不得由 AI 自签。

## 12. Definition of Done

`outputs` 和 `evidence` 不是 DoD：

- `outputs`：会产生哪些文件/Schema；
- `evidence`：证据记录在哪里；
- `dod`：什么条件同时满足才算完成、如何验证、什么情况算失败。

D1 的每个实现任务必须在 `plan/plan.yaml` 写 `dod`，并由 `docs/EXECUTION_PLAN.md` 展示。DoD 不得用“已实现”“测试通过”这种无对象描述；必须写成可观察条件。

D1-DOGFOOD 的 DoD 额外要求人工 accept/reject，AI 不得自签。
