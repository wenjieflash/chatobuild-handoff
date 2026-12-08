# Chatobuild Session Handoff — 代码质量契约 v1

> **状态**：规范性文档，自 P0/Q0 起生效
> **适用范围**：`handoff-core`、DSH Host/Client 适配器、Skill 运行时脚本、发布与测试脚手架
> **原则**：正确性、安全性和可维护性优先于指标数值；指标是风险信号，不是可以靠拆分函数或隐藏分支来“刷”的分数。

---

## 1. 为什么不仅有圈复杂度

单看圈复杂度会诱导以下反模式：

- 把长函数机械拆成许多只有两行的“伪抽象”；
- 把分支藏进字典或动态派发，指标下降但可读性更差；
- 用 `eslint-disable`、`any`、空 catch 或重复代码绕过规则；
- 测试只追求覆盖率，不验证失败路径。

因此本契约同时约束：

```text
可读复杂度：圈复杂度 / 认知复杂度 / 嵌套 / 函数与文件规模
类型质量：strict checkJs + JSDoc 公共契约
架构质量：依赖方向 / 循环 / 模块耦合
测试质量：覆盖 / 变异 / 属性 / 回归
可维护性：重复代码 / 死代码 / 依赖卫生
可靠性：异常、Promise、取消、资源与有界性
工程治理：PR 粒度 / 豁免期限 / 自动门禁
```

---

## 2. 质量等级与目录归属

按风险而非按包名定义等级：

| 等级                   | 范围                                                                       | 典型模块                                                |
| ---------------------- | -------------------------------------------------------------------------- | ------------------------------------------------------- |
| **S — 安全/事务核心**  | 协议、哈希、证据、脱敏、事务状态机、权限、恢复、checkpoint、package 完整性 | `handoff-core` 核心、DSH recovery/policy、canonicalizer |
| **A — 适配与领域逻辑** | source snapshot、摘要网关、包写入、技能脚本、错误映射                      | DSH adapter、Skill scripts                              |
| **U — UI**             | Client 卡片、状态文案、导航、无障碍                                        | `client.js`/组件                                        |
| **T — 测试与工具**     | fixture、测试辅助、构建脚本                                                | `test/`、`scripts/`                                     |

**测试代码不豁免测试纪律，只豁免复杂度门槛。** 生成文件、第三方 vendored 代码和 fixture 不参与源码复杂度统计，但必须在质量报告中标识来源。

路径到等级的映射写在 `quality/config.json`，禁止用文件名猜测。

---

## 3. 强制性代码指标

以下阈值是**阻断 CI 的硬门禁**；除第 9 节豁免流程外，不得通过内联 disable 绕过。

| 指标                                            |      S |             A |                      U |            T |
| ----------------------------------------------- | -----: | ------------: | ---------------------: | -----------: |
| 单函数圈复杂度 `complexity`                     |    ≤10 |           ≤12 |                    ≤10 |         不计 |
| 单函数认知复杂度 `sonarjs/cognitive-complexity` |    ≤15 |           ≤18 |                    ≤15 |         不计 |
| 单函数嵌套深度 `max-depth`                      |     ≤3 |            ≤4 |                     ≤3 |         不计 |
| 单函数参数 `max-params`                         |     ≤4 |            ≤4 |                     ≤4 |           ≤5 |
| 单函数语句数 `max-statements`                   |    ≤35 |           ≤45 |                    ≤35 |          ≤60 |
| 单函数有效行数 `max-lines-per-function`         |    ≤60 |           ≤80 |                    ≤60 |         ≤100 |
| 单文件有效行数 `max-lines`                      |   ≤450 |          ≤550 |                   ≤350 |         ≤800 |
| 重复代码总体（jscpd，排除测试/fixture）         |    ≤3% |           ≤3% |                    ≤3% |         不计 |
| 单段重复块                                      | ≤30 行 |        ≤30 行 |                 ≤30 行 |         不计 |
| 公共导出 JSDoc                                  |   100% |          100% |                   100% |       不要求 |
| `@ts-ignore` / `@ts-expect-error`               |      0 |             0 |                      0 |            0 |
| 无理由 `eslint-disable`                         |      0 |             0 |                      0 |            0 |
| 运行时依赖数（见 §5）                           |     ≤2 | ≤2 + DSH peer | ≤0（React 由宿主提供） | 0 非开发依赖 |

计算口径：

- 空白行和纯注释不计入 `max-lines` / 函数长度，但 JSDoc 不计为“有效代码”。
- 圈复杂度按 ESLint `complexity`；认知复杂度按 SonarJS；两者同时触发才算失败。
- 表格驱动派发（明确 lookup + 小 handler）是推荐降低复杂度的方式；把逻辑藏进动态字符串或 eval 不是。
- 每个阈值同时适用于新增代码和修改代码；存量代码采用“不得恶化”+ 90 天内还清。

---

## 4. 类型与 API 质量

- 全部源码启用 `checkJs`、`strict`、`noUncheckedIndexedAccess`、`exactOptionalPropertyTypes`（若工具链支持）。
- 公共导出必须有完整 JSDoc 参数/返回值/异常说明；内部实现可使用行内类型。
- **禁止显式 `any`**；未知外部输入使用 `unknown` + schema 校验。
- 类型断言必须附理由；不得用双重断言绕过验证。
- 协议和错误码必须有单一 TypeScript 类型来源；生成或手写 JSON schema 必须与类型通过测试校验一致。
- 不允许“函数返回 `T | undefined | null | false` 多义状态”；用显式结果联合或错误码。

---

## 5. 架构、依赖与耦合

### 5.1 禁止依赖

- `handoff-core` 不得 import 任何 `@deepseek-ai/*`、`node:fs`、`node:http`、`node:child_process` 或 Client 包。
- Client 不得 import Host/Node-only 模块。
- Host adapter 不得 import Client bundle。
- 核心不得通过环境变量读取 DSH/Host 状态。

### 5.2 自动架构测试

- `dependency-cruiser` 必须零循环、零禁止边；架构违规是阻断项。
- `knip` 必须无未使用导出、未使用文件和未声明依赖；公开 API 例外须显式列出。
- 单文件直接 import 数量由 quality config 限制；建议 ≤12，不把整个模块树汇入入口。
- 公共 API 只能通过 package `exports` 暴露；不得深层 path import。

### 5.3 依赖预算

- `handoff-core` 运行时依赖 ≤2；优先零依赖。
- DSH 插件只允许 DSH peer 依赖 + bundled core；不得引入任意宿主内部包。
- Skill 运行时只用 Node 标准库；若必须第三方，必须 vendored、锁定、带许可证并在 SBOM 中列出。
- 所有依赖需通过 license allowlist（MIT/Apache-2.0/BSD/ISC）；禁止把 copyleft 或不明许可证带入发布包。
- 禁止 eval、`new Function`、动态远程代码加载和 install 脚本，除非有单独设计批准。

---

## 6. 测试与变异质量

| 等级                  | 行覆盖 | 分支覆盖 | 函数覆盖 | 变异分数（Stryker） |
| --------------------- | -----: | -------: | -------: | ------------------: |
| S                     |   ≥95% |     ≥90% |     ≥95% |                ≥80% |
| A                     |   ≥90% |     ≥85% |     ≥90% |                ≥70% |
| U                     |   ≥85% |     ≥80% |     ≥85% |      第一阶段不强制 |
| 新增/修改代码（diff） |   ≥95% |     ≥90% |     ≥95% |              不适用 |

附加规则：

- 每个 bug 修复必须先有能复现的失败测试；修复后必须保留回归测试。
- 禁止 `.only`；`.skip` 仅允许带 issue、owner、到期日的 quarantine，并在发布前清零。
- 测试必须确定性：无网络、无真实时钟、无随机未固定种子；使用 fake clock/模型。
- 每个测试至少一个有效断言；禁止“只调用不验证”。
- 核心 schema/canonical/redaction/evidence/recovery 必须有属性测试或 fuzz 语料。
- 变异测试在 PR 可只跑受影响子集，发布前必须跑完整 S/A 范围。
- 覆盖率不能替代场景质量：必须有失败路径、并发、取消、超时和崩溃用例。

---

## 7. 异常、资源与可观测代码质量

- 禁止空 `catch`；每个 catch 必须重抛、转换为稳定错误码或记录可诊断信息。
- 禁止未处理 Promise；`no-floating-promises`、`no-misused-promises` 必须开启。
- 所有外部调用、文件写入、模型流和等待都必须接受并传播 `AbortSignal`。
- 所有循环、读取和队列必须有界；无界重试、无界缓存、无界并发均为阻断。
- 插件不得 `process.exit`、不得直接写 stdout/stderr（日志走注入 logger）。
- 不得静默吞掉错误或把失败伪装成“无结果”；错误必须携带稳定 code 和可操作 next action。
- 状态机分支使用显式状态表；禁止用异常控制正常状态迁移。
- 每个资源注册必须有 disposer；每个 effect 必须可重入卸载。
- 禁止在核心模块使用全局可变单例；文件级缓存必须有清理与内存上界。

---

## 8. CI 质量门禁

### 8.1 每次 PR 必须运行

```text
format check（Prettier）
lint（ESLint：复杂度、认知、嵌套、params、max-lines、promise、unicorn、no-only）
tsc --checkJs --strict --noEmit
dependency-cruiser（无环、禁止边）
knip（死代码/依赖）
jscpd（重复代码）
node --test + 覆盖率（diff 覆盖阈值）
quality-report 生成并对比基线
```

### 8.2 发布前额外运行

```text
完整覆盖率与分支覆盖
Stryker 变异测试（S/A）
fuzz/属性测试（固定语料 + 时间上限）
依赖 license/SBOM/漏洞扫描
包体积、文件白名单、质量报告与 waivers 审计
```

### 8.3 质量报告

CI 产出机器可读 `quality-report.json`，至少包含：

```json
{
  "commit": "...",
  "toolVersions": {},
  "files": [
    { "path": "...", "tier": "S", "cyclomaticMax": 8, "cognitiveMax": 12 }
  ],
  "coverage": { "line": 0, "branch": 0, "function": 0 },
  "mutation": { "score": 0, "scope": [] },
  "duplication": { "percent": 0 },
  "architectureViolations": [],
  "deadCode": [],
  "waivers": []
}
```

报告是 release evidence 的一部分；不能只保留 CI 绿勾。

---

## 9. 豁免治理

任何指标不可能永远一刀切。豁免必须进入 `quality-waivers.yaml`，不能写在源码注释里：

```yaml
- id: QW-001
  path: packages/handoff-core/src/recovery.ts
  function: reconcileUnknown
  rule: cognitive-complexity
  current: 21
  allowed: 22
  reason: 需要显式枚举所有恢复分支
  owner: ...
  issue: ...
  createdAt: 2026-...
  expiresAt: 2026-...
  mitigation: 拆出决策表 handler
```

规则：

- 安全、secret、协议完整性、空 catch、浮空 Promise **不得豁免**。
- 复杂度豁免最多超出 20%，有效期 ≤90 天，到期 CI 失败。
- 每个豁免必须有 owner、issue、到期日和 mitigation；到期未修复即阻断发布。
- inline `eslint-disable` / `@ts-ignore` 只能附带 waiver id，且 waiver 之外一律禁止。
- 发布 DOD 必须列出仍生效的 waiver；有未解决 S 级豁免不得发布。

---

## 10. AI 实现纪律

AI 不能以“测试通过”等同于“实现完成”。每个 Work Order 必须：

1. 先写设计/接口和失败测试，再实现；
2. 每个函数保持单一职责，复杂分支用数据表/策略对象而非深嵌套；
3. 不使用复制粘贴补丁；发现第二份相似逻辑时抽共享纯函数或明确拒绝抽象；
4. 不通过 `any`、`@ts-ignore`、空 catch、吞异常、拆碎函数或删除断言来提高指标；
5. 修改公共 API 必须更新 JSDoc、schema、fixtures 和兼容测试；
6. 每个 bug 修复必须增加回归测试；
7. 交付时附：变更摘要、质量报告、覆盖率、变异结果、架构图/依赖变化、已知 waivers；
8. 大规模重构单独 PR，不与功能/修复混在一起；
9. 安全/恢复/协议变更必须再做一次对抗性自审（独立 agent 或人工）；
10. 任何“暂时这样、以后再清理”必须变 issue + waiver，不能藏在代码里。

---

## 11. PR 与集成纪律

- 一个 PR 只服务一个行为/DOD 项；源文件 diff 原则上 ≤400 行（fixture/生成文件除外）。
- 一个 stage 一个分支；禁止长期分支直接合并到发布 tag。
- 主分支必须线性、CI 全绿、必需质量检查通过；tag 不可变。
- PR 必须附“质量影响”：新增/降低复杂度、覆盖率、依赖、豁免、性能预算。
- 代码变更会使受影响证据失效；`verification.md` 记录 commit，HEAD 不匹配的旧证据自动失效。
- 每阶段结束做一次质量基线复核；不允许把质量债务留到“公开发布前”。

---

## 12. 分阶段启用

| 阶段     | 必须达到                                                 |
| -------- | -------------------------------------------------------- |
| P0/Q0    | 工具链、阈值配置、质量报告、waiver schema、CI 空跑成功   |
| P1       | core 的 S 级阈值；覆盖率/变异/重复代码达标；无未登记豁免 |
| D1/T2–T3 | adapter A 级阈值；协议/UI 边界依赖测试；diff 覆盖率达标  |
| A1/T4    | recovery/policy/checkpoint S 级阈值；真实崩溃测试仍通过  |
| R1/R3    | 质量报告、变异、SBOM、依赖审计、发布门禁全部通过         |
| 发布后   | 每季度复核 waivers；新增复杂度不得使基线恶化             |

---

## 13. 接受标准（Definition of Done 的代码质量部分）

一次实现只有同时满足以下条件，才算“代码质量完成”：

- [ ] 所有适用指标在 `quality-report.json` 中有数值证据；
- [ ] S/A 级覆盖率、分支覆盖、变异分数达到上表门槛；
- [ ] 无循环依赖、无禁止边、无未使用导出/依赖、无重复代码超标；
- [ ] `tsc --strict --checkJs` 通过，公共 API 100% JSDoc；
- [ ] 无无理由 `@ts-ignore`、`eslint-disable`、`any`、空 catch、浮空 Promise；
- [ ] 新代码 diff 覆盖率达标，bug 修复有回归测试；
- [ ] 所有 waiver 有 owner/issue/到期日，未过期，且没有 S 级安全豁免；
- [ ] Work Order 的验收证据以 commit 与质量报告绑定；
- [ ] 人类审查确认代码可读、职责清晰，而不是只依赖指标绿灯。
