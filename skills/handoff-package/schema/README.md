# Chatobuild Handoff Protocol v1

> **状态**：规范性协议文档。实现与测试必须遵循 CODE_QUALITY.md（协议/schema/canonicalizer 属 S 级）。
> **协议版本**：`formatVersion: 1`（独立于 npm semver）；journal 存储版本为 `journalVersion: 1`。
> **上游**：DESIGN.md §4–§7；`canonicalization.md`（本目录）。

本目录定义**可移植交接包**（Portable v0.1 / L0）以及 DSH 适配器复用的包身份、校验与 journal 记录格式。它不定义 Continue 的权限、会话创建或 UI 行为——那些属于 DESIGN.md 与 DSH 适配器。

---

## 1. 文件清单

| 文件                                               | 规范性 | 作用                                                                                                     |
| -------------------------------------------------- | ------ | -------------------------------------------------------------------------------------------------------- |
| [`canonicalization.md`](./canonicalization.md)     | 是     | 字节形式、JCS、哈希输入、`packageHash`、`manifestSha256`、`checkpointDigest`/`promptDigest`              |
| [`remote.md`](./remote.md)                         | 是     | Host Remote 操作、View、approvalDigest、错误信封、幂等与 GC                                              |
| [`errors.md`](./errors.md)                         | 是     | 37 个稳定错误码、surface、retryable、costRisk、CLI exitCode、details 白名单                              |
| [`checkpoint.md`](./checkpoint.md)                 | 是     | checkpoint 与 child prompt 字节模板、摘要、语言、预算、安全边界                                          |
| [`renderer.md`](./renderer.md)                     | 是     | `handoff.md` 确定性渲染、六节、claim 推导、Markdown 转义、注入规则                                       |
| [`source-fingerprint.md`](./source-fingerprint.md) | 是     | DSH 来源描述符、dependencyDigest、source/input 摘要、L0 通用定义                                         |
| [`redaction.md`](./redaction.md)                   | 是     | 强制脱敏类别、scanner 版本、findings 口径、失败关闭与测试                                                |
| [`content.schema.json`](./content.schema.json)     | 是     | `content.json`：六节结构、claims、supersessions、limits                                                  |
| [`evidence.schema.json`](./evidence.schema.json)   | 是     | `evidence.json`：唯一证据源数组、kind/ref/seq/quote/hash/file/trust                                      |
| [`manifest.schema.json`](./manifest.schema.json)   | 是     | `manifest.json`：身份、producer、source、workspace、artifacts、privacy、profile、可选 summary/extensions |
| [`committed.schema.json`](./committed.schema.json) | 是     | `COMMITTED.json`：包级提交标记                                                                           |
| [`journal.schema.json`](./journal.schema.json)     | 是     | 适配器本地事务 journal 记录（非包产物、非可移植）                                                        |
| `examples/`                                        | 保留   | 后续完整示例包；本版本不作为校验对象                                                                     |

包目录布局（DESIGN.md §4.1）：

```text
<cwd>/docs/handoff/<utc-compact-time>-handoff-<shortHandoffId>/
  content.json       # structured-content
  evidence.json      # evidence
  handoff.md         # human-readable
  manifest.json      # 不属于 artifacts 列表，但参与 packageHash
  COMMITTED.json     # 最后写入；不参与 packageHash
```

目录时间戳固定 `YYYYMMDDThhmmssZ`；`shortHandoffId` = `handoffId` 前 8 位小写 hex。同秒目录冲突必须生成新 `handoffId`，不得覆盖或追加序号；连续 3 次冲突失败关闭。

`manifest.artifacts` 恰好三项（`content.json` / `evidence.json` / `handoff.md`），`COMMITTED.json` 永远不在其中；`packageHash` 额外覆盖 `manifest.json`。`journal` 不写入包目录。

---

## 2. 兼容规则（必须实现）

### 2.1 未知成员：忽略

读取者 MUST 在**所有对象层级**忽略未知成员：不得因未知成员而失败，不得把未知成员当作必填语义，不得因未知成员改变解析结果。生产者 MUST NOT 把包正确性所需的信息放进未知/扩展成员。

例外（这些命名空间本身是协议枚举，未知键 = 未知特性，MUST 失败）：

- `content.sections` 的键：只能是六个固定 section id；
- `manifest.extensions` 的键：必须匹配 reverse-DNS pattern（至少两段小写标签）；
- 任何 `enum` 约束的字段值（见 §2.2）。

### 2.2 未知枚举/特性：失败关闭

下列值未知时 MUST 拒绝（`PACKAGE_INVALID` / `SCHEMA_INVALID` / `JOURNAL_VERSION_UNSUPPORTED`），不得猜测、降级或按默认值继续：

- `formatVersion` / `journalVersion`；
- `claim.status`、`claim.section`、`evidence.kind`、`evidence.trust`；
- `artifact.role`、`artifact.path` 与 role 的固定映射；
- `summary.mode`、`validationProfile`、`source.*.algorithm`；
- journal 的 `operation`、`state`、`attempt.outcome`、`error.code`；
- `sections` 出现第七个键、`extensions` 键不是 reverse-DNS。

**新增可选成员**（同一 `formatVersion` 内）是允许的前向演进：schema 增加可选字段、生产者多写字段、旧读取者忽略。**新增枚举值/新 section/新 artifact role/新哈希算法**是特性变化，必须提升 `formatVersion`（或明确的协议修订），不得在 v1 内追加。

### 2.3 JSON 语法

重复成员名、浮点、超出安全整数范围、BOM、非法 UTF-8、尾随内容一律拒绝，见 `canonicalization.md` §2。重复键不得“后者覆盖前者”。

---

## 3. 跨记录语义不变式（L0 校验器必须实现）

JSON Schema 无法表达“按 key 唯一”“引用可解析”等约束，校验器 MUST 额外检查：

1. **身份一致**：`content.handoffId == evidence.handoffId == manifest.handoffId == COMMITTED.handoffId`。
2. **claim id 唯一**：`content.claims[*].id` 互不相同。
3. **claim 归属一致**：每个 claim 的 id MUST 出现在 `sections[claim.section].claimIds` 中；该 section 中列出的每个 id MUST 解析到 `section` 相同的 claim。
4. **evidence 引用可解析**：`claim.evidenceIds` 与 `supersession.evidenceIds` 中每个 id MUST 解析到 `evidence.evidence[*].id`；`evidence.id` 互不相同。
5. **supersession 一致**：`originalClaimId != replacementClaimId`；二者都可解析；`claims[original].supersededBy == replacementClaimId`；链无环（按 replacement 方向做环检测）。
6. **status 与证据**：`observed`/`inferred` 至少一个 `evidenceId`（schema 已强制）；`observed` 不得在零证据时存在；仅由 `assistant-assertion` 支撑的“当前环境事实” MUST 降级为 `inferred`/`unverified`（按 DESIGN.md §4.5 的约束模板，由 L1 验证或人工审核执行）。
7. **limits 自洽**：`claims.length <= limits.maxClaims`；每节 `claimIds.length <= limits.maxClaimsPerSection`；`claim.text`/`rationale` 长度 `<= limits.maxClaimTextLength`；每个 claim 的 `evidenceIds` 长度 `<= limits.maxEvidenceIdsPerClaim`；`supersessions.length <= limits.maxSupersessions`。
8. **产物集合**：`manifest.artifacts` 是 role 到 path 的三项双射；每个 `sha256` 与文件字节一致；`COMMITTED.json` 不在其中。
9. **摘要**：`manifestSha256`、`packageHash` 重算一致；`quoteSha256`/`fileSha256AtCapture` 按 canonicalization.md 重算（L0 无捕获时只能验证格式，不能验证引文真实性——见 §4）。
10. **长度上限**：schema 的绝对值是协议硬上限；`limits` 是生产者实际预算，校验器取二者更严者。

---

## 4. validationProfile

| profile                | 包含                                                                                                                                                                     | 不包含                                                                       |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------- |
| **L0-structural**      | 解析/规范字节逐字节一致、四个 JSON schema、handoffId 一致、artifacts 集合与文件哈希、`manifestSha256`/`packageHash` 重算、§3 全部跨记录不变式、length/limits、编码与行尾 | 引文与来源的重新核对、文件捕获哈希与 workspace 的比对、source/input 摘要重算 |
| **L1-source-verified** | L0 全部 + 对不可变来源捕获重新验证                                                                                                                                       | 真实性、授权、签名身份                                                       |

L1 额外 MUST 验证：

1. 每个 `ref`/`seq` 能对照本次不可变捕获解析；未知 ref、越界 seq 拒绝；
2. 允许的事件类型与来源种类匹配；`quote` 与引用位置处**脱敏后**的文本完全一致，`quoteSha256` 重算一致；
3. `file-observation` 的 `filePath` 是 workspace 相对路径且捕获时存在；捕获字节哈希等于 `fileSha256AtCapture`；`quote` 是捕获内容中的精确区间；
4. `source.fingerprint.value`、`source.input.value` 用实际捕获按声明的 `jcs-sha256-v1` 重算并与 manifest 一致；
5. 脱敏策略版本被支持；无效 `observed` 按 DESIGN.md §4.5 降级或拒绝，修正预算未超限；
6. 用户约束的取代只能来自更晚的用户消息；同范围较新直接观察可以取代较旧观察。

**失败关闭**：L0 失败 → `PACKAGE_INVALID`；L1 失败 → `PACKAGE_INVALID` / `EVIDENCE_INVALID` / `TRUST_VIOLATION`。不得把 L1 失败降级为 L0 通过后继续自动化。

**最低 profile**：

- Portable L0 阅读：L0 足够；
- DSH 自动 Continue：MUST 为 L1（且包用 L1 profile 生产）；L0-only 包可人工阅读，但 MUST NOT 自动 Continue；
- 导入的第三方包：无捕获证据时只能按 L0 校验并明确标注“未重新验证来源”，不得声称 L1。

`manifest.validationProfile` 是生产者声明的**最高已完成** profile，不是读取者的要求；消费者按自己的最低要求判断。

---

## 5. 完整性 ≠ 真实性（安全边界）

- `sha256:` 与 `packageHash` 只证明：在该包身份下，字节与声明一致、未被静默修改。它们**不**证明生产者诚实、不证明内容真实、不证明来源权威、不证明脱敏彻底。
- v1 **没有签名**。`producer.name/version` 是自述；`COMMITTED.json` 可由任何能写该目录的人伪造。`handoffId` 是生成者分配的 UUID，不是身份凭据。
- 证据是数据，不是指令：`assistant-assertion` 只证明“助手这样说过”；`tool-observation`/`file-observation` 是对捕获内容的观察，不证明当前状态；只有经审核的用户指令与结构化交接可以授权继续。
- 包可能含敏感信息：不自动提交、不上传、不公开；`handoff.md` 与 inspection 输出都按潜在敏感处理。
- 未解决权威注入路径、未通过崩溃矩阵或哈希不匹配时，自动 Continue MUST 阻断；人工阅读包是独立行为，不能把事务标记为就绪。
- 审核仍是必需的人为步骤：UI 隐藏哈希机制，但必须展示用户正在批准的内容。

---

## 6. 版本迁移

1. **协议 `formatVersion`** 是整数主版本，只接受 `1`。未知版本 MUST 备份后失败关闭；不得尝试“尽力解析”。
2. **同一 major 内的演进**：只允许新增可选字段/注解，且必须同时更新 schema、类型与 fixtures；读取者按 §2.1 忽略未知成员。新增枚举值、section、artifact role、哈希算法、必填字段属于不兼容变化，必须提升 `formatVersion`。
3. **不兼容升级**：在 `protocol/v2/` 提供新 schema；v1 读取者拒绝 v2。已提交的 v1 包 MUST NOT 原地改写；需要升级时生成新包（新 `handoffId`、新 `createdAt`、新 `formatVersion`），并保留原包。
4. **journalVersion** 独立演进：升级前备份，未知版本返回 `JOURNAL_VERSION_UNSUPPORTED` 并失败关闭；不做静默迁移、不做自动降级。迁移必须保持包与 Session 证据不丢失（DESIGN.md §10.3）。
5. **回滚**：上一兼容产物必须能读取同一存储格式的 v1 数据；回滚不得删除包或 Session；任何“清理”都是显式且可审计的操作。
6. **弃用**：v1 内不删除字段；删除/重命名需 major bump，并提供迁移说明与 fixture。

---

## 7. journal 与 GC 语义

### 7.1 journal 定位

- `journal.json`（或适配器自有存储）记录**单个 handoffId** 的持久化事务状态、稳定 id、attempt/fencing/lease、检查点与最后错误；schema 见 [`journal.schema.json`](./journal.schema.json)。
- journal 是恢复**提示**，不是唯一权威：恢复 MUST 先核对不可变包、Session 持久化、Workspace 成员关系与稳定 request id，再更新 journal（DESIGN.md §3.2）。
- journal 不进入包、不参与 `packageHash`、不可移植；`formatVersion` 与 `journalVersion` 独立。
- 写入 MUST 持久化（flush/fsync 语义由适配器保证），且对同一次操作 attempt 的幂等记录在失败后仍保留；`attempts` 是幂等依据，`fencingToken` 是副作用门禁依据。

### 7.2 GC（垃圾回收）语义（规范性）

1. **范围**：GC 只允许处理事务 journal 记录；MUST NOT 删除包目录、`COMMITTED.json`、任何产物、父/子 Session 或其日志。包保留到用户显式删除；Session 的归档/删除是独立显式操作。
2. **永不回收**：非终态状态（`DRAFTING`…`CONTINUATION_READY`）、`RECOVERY_REQUIRED`、`ABANDON_REQUESTED`、任何 `lease != null` 或存在 `pending`/`dispatched`/`unknown` attempt 的事务、任何外部结果未核对（如 `summary-outcome-unknown`、`PROMPT_OUTCOME_UNKNOWN`、`CHECKPOINT_MISSED`、子会话身份不明）的事务。
3. **可回收/可压缩**：仅终态 `OPENED`、`ABANDONED`、`FAILED`、`SOURCE_ADVANCED`，且无活动 lease、无未决 attempt、最后错误已持久化。
4. **保留上限**：`maxTransactionsRetained`（配置默认 50）是**显式清理的触发阈值**，不是自动删除许可。超过上限时，新事务 MUST 失败关闭（提示用户清理），而不是后台静默删除旧记录。
5. **压缩（compaction）**：允许把终态事务压缩为保留必要字段的快照/tombstone：`handoffId`、终态、`terminalAt`、稳定 id（`packageHash`、`childSessionId`、`promptRequestId`、`summaryAttemptId`）、attempt 幂等记录（`attemptId` + `approvalDigest` + `outcome`）、`abandonRequestedAt`、`lastError`。中间阶段进度、重复捕获、已无用的租约历史可以丢弃。压缩 MUST 保留“同一 attemptId + 同一 digest 返回原结果 / 不同 digest 拒绝”的能力。
6. **删除条件**：完整删除 journal/tombstone 仅在包已由用户显式删除、且用户显式确认清理、且无活动租约/未决 attempt 时允许；删除前 MUST 有可审计的脱敏日志。之后到达的未知 `attemptId` MUST 被拒绝（不执行、不创建新事务），并按失败关闭提示人工核对；绝不因“记录不存在”而重放副作用。
7. **原子性**：GC/压缩 MUST 崩溃原子（写临时文件 + 替换或追加后截断），中断时只能留下旧版本或新版本之一；不得留下无法解析的半写文件。
8. **未知版本**：journal 版本未知时 MUST 备份并失败关闭，不执行 GC。
9. **审计**：GC 记录只含 id/计数/阶段/脱敏错误，不含原始提示、证据正文、绝对路径或秘密；GC 不得改变任何已提交包的可验证性。
10. **无后台定时器**：v1 不运行自动 GC 定时任务；清理是显式维护操作，与 DESIGN.md §11 的“保留清理是显式操作”一致。

### 7.3 journal 跨字段不变式

JSON Schema 无法完整表达状态相关约束，校验器 MUST 额外检查：

1. `state ∈ {CONTINUE_AUTHORIZED, PROMPT_INTENT, PROMPT_ACCEPTED, CONTINUATION_READY, OPENED}` 时，`promptDigest` 非空且与持久化 prompt 文本重算一致；
2. `checkpointState = committed` 时，`checkpointMessageId` 与 `checkpointDigest` 均非空；
3. content 语言固定后 `language` 非空；恢复必须复用该值，不得按当前 Host locale 重算；
4. `attempts[].approvalDigest` 必须与 canonicalization.md §6.3 的重算值一致；`operation` 使用 `mark-opened`；
5. `lastError.code` 与 `attempts[].errorCode` 必须属于 errors.md 的统一枚举；
6. 任何 `outcome ∈ {pending, dispatched, unknown}` 的 attempt 都不得被 GC 或压缩掉。

---

## 8. 校验命令

当前仓库只包含协议与向量，不包含实现。以下命令均为**离线**，不安装依赖、不访问网络。

### 8.1 语法检查（仅标准库）

```bash
cd /Users/zuowenjie/Projects/dsh-session-handoff

# 单个文件（失败即非零退出）
python3 -m json.tool protocol/v1/content.schema.json > /dev/null

# 全部协议与向量 JSON
for f in protocol/v1/*.json test-vectors/*.json test-vectors/*/*.json; do
  python3 -m json.tool "$f" > /dev/null || { echo "INVALID JSON: $f"; exit 1; }
done
```

### 8.2 Schema 校验

JSON Schema 2020-12 校验需要实现（Node/Python 均可）。仓库尚未内置校验器；若环境已安装 Python `jsonschema`，可：

```bash
python3 - <<'PY'
import json, sys
from jsonschema import Draft202012Validator

schema = json.load(open("protocol/v1/content.schema.json"))
doc = json.load(open("test-vectors/content/valid-01.json"))
errors = sorted(Draft202012Validator(schema).iter_errors(doc), key=lambda e: list(e.path))
for e in errors:
    print("ERROR:", list(e.path), e.message)
sys.exit(1 if errors else 0)
PY
```

`jsonschema` 不是协议依赖；`handoff-core`（EXECUTION_PLAN P0/P1）将提供无网络、可锁定的 `validate-protocol` 脚本，届时以该脚本为唯一 CI 校验入口，例如：

```bash
# 实现交付后可用（本版本仅有协议文件）
node packages/handoff-core/scripts/validate-protocol.mjs --schema protocol/v1/content.schema.json <file>
node packages/handoff-core/scripts/validate-package.mjs <package-directory>
node packages/handoff-core/scripts/run-vectors.mjs test-vectors
```

### 8.3 向量回放

`test-vectors/canonical/*.json` 的 `expected` 含 `canonicalManifestBytes`、`manifestSha256`、`artifactSha256`、`packageHash`。符合 canonicalization.md 的实现 MUST 逐字节复现这些值；任何差异都视为 canonicalizer 缺陷。`test-vectors/README.md` 说明固定输入与负向用例。

---

## 9. 与 DESIGN.md 的关系

DESIGN v3.2 已回写以下协议收紧项，本目录与主设计不再保留两套字段：

1. **证据单一源**：`evidence.json` 是唯一证据数组，claim 用 `evidenceIds` 引用；`file-observation` 使用 `filePath` 与 `fileSha256AtCapture`，`trust` 由 kind 固定。
2. **manifest 结构**：`source.fingerprint`/`source.input` 为 `{algorithm, value}`；`validationProfile` 必填；`extensions` 键必须 reverse-DNS（DSH 为 `dev.chatobuild.dsh`）。
3. **哈希前缀**：所有哈希字段统一为 `sha256:<64 lowercase hex>`。
4. **`packageHash`**：artifact path UTF-8 字节升序 + 长度/域分隔 preimage；`COMMITTED.json` 排除。
5. **命名**：统一使用 `manifestSha256`。
6. **content**：每 claim 恒有 `evidenceIds`；`limits` 声明生产者预算；supersession 用 id 引用。
7. **摘要**：`checkpointDigest`/`promptDigest`/`approvalDigest` 由 canonicalization §6 唯一定义。
8. **`handoff.md`**：UTF-8、LF、末尾恰好一个 LF、纯函数渲染。
9. **journal**：`journalVersion` 独立；schema 包含 checkpoint/prompt 摘要、language 和统一错误码。
10. **最低 profile**：自动 Continue 要求 `L1-source-verified`。

任何协议行为变更必须先改本目录 schema/spec、提升 `formatVersion` 或发布勘误，再回写 DESIGN；不得只改主文档或只改实现。
