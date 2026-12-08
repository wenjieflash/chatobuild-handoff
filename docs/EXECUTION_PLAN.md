# Chatobuild 会话交接 — 执行计划 v2.2

> **状态**：DESIGN v3.2 / S0 规范已通过两轮一致性审查；S0 Work Order passed，等待 G0 后开始 P0/Q0
> **日期**：2026-12-08
> **设计权威来源**：[DESIGN.md](./DESIGN.md)
> **协议规范**：[protocol/v1/README.md](../protocol/v1/README.md)
> **产品/UX**：[PRODUCT_CONTRACT.md](./PRODUCT_CONTRACT.md) · [UX_SPEC.md](./UX_SPEC.md)
> **发布运维**：[OPERATIONS.md](./OPERATIONS.md)
> **代码质量契约**：[CODE_QUALITY.md](../CODE_QUALITY.md)
> **执行模式**：AI 编码代理负责实施、测试、失败分析、修复、文档编写和发布准备。人类负责授权 profile 变更/发布，并判断真实交接质量。

---

## 0. 估算、范围与交付策略

### 0.1 AI 工时，而非人工人日

“AI 有效小时”包括阅读契约、编码、运行测试、诊断失败、重新运行回归以及准备证据。不包括异步外部索引/故障等待，但**包括**因实施缺陷导致的 AI 重试。

| 里程碑 | 新增/累计 AI 小时 | 价值与门禁 |
|---|---:|---|
| **S0 规格硬化工件** | 6–10 | 协议 schema/canonicalization、Remote/error/journal、checkpoint/renderer、发布运维、产品/UX/a11y |
| **P0 产品契约 + Work Order/追溯骨架** | 1–2 | 明确假设、Non-goals、停止条件和需求 ID |
| **Q0 代码质量工具链与基线** | 2–3 | ESLint 复杂度/认知/规模、strict checkJs、architecture、coverage、mutation、quality report |
| **P1 Portable core + 合成/真实包质量验证** | 4–6 | 协议、证据、脱敏、renderer、golden fixtures、S 级质量门槛 |
| **P2 自包含 Skill + GitHub/skills.sh 公开发布** | 5–6 | **Portable v0.1 累计 18–27h**；真实包价值门禁 |
| **D0/T0 DSH 契约探针** | 2–3 | 仅在 Portable 价值通过后启动 |
| **D1 Preview + Prepare-only（含源指纹）** | 3–4 | **DSH 个人可用累计 23–34h**；不自动创建子会话 |
| **A1 自动 Continue + Client + 对账恢复（含 T1 reducer）** | 7–9 | T4 复用既有 core/Prepare，不重复建设 |
| **A2 真实崩溃 + 升级/回滚 + 自动化 dogfood** | 3–5 | 完整质量与恢复门禁 |
| **A3 自动化最终产物/npm/自定义 DSH 索引** | 3–5 | **Automated v1 目标累计 36–53h** |

以上是基于早期验证减少返工的**目标估算**，不是保证。若跳过 Portable 门禁直接建设完整自动化，完整基线按 **38–60h** 估算（含代码质量与规格硬化）。完整自动化总工时不宣称压缩 50%；首次公开价值交付（约 18–27h）相对完整产品仍有约 45–55% 缩减，但不是全部能力。

代码质量不是“最后补测试”：Q0 的 2–3h 是独立工作包；之后每个阶段都必须通过对应质量门槛，不做“先写完、以后清理”。

预计人工主动参与约 **4–7.5 小时**，增加的部分来自 Portable 与自动化两个阶段的独立真实质量门禁；推荐日历窗口仍为 **2–3 周**。并行 agent 可减少部分日历时间，但不减少关键路径、真实使用观察或证据要求。

### 0.2 明确排除的内容

不包括评分/后台建议、自动导航、`changes.patch`、跨 provider 摘要、模型执行工具、Skill→plugin 自动化、第二个 UI slot、多 Host 支持、非 macOS 支持声明或其他 agent 适配器。增加其中任何一项都会使估算失效，并需要制定新计划。

### 0.3 实施纪律

- 使用 ESM JavaScript + JSDoc、JSON Schema、`node:test`；避免不必要的编译技术栈。
- 核心对 `@deepseek-ai/*` 零导入。所有 I/O 均由适配器负责。
- 仅使用公开 DSH 服务；不要子类化 compaction 内部实现。
- 每个外部副作用都有意图、稳定身份、权限检查和恢复决策。
- 仅证明 mock/reducer 状态转换的测试不能作为集成证据。
- 公开声明必须指向实际测试/产物/版本。
- 应先削减范围，而不是削减可靠性、隐私、恢复或产物验证。

---

## 1. 仓库与产物计划

逻辑所有权仍归 Chatobuild。初始公开仓库：`chatobuild-handoff`；不要发布现有 Chatobuild 私有 monorepo 或其历史。

```text
chatobuild-handoff/
├── packages/handoff-core/
│   ├── src/                  # 结构定义、哈希、脱敏、证据、渲染器、reducer
│   ├── test/
│   └── package.json
├── plugins/dsh-session-handoff/
│   ├── index.js / client.js / cordis.patch.yml
│   ├── locale/en.json / locale/zh.json
│   ├── docs/DETAIL.md / icon.svg
│   └── package.json          # 内置并锁定版本的 core；CI 哈希比对
├── protocol/v1/
│   ├── manifest.schema.json / evidence.schema.json
│   └── fixtures/
├── skills/handoff-package/
│   ├── SKILL.md
│   ├── scripts/              # 自包含运行时
│   ├── schema/               # 与发布同步的副本，由 CI 检查
│   ├── templates/
│   └── examples/
├── market/index.json + icons/
├── test/
│   ├── fixtures/             # 仅合成数据
│   ├── integration/
│   └── crash/
├── docs/DESIGN.md / EXECUTION_PLAN.md / verification.md / compatibility.md
├── docs/work-orders/        # 当前阶段自包含实施单，避免每次通读完整设计
├── CODE_QUALITY.md          # 规范性代码质量契约
├── quality/
│   ├── config.json          # tier→路径、阈值、豁免
│   └── waivers.yaml
├── workflow.yaml            # 仅开发编排记忆；不是插件运行时事实源
├── .github/workflows/ci.yml
└── README/LICENSE/NOTICE/CHANGELOG/CONTRIBUTING/SECURITY
```

**产物规则：**插件 tarball 和 Skill 安装树必须在隐藏 checkout 路径的空临时目录中测试。任何回退到 monorepo 源码的行为都视为失败。CI 根据规范协议检查生成的 Skill schema/template。

---

## 2. 阶段门禁与可追溯性

每个任务都按以下格式将结果写入 `docs/verification.md`：

```text
契约/测试 id
DSH + Node + OS + 产物版本 + commit
入口（UI Remote 或斜杠命令）
fixture/profile/Workspace 身份（合成的公开 id）
预期判定标准与实际结果
脱敏失败信息 + 后续处理
```

只有具备证据才能勾选 DOD 复选框。“未测试”、“不适用”和“已通过”是不同状态。证据形成后的代码变更会使受影响的结果失效。

### 需求 ID、Work Order 与开发记忆

一级需求采用稳定 ID：`HND-PROD-*`（价值/范围）、`HND-CORE-*`（协议/渲染）、`HND-SEC-*`（隐私/信任/权限）、`HND-REC-*`（事务/恢复）、`HND-DSH-*`（宿主契约）、`HND-UX-*`（Client/无障碍）、`HND-QUAL-*`（代码质量门禁）、`HND-OPS-*`（内部发布运维控制）、`HND-REL-*`（对外发布承诺）。`HND-OPS-*` 只约束仓库/CI/发布控制，不改写对外能力承诺；对外能力仍由 `HND-REL-*` 表达。每个一级需求链接到设计章节、实现任务、单元测试、端到端测试和真实数据证据。

每个执行阶段只向实现 agent 发放一份 `docs/work-orders/<stage>.md`：

```text
目标与用户需求 ID
本阶段输入/依赖
允许修改的文件
代码质量等级（S/A/U/T）与适用阈值
明确 Non-goals
必须保持的不变量
任务与测试
DOD 和证据位置（含 quality-report 引用）
深读设计锚点
```

`workflow.yaml` 记录 `current_stage`、完成项、开放门禁、待决问题、失效证据和下一动作。跨会话先读它及当前 Work Order，再按需深读完整 DESIGN。它只用于开发编排，不参与插件运行时事务判定。

### 全局发布阻断不变量

- 不得对父会话进行语义变更；明确允许斜杠命令的仅日志记录。
- 不得未经授权扩展权限或替换默认权限。
- 任何 secret canary 都不得进入摘要请求、包、检查点或公开证据。
- 不得对结果不明确的 create/prompt/model 操作盲目重试。
- 不得仅因 `prompt()` 返回 accepted 就将子会话视为 ready。
- 未经用户点击不得导航；React effect 不得自主推进阶段。
- 打包产物不得依赖源码 checkout。
- 任何阶段不得以“功能测试通过”替代 CODE_QUALITY 门槛；S/A 级存在未登记或过期质量豁免时阻断合入/发布。
- 在**当前里程碑**的所有产物均完成并基于同一个 RC 测试之前，不得创建该里程碑的最终发布 tag；Portable 不被未来自动化产物阻塞。

---

## 2A. 快速价值线 — Portable v0.1（累计 18–27h）

### S0 — 规格硬化工件（6–10h，本轮先做）

- [ ] 冻结 `protocol/v1`：content/evidence/manifest/committed/journal schema、canonicalization、conformance vectors（当前已生成，待一致性审查）。
- [ ] 冻结 Remote View/approvalDigest、错误映射、checkpoint/prompt 模板、renderer、source fingerprint（当前已生成，待 schema 对齐）。
- [ ] 审核 [PRODUCT_CONTRACT.md](./PRODUCT_CONTRACT.md)（画像/JTBD/指标/停止条件）、[UX_SPEC.md](./UX_SPEC.md)（审核/错误/键盘/a11y/i18n）、[OPERATIONS.md](./OPERATIONS.md)（供应链/删除/SLO/支持）初稿；通过后候选，G0 标记 frozen。
- [ ] 对所有 schema 做合法/非法样例校验；记录与 DESIGN 的差异并回写主文档（已用 Ajv 2020 复核 content/evidence/manifest；journal 需构造样例）。
- [ ] 建立 `docs/work-orders/S0.md` 和需求追溯矩阵（[docs/TRACEABILITY.md](./TRACEABILITY.md)）。

**DOD**：实现者仅凭冻结的协议文件和 Work Order 就能写出 core、Skill、adapter、Client 的接口，不需要自行发明字段；所有规范有版本、兼容规则和测试向量；S0 文档本身通过项目一致性审查。

### P0 — 产品契约与实施入口（1–2h）

- [ ] 审核 [PRODUCT_CONTRACT.md](./PRODUCT_CONTRACT.md) 的画像、三个 JTBD、MoSCoW、Non-goals、关键假设、替代方案、Drawbacks 和停止条件；G0 后标记 frozen，不在 P0 重写。
- [ ] 建立一级需求 ID、追溯矩阵、`workflow.yaml` 和首个 Work Order；把 S0 的协议/UX/运维需求链接入矩阵。
- [ ] 明确 Portable v0.1 只做 L0，不承诺 DSH 自动 Session 或其他 Agent 自动化。

**DOD**：用户确认首个公开价值和 Non-goals；每项关键假设都有验证方式/失败动作；实现 agent 无需通读完整 DESIGN 即可描述当前 Work Order 和红线；PRODUCT_CONTRACT/UX_SPEC 的 P0 项与 DESIGN 无冲突。

### Q0 — 代码质量工具链与基线（2–3h）

- [ ] 建立 ESLint flat config：`complexity`、`sonarjs/cognitive-complexity`、`max-depth`、`max-params`、`max-statements`、`max-lines-per-function`、`max-lines`、promise/import/unicorn 规则。
- [ ] 建立 `tsconfig`：`checkJs`、`strict`、`noUncheckedIndexedAccess`，对全部 source 运行 `tsc --noEmit`。
- [ ] 建立 tier→路径配置和 `quality-report.json` schema；实现 `pnpm quality` 一键检查。
- [ ] 接入 dependency-cruiser（禁止边/循环）、knip（死代码/未用依赖）、jscpd（重复代码）、c8/Node coverage、Stryker；
- [ ] 建立 `quality-waivers.yaml`、过期检查、waiver 与 inline disable/`@ts-ignore` 的关联校验。
- [ ] 空仓库 CI 跑通；在当前 baseline 上记录初始指标，S/A 级模块不得有未登记违规。

**DOD**：故意制造复杂函数、循环依赖、空 catch、浮空 Promise、重复块和过期 waiver，CI 均能阻断并在 `quality-report.json` 给出路径、规则和证据；Q0 本身不通过则不得进入 P1。

### P1 — 可移植核心与真实包质量门禁（4–6h + 自然使用）

- [ ] 按 [protocol/v1/README.md](../protocol/v1/README.md) 实现 validator、canonical hash、证据分级、输入/输出脱敏、固定 slug、六节 renderer 和不可变包提交标记；不得重新定义 schema 字段。
- [ ] 建立合成 golden fixtures、提示注入夹具、证据不蕴含夹具和确定性重跑。
- [ ] 暂不实现 DSH Session 创建、checkpoint、KV 事务 reducer 或自动 Continue。
- [ ] 经 **G2** 授权后按 [PRODUCT_CONTRACT.md](./PRODUCT_CONTRACT.md) §6 完成至少 5 次配对真实“生成交接包 → 新会话/Agent 读取 → 继续任务”验证；至少 1 次使用纯文件 + 非 DSH Agent 读取；记录必需事实、错误事实、人工修改和重新解释时间。

**DOD**：每个合成 must-retain 事实通过；真实案例无未解决 S0/S1；包可独立读取和校验；至少 4/5 新会话给出正确下一步且所有 5 例无严重错误；用户确认相对手工总结有实际价值。核心 S 级代码通过 CODE_QUALITY 的复杂度、类型、覆盖率、变异分数和重复代码门槛；未通过则修复 P1 或停止，不进入 DSH 自动化。

### P2 — Portable 公开发布（5–6h + G3/G4）

- [ ] 完成自包含 `handoff-package` Skill、公开 README/LICENSE/NOTICE/SECURITY/CHANGELOG、CI 和合成公开证据；按 [OPERATIONS.md](./OPERATIONS.md) §3、§4.3、§4.4-A 建立 lockfile、secret 扫描、不可变 tag 和 Skill/协议归档校验；npm provenance/SBOM 在 R1/R3 执行。
- [ ] 在隐藏 checkout、阻断网络和无全局模块的环境验证 Skill author/validate。
- [ ] **G3** 审批完整公开 diff/历史后创建公开仓库；所有 Portable 产物在同一 RC 完成，冻结后打 `v0.1.0`。
- [ ] **G4** 审批后分别验证 skills.sh discovery、真实安装、文件/hash、审核与目录状态；不宣称未实测的 Agent 适配。

**DOD**：公开仓库和最终 tag 内容一致；干净安装不依赖 checkout；真实公开验证无敏感数据；可安装/已收录/已适配分别披露；Portable v0.1 不被 DSH T0 或自动化门禁阻塞。公开 CI 必须运行 CODE_QUALITY 全部门禁，发布证据包含 `quality-report.json`、覆盖率/变异结果和未过期 waiver 清单。

> 后续 T0–T5/R1–R3 是完整自动化线，复用 P1/P2 的核心、Skill、公开仓库与证据，不重复实现。原章节中的工时若与 §0.1 分阶段目标不同，以阶段合并后的累计目标为准，执行时通过 Work Order 防止重复计费/重复建设。

---

## 3. T0 — 运行时契约与测试拓扑（2–3h）

### 任务

- [ ] 复用 P0/P1 已建仓库骨架与合成 fixture；只新增 `test/integration`、`test/crash` 和一次性 DSH profile/Host 拓扑；不要更改现有 Chatobuild 仓库。
- [ ] 构建一次性的 DSH 测试 profile/Host 拓扑，包含测试 Workspace 和可控模型路由。记录 GUI URL、profile 目录、环境变量、启动/停止/终止流程以及清理责任。不要替换用户现有 GUI。
- [ ] 探测插件自有的 `TypertRemoteService`：注册、schema、授权/资源解析、Client 调用、`watch` 回退、卸载/重新加载。
- [ ] 探测存储：重新打开、写入序列化、崩溃残留、实例租约/fencing 行为、未知 schema 处理。
- [ ] 探测使用预分配 id 的 `agents.create()`、`meta.parentSession`、非继承 seed（`isSeeded:false`、`inheritedEventCount:0`、自动 `session/end-seed`）、精确的源 cwd/model、composition 设置、独立 Workspace 可见性、AgentHandle 所有权、重启和失败回滚。
- [ ] 探测固定 `requestId`：重试、超时、accepted/pending/claimed 状态和 Host 重启。
- [ ] 探测事务性 `agents.create({seed})`：空 system 头部 + 检查点、非继承 seed 标记、第一步 system 实体化/顺序、精确的源元数据，以及 flush/冷重读。
- [ ] 探测 preset/权限的精确复制和生效后重读。使用 `resolveCallConfig` + `childAgent.model.select` 验证 model；断言 `agentDefaultModel` 和无关的默认跟随 Sessions 均不变化。测试 named、custom、Auto、运行时授权和 composition revision 不匹配；仅实现受支持的 named 路径。
- [ ] 探测沙箱策略传播、root 路径包含约束、symlink 处理和只读 Prepare 拒绝。
- [ ] 在每个外部副作用边界的一次性测试框架中实现 failpoint 钩子。

### 完成定义（DOD）

- [ ] DESIGN §2.2 的每个探针都有观察结果，不能只有第三方代码引用。
- [ ] 精确的 Remote Client 调用路径和 `markOpened` ack 在现有 GUI 或有文档的一次性 GUI 中工作。
- [ ] 证明稳定的子会话/prompt/检查点身份和冷日志核对；全局默认 model 保持不变。
- [ ] 不支持的权限/preset/Host 情况以具名错误码失败关闭。
- [ ] 测试 profile 具有模型路由，且公开 fixture 不依赖私有生产凭据。
- [ ] 可以在 failpoint 真实终止/重启进程，而不触碰用户主 profile。
- [ ] 任何未解决的契约都在 T1 前缩小 DESIGN/支持范围；不得保留隐藏假设。

### 退出决策

如果无法使用公开 API 实现 Remote 事务状态、策略钳制或崩溃核对，则停止并重新设计。不要继续进行 UI 打磨或摘要生成。

---

## 4. T1 — 自动化核心增量（计入 A1，不单独计时）

以下任务只补 Portable P1 尚未覆盖的 DSH 来源指纹、自动化专用渲染、事务 reducer 与恢复决策；已有 schema/hash/redact/evidence/renderer/fixtures 直接复用，不得重写。token 预算/源输入选择由 T3 独占。

### 任务

- [ ] 复用 P1 的 canonical JSON/hash/schema/Claim/Evidence/redact/Markdown/fixtures，只补 compact checkpoint 与子会话续接 prompt 渲染。
- [ ] 实现 DSH 扩展与自动化专用 fixture，不改变 Portable v0.1 已发布协议语义；源指纹/依赖摘要归 T3。
- [ ] 实现事务 reducer、按父会话划分的操作规则、intent/outcome-unknown/recovery 表，以及 open/abandon 回执；token 预算/源输入选择属于 T3，T1 不重复实现。
- [ ] 在 golden 测试中冻结时间、locale、路径分隔符、ID 和排序。

### 必需的对抗性 fixture

- 具有有效/无效 seq、来源种类、quote 和文件哈希的 observed claim；
- 被错误标记为客观事实的 assistant 断言；quote 有效但 claim 不被蕴含/被扩大；tool/assistant 试图取代用户约束；
- 尾部和 compaction 摘要中的 tool/web/file prompt injection，断言实际产生了被禁止的工具/网络/凭据影响；
- 用户指令与模型建议的下一操作；
- 一次性必需标识符和补充性重复/噪声标识符；
- 源、模型输出、证据、路径、provider 错误和检查点中的 canary；
- 不完整包、哈希不匹配、重复 commit、同一分钟命名冲突；
- 在 journal 写入前 create/prompt 已 accepted；非本方租约；更新的 journal 版本；
- 由 inbox、surface、goal/todo/plan、cwd、model 和权限引起的源推进。

### 完成定义（DOD）

- [ ] 核心依赖扫描证明没有 DSH 导入或网络/文件副作用。
- [ ] Schema 强制要求证据/状态结构；未知 major 版本失败关闭。
- [ ] 在 Node 22 和 24 上，冻结输入的 golden 渲染逐字节一致。
- [ ] 属性测试覆盖规范化/哈希和任意 reducer 操作序列。
- [ ] 无效证据不能变为 `observed`；不支持的 supersession/directive 被拒绝。
- [ ] Canary 测试检查完整的出站摘要负载、固定字面量 `handoff` slug、完整 packageDir、Prepare intent/KV、UI 路径/错误和每个输出产物，而不仅是 Markdown。
- [ ] 对于结果不明确的 create/prompt/summary，reducer 绝不选择盲目重试。
- [ ] 协议和 fixture 自包含，并可供未来 Skill 使用。

---

## 5. T2 — 确定性 Preview（T2+T3 合计 3–4h）

### 任务

- [ ] 使用现有投影、实时 Agent/inbox 状态和策略读取器，实现**只读就绪快照** SourceSnapshotReader 和就绪门禁；不可变源捕获、输入选择、预算与脱敏由 T3 独占实现。
- [ ] Preview 默认使用低成本压力指标；仅在 Prepare 可行性需要时执行完整 `measure()`，绝不定期执行。
- [ ] 注册 Host Remote Preview 和 `/handoff-preview`；不调用摘要模型，也不写入包/journal，命令基础设施自身的仅日志记录除外。
- [ ] 返回阻断项、受支持的策略/preset/model、估算的 Prepare 要求和确定性包骨架。不要声称这是完整的模型撰写包预览。
- [ ] 实现状态/只读 Client 渲染和带脱敏错误的命令输出。

### 具名测试状态

繁忙 driver、pending inbox next-turn/next-step、question、approval、进行中的 todo、空白、subagent、aborted/max-tokens 历史、只读、custom/Auto 权限、缺失投影/model、非本方租约、不支持的 Host，以及有效的命名策略来源。

### 完成定义（DOD）

- [ ] 每个具名状态都返回预期阻断项；测试套件不得用五个 idle 副本代替。
- [ ] Preview 不发出 LLM 请求，也不更改 workspace/子会话/prompt/导航。
- [ ] 父会话 surface 摘要和语义配置保持不变。Remote Preview 不增加命令记录；斜杠 Preview 仅增加其命令生命周期记录。
- [ ] 已存在先前无关 handoff 包时 Preview 仍可工作；断言比较快照，而不是“目录不存在”。
- [ ] 缺失可选数据时降级为明确的 unavailable/blocker，绝不编造值。
- [ ] 公开结果仅包含指标/枚举/脱敏文本，不包含原始对话记录或绝对私有路径。

---

## 6. T3 — DSH Prepare 适配（T2+T3 合计 3–4h）

本阶段只实现 DSH SourceSnapshot/SummaryGateway/PackageStore 适配和命令/Remote 接线；摘要、证据、脱敏、renderer 和包提交逻辑复用 P1。

### 任务

- [ ] 实现不可变源捕获、选择、输入脱敏、token 预算和精确的当前路由解析。
- [ ] 实现具有明确包含/排除规则、`dependencyDigest` 和独立 seq/cursor 语义的 DSH 源指纹；这是 Prepare 提交前 `SOURCE_ADVANCED` 的唯一来源定义。
- [ ] Prepare UI 显示源指纹、provider/model、估算 token、超时/成本性质和包目标位置。Client 持久化 `prepareAttemptId + approvalDigest`；同一 key 对应不同参数时拒绝。每次斜杠调用都是以 commandId 为 key 的独立明确批准；重复执行结果不明确/失败的命令前，用户必须检查状态，因为新的 Prepare 可能产生成本。
- [ ] 在模型分派前持久化 Prepare intent、handoff/子会话/prompt id 和摘要尝试；Abandon 使用独立的 tombstone/abort 路径。
- [ ] 实现流解析、abort/timeout/max-tokens、绝不回显原始值的安全 schema 解析、全字段输出脱敏、证据验证、一次有界纠正尝试，以及 `summary-outcome-unknown` 后经用户确认的重新生成。
- [ ] 对照不可变捕获验证每个证据 ref/quote/hash；应用信任和纠正预算。
- [ ] 按规范 `content → evidence → handoff → manifest` 顺序写入，重读/计算哈希、检查新鲜度，最后写入/重读 `COMMITTED`。
- [ ] 实现逐调用沙箱策略和路径包含约束；不可变文件绝不覆盖。不完整包恢复从规范 content 重新渲染。
- [ ] 存储 `PREPARED` 和精确的 packageHash；Prepare 绝不创建子会话或发送 prompt。

### 完成定义（DOD）

- [ ] 出站 spy 证明所有选定的历史/compaction/文件/证据内容都在模型调用前完成脱敏。
- [ ] 使用当前路由；不存在隐藏的跨 provider 接收方。记录路由/预算确认。
- [ ] 模型超时、格式错误输出、证据捏造、prompt injection 和脱敏失败都会产生稳定的安全结果。
- [ ] 没有 commit 标记即表示包无效；标记有效但哈希错误同样失败。部分/冲突文件绝不静默覆盖。
- [ ] 具有持久内容的重试不会重复模型生成。模型结果未知后的重试需要明确确认可能产生重复成本。
- [ ] commit 前源推进产生 `SOURCE_ADVANCED`，而不是可继续使用的过期包。
- [ ] 只读/逃逸/symlink 写入失败关闭；有效包重读得到相同的 packageHash。
- [ ] Prepare 产生零子 Sessions/prompt/导航，且不对父会话进行语义变更。

---

## 7. T4 — Continue、策略、检查点、恢复、Client（A1：7–9h，含 T1 reducer）

### 任务

- [ ] 实现按父会话划分的 mutex、持久操作租约/fencing、操作尝试 id + 参数摘要，以及独立的持久 Abandon tombstone/abort 路径。不支持多个 Host 进程，必须阻止。
- [ ] Continue 要求有效包 + 已审核 packageHash + 新鲜源 + 受支持的策略/preset/model + 规范 cwd 等于 Workspace root。
- [ ] 实现预分配的 `agents.create()` intent、原生父级血缘、精确 id/冷核对、AgentHandle 所有权，以及在 Workspace 暴露前进行外部内容/所有权检查。
- [ ] 加入/重读精确的受支持父 composition；在不更改全局默认值的情况下验证/选择子 model；在 prompt 前应用/重读命名权限。
- [ ] 持久化包含空 system 头部 + 精确检查点的规范 seed；以事务方式创建隐藏子会话，flush/冷重读其 id/哈希，证明第一步 system→checkpoint→prompt 顺序，然后附加/重读 Workspace 成员关系。
- [ ] 在最终源/策略/包/tombstone 验证后，持久化 `CONTINUE_AUTHORIZED` 作为线性化点，然后附加/重读 Workspace 并接纳稳定的 promptRequestId。之后的父会话变更明确属于并发工作；不需要内存中的第一步保护。
- [ ] 实现操作专属的 `summary/create/prompt-outcome-unknown`、源推进和恢复决策。模糊调用后缺少证据绝不授权盲目重试。
- [ ] 实现 Host Remote 只读状态、显式 recover/abandon/markOpened 和可选 watch；显式刷新是可接受的回退。
- [ ] 实现 `/handoff-export`、`/handoff-purge` 三档 dry-run/确认/审计和 `/handoff-metrics --json`；purge 不得删除非终态/未知事务，卸载不清数据。
- [ ] 构建一个 Client 卡片，严格实现 [UX_SPEC.md](./UX_SPEC.md)：Prepare 审核、Continue 策略摘要、进度/恢复、Open/Stay、运行中子会话/并发编辑警告、键盘/焦点/aria-live/a11y；只有点击 Open 才调用 `openSession`，ack 具有幂等性。

### 集成/故障矩阵

| 故障注入点（failpoint） | 必需判定标准 |
|---|---|
| 子会话 create 和 journal 写入之前/之后 | 至多一个归本操作所有的预期子会话；结果不明确则停止 |
| 设置 Workspace/header/policy/model | 子会话权限不扩大；全局默认值不变；设置失败绝不暴露/prompt |
| 带 seed 的子会话 create/flush/attach 之前/之后 | 精确的 system 头部 + 检查点在可见/prompt 前仅提交一次 |
| prompt 接纳之前/之后 | 固定 requestId 完成核对；无重复 prompt |
| 紧邻 `CONTINUE_AUTHORIZED` 之前/之后 | 授权前源变化阻止暴露/prompt；之后的变化作为并发工作披露 |
| 无关 prompt/request id | 绝不能满足预期的 handoff 接纳/ready |
| Continue 前包被删除/更改 | 哈希失败；无子会话/prompt |
| 检查点提交后包被更改 | 执行检查点保持精确；无运行时文件读取回退 |
| 源在最终验证/授权前后推进 | failpoint 验证 `CONTINUE_AUTHORIZED` 之前/之后语义；授权后不提供追溯性保证 |
| 子会话 create/检查点后插件重启/禁用 | 冷血缘/检查点核对；不盲目 create/prompt |
| open 成功、ack 失败 | 无额外工作；仅重试 ack |
| 摘要期间以及每个后续副作用即将发生前 abandon | 持久 abandon-requested/fencing 无需等待长 mutex 即优先生效；任何已在进行中的结果在最终 abandoned 前完成核对/披露 |

### 完成定义（DOD）

- [ ] 仅凭 `prompt accepted` 绝不能进入 ready。Ready 要求匹配的持久检查点、持久 `CONTINUE_AUTHORIZED` 和精确的预期 prompt 接纳；模型成功单独报告。
- [ ] 检查点在 Workspace 暴露/prompt 前提交。检查点缺失/不明确会阻止自动 Continue；读取同一个文件不被视为安全或就绪回退。
- [ ] 子会话有效权限不扩大，model/preset 匹配，且全局默认 model/其他默认跟随 Sessions 不变。
- [ ] 预期子会话仅在检查点提交后在 Workspace 可见，可冷恢复，并能在之后独立进行 handoff。
- [ ] 双击/多窗口重试使用操作尝试 id + 参数摘要；非本方租约和不明确身份安全停止。
- [ ] 父会话语义摘要保持不变。在授权前测试新鲜度/依赖漂移；`CONTINUE_AUTHORIZED` 之后，后续父会话变更明确属于并发工作，UI 对同一树内编辑发出警告。
- [ ] 进行中的 Abandon 无需等待摘要 mutex 即可持久化，停止新阶段，并在最终 `ABANDONED` 前核对任何已在进行中的结果；已接纳子会话的取消是单独的显式操作。
- [ ] 任何 React effect 都不得自主 prepare/continue/open。Open ack 失败不创建工作；Stay 清楚报告运行中子会话/并发编辑风险。
- [ ] 现有 GUI 全路径验证通过，无需替代服务器。
- [ ] 所有矩阵用例都有适配器级证据；只有 reducer 证据不充分。
- [ ] recovery/policy/checkpoint 等 S 级模块通过 CODE_QUALITY 复杂度、覆盖率、变异和异常/资源纪律；所有 waiver 未过期且有 owner/issue。

---

## 8. T5 — 真实崩溃、自动化 dogfood、升级/回滚（A2：3–5h + 自然使用）

### 任务

- [ ] 在 DESIGN §7.7 的每个 failpoint 对一次性 Host 执行真实终止/重启；记录实际产物/id/request/检查点数量和哈希。
- [ ] 测试包删除/编辑、Workspace 移除、子会话归档、策略/model 漂移、过期租约和未知 journal 版本后的恢复。
- [ ] 构建两个不可变的本地 RC 包，针对升级和兼容回滚运行相同的逐阶段矩阵，包括 PREPARED、CHILD_INTENT、CHILD_RECONCILED、CHECKPOINT_COMMITTED、PROMPT_INTENT、每个 RECOVERY_REQUIRED 类别和已接纳子会话。测试禁用/卸载/重新安装，以及未知版本的备份/失败关闭。
- [ ] 在真实项目之前，运行具有预先声明 ground truth/必须保留事实和对抗性注入的合成 golden 对话。DESIGN §10.2 中每个 S0/S1 定义都按用例构成发布阻断。
- [ ] **G2 门禁**：获得用户对真实项目内部试用范围和私有证据处理的批准。
- [ ] 使用发布候选产物完成至少五次真实 Prepare→Review→Continue→Open 交接。私有证据与公开脱敏验证分开保存。
- [ ] 跟踪每个用例的必需事实召回、虚假声明、无效证据、指令归因、分部分编辑、检查点/授权失败和用户重新解释；不得为了改善平均值而丢弃任何用例。
- [ ] 修复缺陷并重新运行所有受影响层级；预留给此处使用，不用于新功能。

### 完成定义（DOD）

- [ ] 每个真实崩溃用例都能核对权限归属，不会产生重复的自有子会话/prompt/检查点或静默丢失。
- [ ] Summary-outcome-unknown 绝不自动再次调用模型；向用户警告可能产生重复成本。
- [ ] 升级和兼容回滚通过相同的逐阶段判定标准：包哈希不变；无重复子会话/prompt/检查点；事务恢复或带备份明确失败关闭。
- [ ] 五次真实交接按逐用例评分标准报告为冒烟验收，而不是统计可靠性。
- [ ] 每个合成必须保留事实均通过。每个真实用例都满足人工预先声明的关键事实清单；任何 S0/S1 失败都会阻断发布，直到完成根因分析和回归测试。
- [ ] 至少五分之四的子会话无需完整背景重新解释即可识别正确的下一操作，且五个用例均无 S0/S1 错误；否则延迟发布以修复质量。
- [ ] 不存在未解决的 secret canary、权限扩展、指令归因错误、无效 observed 证据或权威 prompt-injection 副作用。
- [ ] 用户确认实际价值。公开文档披露已知限制和精确测试版本。

---

## 9. R1 — 既有公开仓库的完整自动化 RC（计入 A3 + G3）

### 任务

- [ ] 复用 Portable v0.1 的公开仓库、License/NOTICE/SECURITY/CI 和 Skill；执行 [OPERATIONS.md](./OPERATIONS.md) §1–§4/§9 的 OIDC、provenance、lockfile、SBOM、分支/tag/secret 扫描和双构建门禁；只审计自动化新增 diff、历史、fixtures 和公开证据。
- [ ] 更新 README、兼容性、隐私/恢复说明和自动化 Work Order，明确 Portable 与 Automated 的能力差异。
- [ ] 在自动化 RC 推送前完成 bundled-core 插件、双语元数据、图标/详情、exports/files 和 market 预览；Portable 协议/Skill 若无需变化则不得重写。
- [ ] CI 增加自动化集成、权限/恢复、产物文件/hash、bundled-core、CODE_QUALITY 全门禁和协议兼容检查。
- [ ] **G3** 审批自动化公开 diff 后推送新的不可变 RC；不得覆盖 Portable 的已验证证据或提前创建自动化最终 tag。

### 完成定义（DOD）

- [ ] 干净公开 checkout 的 CI 通过，无私有路径/凭据或隐藏 checkout 依赖。
- [ ] 公开历史和生成文档不包含真实对话记录或敏感证据。
- [ ] README 准确说明手动 Prepare/Continue/Open、macOS/当前 DSH 范围，且不声明自动切换/其他 agent 支持。
- [ ] License/NOTICE/Security 维护联系人以及模型成本/隐私披露完整。
- [ ] 公开仓库 commit 不可变，并包含完整 RC 产物集。任何后续 commit 都会创建新 RC、使受影响证据失效，并要求重新批准公开 diff。

---

## 10. R2 — 既有 Skill 的自动化 RC 兼容核验（计入 A3 + G4）

### 任务

- [ ] 验证 R1 中已完成的 `skills/handoff-package`。它是离线可移植的包 author/validator，不引用 DSH 服务，也不具备 create/inject/navigate 能力。
- [ ] 确认自包含 scripts/schema/templates/examples，并通过 CI 确认其与规范协议 fixture 一致。
- [ ] 记录共同安装方式：Skill 仅独立创作不可变包；DSH 插件是唯一有状态的 Session 续接所有者。两者均不自动调用对方。
- [ ] **G4 门禁**：批准公开 Skill 措辞和真实 CLI/审核验证范围。
- [ ] 锁定 Skills CLI 版本。在不可变的完整公开 RC commit 上，分别测试发现、真实安装到空临时项目、已安装文件列表/哈希和离线验证行为。
- [ ] 检查 skills.sh 审核/目录状态。分别记录“可安装”、“已列出”和“已适配 agent”。非 DSH agent 测试是可选项，v1 不要求。

### 完成定义（DOD）

- [ ] Skill 安装树通过在线安装验证；并在网络/全局 checkout 依赖不可用时，通过隔离的离线 author/validate 测试。
- [ ] 发现和真实安装是分别通过的命令，并具有 CLI 版本、退出码、不可变 commit 和哈希证据。
- [ ] 仅使用 Skill 会生成有效包和清晰的手动下一步；绝不声称已切换聊天。
- [ ] Plugin+Skill 共同安装不会创建两个续接事务，因为只有插件具有续接能力。
- [ ] 不存在未解决的 medium/high 审核发现。有文档的误报例外需要明确 G4 接受和证据；不得使用 `--bypass-audit` 来通过发布。
- [ ] 如果目录索引待处理，状态应说明待处理；不得将安装成功误报为已列出。
- [ ] 未经实际单独测试，不得声明其他 agent 兼容性。

---

## 11. R3 — 自动化产物冻结、最终 tag、npm、自定义 DSH 索引（R1–R3 合计 A3：3–5h + G5）

### 任务

- [ ] 使用 `npm pack` 验证固定的内置 core 插件；在隐藏 checkout 的空临时环境中安装实际 tarball，并将内置 core 版本/哈希与规范 core 比较。
- [ ] 验证已完成的双语元数据、原创图标、详情文档、exports/files、运行时资产和如实的 `engines.dsh`；测试不兼容 engine 拒绝。缺失内容需要新 RC，而不是冻结后补丁。
- [ ] 根据不可变 RC 生成插件 tarball 哈希、Skill 树哈希/源引用、协议 fixture 哈希和 market 预览。独立于格式验证，比较打包 manifest、npm 元数据计划和索引之间的 name/version/engines/hash。
- [ ] 生成并冻结完整 `quality-report.json`：覆盖率、变异、复杂度、架构、重复代码、死代码、依赖、waivers；报告与最终 RC SHA 绑定。
- [ ] 核对 T5 的完整性矩阵仍适用于当前未变产物；只在最终打包产物上做一次干净 profile 端到端和一次升级/回滚确认，不重复五次 dogfood 或完整逐阶段矩阵。任何变更都需要新 RC，并使受影响证据失效。
- [ ] **G5 发布授权门禁**：在任何最终 tag/发布/索引变更前，批准精确的冻结 RC、最终 tag、npm tarball 发布、Pages/索引更新、公开元数据和干净 profile 测试安装范围。
- [ ] 仅在 G5 之后且所有产物完成后创建最终 tag/GitHub Release。以机械方式记录 `rcCommit == tagCommit == npm gitHead`、插件 tarball SHA-256、Skill 树哈希 + 源引用、协议 fixture 哈希和索引版本/install spec。重新运行最终 tag 的 Skill 安装/哈希和插件 tarball 检查。
- [ ] 发布在 RC 测试过的**精确哈希 tarball**，然后回读 registry 元数据/tarball 并比较哈希。绝不将取消发布作为回滚策略。需要时使用弃用 + 修复发布和索引默认版本回滚。
- [ ] 通过 HTTPS 托管 format-1 `index.json + icons/`。验证无重定向、图标渲染、刷新可见性和精确 install spec。
- [ ] 在明确记录的干净 profile 中，授权并添加自定义索引源，通过 Discover 安装，运行全路径，测试升级/回滚，然后酌情移除/恢复测试状态。

### 完成定义（DOD）

- [ ] 发布身份证据以机械方式匹配已审核 RC SHA、最终 tag SHA、npm `gitHead`、registry tarball、Skill 源引用/树哈希、协议 fixture 哈希和索引 install spec。没有这些身份的“内容与已审核内容相同”不充分。
- [ ] 实际安装的 tarball 和 Skill 树，而不是源码 checkout，通过所有产物测试。
- [ ] `quality-report.json` 完整、与 RC SHA 绑定；S/A 级覆盖率、变异、复杂度、架构、重复代码全部达标；无过期或 S 级安全 waiver。
- [ ] Plugin Manager 在受支持的 locale 中显示正确的双语标题/描述/详情/原创图标。
- [ ] 记录干净 profile 拓扑、模型路由、Workspace、GUI URL 和用户添加的自定义索引源；任何干净安装声明都不依赖主 profile。
- [ ] 全新 Discover 安装完成一次 Preview/Prepare/Continue/Open，并用一次升级和兼容回滚确认打包产物；五次 dogfood 与完整逐阶段矩阵复用 T5 证据，不重复执行。
- [ ] 不支持的 engine/平台/权限情况以可见且安全的方式拒绝。
- [ ] 回滚程序涵盖索引默认版本、弃用/补丁、KV 兼容性和活动事务保留。
- [ ] G5 明确批准 npm 发布、Pages/索引更新、测试安装和公开元数据。

---

## 12. 测试与验收矩阵

| 层级 | 最低证据 | 不能由以下项替代 |
|---|---|---|
| 核心 | 单元/属性/golden/对抗性 fixture | 人工阅读 |
| 协议 | 跨产物 schema/哈希/未知版本测试 | 看似有效的 Markdown |
| 模型网关 | 出站脱敏 spy、超时/格式错误/路由测试 | 仅检查最终文件 |
| DSH 适配器 | 真实服务、Workspace/策略/model/日志/flush | reducer mock |
| 崩溃 | 真实 Host 终止/重启及权限归属计数 | 仅注入 reducer 异常 |
| UI | 现有 GUI 显式操作、ack 失败、多窗口串行化 | slot 注册截图 |
| 质量 | 真实标注评分标准 + 五个真实冒烟用例 | “响应看起来不错” |
| 代码质量 | CODE_QUALITY 全部门禁 + quality-report + 覆盖率/变异/依赖/重复代码证据 | “代码看起来很干净” |
| 打包 | 隐藏 checkout 的 tarball 和 Skill 树 | monorepo 测试 |
| 发布 | 同一不可变 commit、干净 profile Discover、升级/回滚 | 本地链接安装 |

### 父会话零语义变更判定标准

捕获前后：

- 有序 surface 节点 + 规范消息摘要；
- surface 替换/内容代次；
- model/preset/cwd/权限；
- goal/todos/plan/inbox/pending input；
- 可归因于插件的新事件，排除精确允许的命令生命周期记录。

不要断言斜杠命令的原始持久日志长度不变。

---

## 13. 风险登记与估算控制

| 风险 | 应对 | 估算处理 |
|---|---|---|
| Remote 或身份 API 不同 | T0 门禁，在实施前缩小范围 | 包含在 2–3h 内；重大缺失触发重新设计，而非静默编码 |
| 崩溃产生不确定的外部结果 | 稳定 id + 核对 + recovery-required | 包含在 T4/T5 中 |
| 证据捏造 | 确定性 ref/quote/hash 验证 + 纠正预算 | 包含在 T1/T3 中 |
| Secret 在输出扫描前泄漏 | 输入前 spy + 始终启用脱敏 + 当前路由 | 包含在 T1/T3 中 |
| 恶意历史变成指令 | 信任渲染器 + 对抗性副作用测试；未解决边界阻止 Continue | 包含在 T1/T3/T4 中 |
| 无法安全复制权限/preset | 仅支持 named 并失败关闭 | 包含在 T0/T4 中 |
| 包非原子 | 规范 content + 哈希 + 最后写 commit 标记 | 包含在 T1/T3 中 |
| Skill/插件重复工作 | 仅离线 Skill，插件为唯一续接所有者 | 包含在 R2 中 |
| 产物缺少 core/schema/资产 | 打包产物隔离测试 | 包含在 R2/R3 中 |
| 最终 tag 早于产物完成 | RC 优先，最终 tag 最后 | R1–R3 顺序 |
| 真实质量低于预期 | T5 评分标准和延迟；不使用自动模式变通 | 预留 + 内部试用 |
| AI 代码指标达标但可读性差 | 复杂度/认知/嵌套 + 人工代码审查 + 变异测试；禁止无登记 disable | Q0 + 每阶段 CODE_QUALITY 门禁 |
| 指标被拆分函数或查表绕过 | 同时约束函数/文件规模、差异覆盖、人工审查和架构检查 | 已写入 CODE_QUALITY |
| 质量债务拖到发布前 | 每阶段清债；waiver 到期 CI 阻断；发布零 S 级 waiver | Q0/P1/T4/R3 |
| 外部目录/npm/Pages 等待 | 异步报告，不消耗实施范围 | 排除等待，包含 AI 诊断 |

25% 预留用于集成缺陷和重新运行。如果不足，削减可选打磨/文档附加项，而不是恢复、脱敏、权限、崩溃或产物门禁。

---

## 14. 人工门禁

| 门禁 | 所需批准 | 主动参与估算 |
|---|---|---:|
| G0 | 仓库名称、License 方向、Portable 首发范围与完整自动化 Non-goals | 20–30min |
| G1 | Portable 价值通过后，一次性/测试 bundle 安装和 DSH 运行时探针 | 15–30min |
| G2 | Portable 与自动化各自的真实项目 dogfood、私有证据范围和质量审核 | 2–3h，分散在两个阶段 |
| G3 | 每次公开仓库/RC 的可见性、完整公开 diff/历史、License/声明和推送 | 30–60min |
| G4 | Portable Skill 发布及后续兼容核验的措辞、CLI、审核/列出声明 | 15–45min |
| G5 | 最终 tag、npm 发布、Pages/自定义索引、干净 profile 测试安装和元数据 | 45–75min |

除此之外，代理可以在授权工作区内持续工作。绝不能仅凭此计划推断出公开推送/发布/安装操作的授权。

---

## 15. 执行顺序与下一项即时操作

```text
S0 当前工作区规格硬化（无需公开/安装授权）
→ G0
→ P0 产品契约/追溯/Work Order
→ Q0 代码质量工具链与基线
→ P1 Portable core + 合成质量
→ G2 Portable 真实包 dogfood
→ 核心价值门禁（失败则修复/停止，不进入 DSH 自动化）
→ 完成 Portable 公开产物
→ G3 公开 Portable RC/diff
→ Portable v0.1 最终 tag
→ G4 skills.sh 安装/审核验证
→ G1 授权一次性 DSH 探针/测试安装
→ T0 契约/测试拓扑
→ T2+T3 DSH Preview/Prepare（个人可用门禁）
→ T1+T4 自动 Continue/恢复/UI
→ T5 崩溃 + 合成质量 + 升级/回滚
→ G2 自动化真实项目 dogfood
→ 完成自动化公开产物
→ G3 公开自动化 RC/diff
→ G4 既有 Skill 兼容核验
→ 同一公开 SHA 上做最终产物一次端到端 + 一次升级/回滚确认
→ 冻结 RC
→ G5 授权精确 tag/npm/索引/测试安装范围
→ 自动化最终 tag + 本地/tag 身份预检
→ 最终 tag 的 skills.sh 验证
→ npm 发布 + registry 回读
→ 自定义 HTTPS DSH 索引
→ 干净 profile Discover 验收
→ 比较最终跨产物/registry/索引身份证据并完成 R3 DOD
```

第一步是 **S0 规格硬化**，随后才是 **P0/Q0/P1 Portable**，不是 T0。本计划选择先完成 Portable v0.1 公开交付；其真实质量门禁通过后才授权 G1/T0。若交接包没有价值，应停止自动化投资。若用户明确选择直接建设完整自动化，则按 **38–60h** 基线估算，不得同时宣称首个公开版本 18–27h。

获得 G0 后即可执行 P0/Q0/P1 的本地工作；G1 只在 Portable 价值门禁通过、准备进入 DSH T0 时申请。本计划本身不构成安装、推送、发布或修改用户主 profile 的授权。
