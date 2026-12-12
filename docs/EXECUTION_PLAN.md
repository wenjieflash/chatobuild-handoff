# 执行计划

> **自动生成，请勿手改。** 来源：[`plan/plan.yaml`](../plan/plan.yaml) + [`workflow.yaml`](../workflow.yaml)。运行 `pnpm plan:build` 重新生成；CI 用 `pnpm plan:check` 阻止漂移。
> 更新时间：2026-12-09 计划版本：v2 单位：AI-effective-hours

## 1. 第一性原理

- Every task has a single observable output and a fail-closed evidence path.
- Dependencies are explicit; no task is "done" because a document says so.
- Human gates are separate from AI work and cannot be self-approved.
- Estimates are ranges; the critical path is computed from the model, not narrated.
- External wait, credentials and account-plan limits are excluded from AI hours.

## 2. 当前状态

- 完成：**43/45**
- 进行中：**0**
- 可立即开始：`T0-PROBES`
- 计划总估算：**68.5–100 AI 小时**；人工主动参与：**3.5–5.5 小时**
- 关键路径：**57.5–84 AI 小时**
- 当前阶段：**P2-complete**；Portable v0.1 complete; DSH Prepare v0.2 complete; Automated v1 pending
- 下一动作：request G4P skill install/review authorization

| Phase | 目标 | 完成 | AI 估算 | 人工 |
|---|---|---:|---:|---:|
| S0 | 规格冻结 | 4/4 | 8–12h | 0–0h |
| P0 | 产品与追溯 | 4/4 | 3–4h | 0.5–0.5h |
| Q0 | 质量与 CI 基线 | 4/4 | 5.5–8h | 0–0h |
| P1 | Portable core | 6/6 | 11–14h | 0–0h |
| P2 | Skill 与公开 RC | 3/3 | 5–6h | 1–2h |
| T0 | DSH 运行时探针 | 0/2 | 3–4h | 0–0h |
| D1 | DSH Preview/Prepare | 11/11 | 19–29h | 0–0h |
| A1 | Continue/恢复/Client | 6/6 | 8–14h | 0–0h |
| A2 | 崩溃与真实 dogfood | 2/2 | 3–4h | 1–2h |
| A3 | 发布身份与最终发布 | 3/3 | 3–5h | 1–1h |

## 3. 里程碑

| 里程碑 | 状态 | 未完成任务 | 未通过门禁 |
|---|---|---|---|
| Portable v0.1 | **complete** | — | — |
| DSH Prepare v0.2 | **complete** | — | — |
| Automated v1 | **pending** | — | `G2A`, `G3A`, `G4A`, `G5` |

## 4. 阶段依赖

```mermaid
flowchart LR
  S0 --> P0 --> Q0 --> P1 --> P2 --> T0 --> D1 --> A1 --> A2 --> A3
```

## 5. 门禁

| Gate | 内容 | 人工 | 前置任务 | 当前状态 |
|---|---|---:|---|---|
| G0 | 仓库、License、首发范围 | 是 | `P0-SIGNOFF` | 可申请 |
| G1 | 一次性 DSH 探针授权 | 是 | `P2-RELEASE` | 可申请 |
| G2P | Portable 真实 dogfood | 是 | `P1-CONFORMANCE` | 可申请 |
| G3P | 公开 Portable RC | 是 | `P2-RELEASE` | 可申请 |
| G4P | Skill 安装/审核 | 是 | `P2-RELEASE` | 可申请 |
| G2A | 自动化真实 dogfood | 是 | `A2-DOGFOOD` | 可申请 |
| G3A | 公开自动化 RC | 是 | `A2-DOGFOOD` | 可申请 |
| G4A | 既有 Skill 兼容核验 | 是 | `A2-DOGFOOD` | 可申请 |
| G5 | npm/索引/发布授权 | 是 | `A3-ARTIFACTS` | 可申请 |

## 6. 任务

### S0 — 规格冻结

| 任务 | Owner | 估算 | 依赖 | 状态 | 输出 / 证据 |
|---|---|---:|---|---|---|
| `S0-PROTOCOL` 冻结协议 schema/canonicalization/向量 | ai | 3–4h | — | — | **done** | protocol/v1, test-vectors；`reports/schema.json` |
| `S0-CONTRACTS` 冻结 Remote/error/journal/checkpoint/renderer/redaction | ai | 2–3h | — | — | **done** | protocol/v1；`docs/verification/Q0.md` |
| `S0-PRODUCTUX` 冻结产品/UX/运维/质量契约 | ai | 2–3h | — | — | **done** | docs/PRODUCT_CONTRACT.md, docs/UX_SPEC.md, docs/OPERATIONS.md, CODE_QUALITY.md；`docs/product-signoff.md` |
| `S0-AUDIT` 独立一致性与门禁审查 | joint | 1–2h | — | `S0-PROTOCOL`, `S0-CONTRACTS`, `S0-PRODUCTUX` | **done** | docs/work-orders/S0-review.md；`docs/work-orders/S0-review.md` |

### P0 — 产品与追溯

| 任务 | Owner | 估算 | 依赖 | 状态 | 输出 / 证据 |
|---|---|---:|---|---|---|
| `P0-REPO` 本地仓库、Apache-2.0、CI 骨架 | ai | 1–2h | — | `S0-AUDIT` | **done** | LICENSE, .github, package.json；`.github/workflows/ci.yml` |
| `P0-CONTRACT` 产品契约与 Non-goals 定稿 | joint | 1–1h | — | `S0-PRODUCTUX` | **done** | docs/PRODUCT_CONTRACT.md；`docs/product-signoff.md` |
| `P0-TRACE` 需求 ID 追溯与状态模型 | ai | 1–1h | — | `P0-REPO`, `P0-CONTRACT` | **done** | docs/TRACEABILITY.md, workflow.yaml；`docs/TRACEABILITY.md` |
| `P0-SIGNOFF` 用户产品签核 | human | 0–0h | 0.5–0.5h | `P0-CONTRACT` | **done** | docs/product-signoff.md；`docs/product-signoff.md` |

### Q0 — 质量与 CI 基线

| 任务 | Owner | 估算 | 依赖 | 状态 | 输出 / 证据 |
|---|---|---:|---|---|---|
| `Q0-TOOLCHAIN` ESLint/tsc/架构/死码/重复/覆盖率/变异工具链 | ai | 3–4h | — | `P0-REPO` | **done** | eslint.config.js, quality/；`reports/eslint.json` |
| `Q0-CI` Node 22/24 CI 与本地防护 | ai | 1–2h | — | `Q0-TOOLCHAIN` | **done** | .github/workflows/ci.yml, .githooks；`docs/verification/Q0.md` |
| `Q0-SCHEMA` schema 向量校验接入 CI | ai | 1–1h | — | `Q0-TOOLCHAIN`, `S0-PROTOCOL` | **done** | scripts/validate-schemas.mjs；`reports/schema.json` |
| `Q0-EVIDENCE` 质量报告与故意违规 selftest | ai | 0.5–1h | — | `Q0-CI`, `Q0-SCHEMA` | **done** | quality-report.json, scripts/quality-selftest.mjs；`docs/verification/Q0.md` |

### P1 — Portable core

| 任务 | Owner | 估算 | 依赖 | 状态 | 输出 / 证据 |
|---|---|---:|---|---|---|
| `P1-VALIDATOR` content/evidence/manifest/committed validator | ai | 2–3h | — | `Q0-EVIDENCE` | **done** | src/protocol；`reports/schema.json` |
| `P1-CANON` JCS/hash/packageHash 生产实现 | ai | 2–2h | — | `P1-VALIDATOR` | **done** | src/canonical；`test-vectors/canonical` |
| `P1-EVIDENCE` 证据校验与 redaction-v1 | ai | 2–3h | — | `P1-VALIDATOR`, `P1-CANON` | **done** | src/redact, src/protocol/validate-evidence.js；`reports/security` |
| `P1-RENDER` 六节确定性 renderer 与 golden | ai | 2–2h | — | `P1-EVIDENCE` | **done** | src/render；`reports/render` |
| `P1-PACKAGE` 不可变包写入与 verify | ai | 2–2h | — | `P1-CANON`, `P1-RENDER` | **done** | src/package；`reports/package` |
| `P1-CONFORMANCE` 全向量、崩溃/质量基线与 S 级门槛 | joint | 1–2h | — | `P1-VALIDATOR`, `P1-CANON`, `P1-EVIDENCE`, `P1-RENDER`, `P1-PACKAGE` | **done** | docs/verification/P1.md；`quality-report.json` |

### P2 — Skill 与公开 RC

| 任务 | Owner | 估算 | 依赖 | 状态 | 输出 / 证据 |
|---|---|---:|---|---|---|
| `P2-SKILL` 自包含 handoff-package Skill | ai | 2–3h | — | `P1-CONFORMANCE` | **done** | skills/handoff-package；`reports/skill` |
| `P2-RELEASE` 公开 RC、Skill 安装、哈希归档 | joint | 3–3h | — | `P2-SKILL` | **done** | docs/verification/release.md；`docs/verification/release.md` |
| `P2-SKILLS-SH` skills.sh 发布与索引证据 | human | 0–0h | 1–2h | `P2-RELEASE` | **done** | docs/verification/skills-sh.md；`docs/verification/skills-sh.md` |

### T0 — DSH 运行时探针

| 任务 | Owner | 估算 | 依赖 | 状态 | 输出 / 证据 |
|---|---|---:|---|---|---|
| `T0-PROBES` DSH Remote/seed/policy/flush 探针 | ai | 2–3h | — | `P2-RELEASE` | **planned** | docs/verification/T0.md；`docs/verification/T0.md` |
| `T0-TOPOLOGY` 一次性 profile/failpoint 测试拓扑 | ai | 1–1h | — | `T0-PROBES` | **planned** | test/integration；`docs/verification/T0.md` |

### D1 — DSH Preview/Prepare

| 任务 | Owner | 估算 | 依赖 | 状态 | 输出 / 证据 |
|---|---|---:|---|---|---|
| `D1-PREVIEW` 就绪快照与 Preview | ai | 1–2h | — | `T0-TOPOLOGY` | **done** | plugins/dsh-session-handoff；`docs/verification/D1.md` |
| `D1-PREPARE` Prepare 适配与不可变包写入 | ai | 2–3h | — | `T0-TOPOLOGY`, `P1-CONFORMANCE` | **done** | plugins/dsh-session-handoff；`docs/verification/D1.md` |
| `D1-DOGFOOD` DSH Prepare 个人可用 dogfood | joint | 1–1h | — | `D1-HSM`, `D1-SOURCES`, `D1-STATE`, `D1-RENDER`, `D1-GOLDEN`, `D1-EVAL` | **done** | docs/verification/D1.md；`docs/verification/D1.md` |
| `D1-PROMPT` 固定人工续接提示与审核卡 | ai | 1–2h | — | `D1-PREPARE` | **done** | plugins/dsh-session-handoff；`docs/verification/D1.md` |
| `D1-HSM` 冻结 Handoff State Model 与阻断规则 | ai | 2–3h | — | `D1-CONTRACTS` | **done** | docs/design/HANDOFF_STATE_MODEL.md, protocol/v1/handoff-state.schema.json, test-vectors；`docs/verification/D1.md` |
| `D1-SOURCES` 实现 git/测试/plan/审批/工具事件来源适配器 | ai | 3–4h | — | `D1-HSM` | **done** | packages/dsh-handoff/sources；`docs/verification/D1.md` |
| `D1-STATE` 实现规范化、去重、冲突、过期与 gap report | ai | 2–3h | — | `D1-HSM`, `D1-SOURCES` | **done** | packages/dsh-handoff/state；`docs/verification/D1.md` |
| `D1-RENDER` HSM 到六段式、provenance 与审核卡渲染 | ai | 1–2h | — | `D1-STATE` | **done** | packages/dsh-handoff/render；`docs/verification/D1.md` |
| `D1-GOLDEN` 建立 HSM golden fixtures 与期望 gap/渲染 | ai | 2–3h | — | `D1-HSM` | **done** | test/fixtures/hsm；`docs/verification/D1.md` |
| `D1-EVAL` 实现 blind successor 与交接质量指标 | ai | 2–3h | — | `D1-GOLDEN`, `D1-RENDER` | **done** | test/eval；`docs/verification/D1.md` |
| `D1-CONTRACTS` 冻结 adapter、包映射、授权、redaction 与迁移契约 | ai | 2–3h | — | `D1-PROMPT` | **done** | docs/design/D1_CONTRACTS.md, packages/dsh-handoff/contracts.js, protocol/v1/review.schema.json；`docs/verification/D1.md` |

### A1 — Continue/恢复/Client

| 任务 | Owner | 估算 | 依赖 | 状态 | 输出 / 证据 |
|---|---|---:|---|---|---|
| `A1-JOURNAL` journal/reducer/lease/fencing | ai | 1–2h | — | `D1-DOGFOOD` | **done** | src/journal；`docs/verification/A1.md` |
| `A1-CHILD` seeded child create | ai | 2–3h | — | `A1-JOURNAL`, `T0-PROBES` | **done** | src/child；`docs/verification/A1.md` |
| `A1-CHECKPOINT` checkpoint/prompt 摘要与写入 | ai | 1–2h | — | `A1-CHILD` | **done** | src/checkpoint；`docs/verification/A1.md` |
| `A1-CONTINUE` Continue 线性化点与恢复 | ai | 1–2h | — | `A1-CHECKPOINT` | **done** | src/continue；`docs/verification/A1.md` |
| `A1-CLIENT` Client 卡片、审核、a11y | ai | 2–3h | — | `A1-CONTINUE` | **done** | plugins/dsh-session-handoff/client.js；`docs/verification/A1.md` |
| `A1-RECOVERY` outcome-unknown 核对与 abandon | ai | 1–2h | — | `A1-JOURNAL`, `A1-CONTINUE` | **done** | src/recovery；`docs/verification/A1.md` |

### A2 — 崩溃与真实 dogfood

| 任务 | Owner | 估算 | 依赖 | 状态 | 输出 / 证据 |
|---|---|---:|---|---|---|
| `A2-CRASH` 真实崩溃、升级、回滚矩阵 | joint | 3–4h | — | `A1-RECOVERY`, `A1-CLIENT` | **done** | docs/verification/A2.md；`docs/verification/A2.md` |
| `A2-DOGFOOD` 自动化 dogfood 与验收 | human | 0–0h | 1–2h | `A2-CRASH` | **done** | docs/verification/A2.md；`docs/verification/A2-DOGFOOD.md` |

### A3 — 发布身份与最终发布

| 任务 | Owner | 估算 | 依赖 | 状态 | 输出 / 证据 |
|---|---|---:|---|---|---|
| `A3-ARTIFACTS` tarball/身份/SBOM/索引 | ai | 2–3h | — | `A2-DOGFOOD` | **done** | docs/verification/release.md；`docs/verification/release.md` |
| `A3-PUBLISH` 最终发布与干净 profile Discover | human | 0–0h | 1–1h | `A3-MARKET` | **done** | docs/verification/A3.md；`docs/verification/A3.md` |
| `A3-MARKET` 市场/索引 Discover 证据 | ai | 1–2h | — | `A3-ARTIFACTS` | **done** | docs/verification/market.md；`docs/verification/market.md` |

## 6.1 Definition of Done

| 任务 | DoD |
|---|---|
| `D1-PREVIEW` | Tool listed in isolated profile; bounded output; no write/session creation; test passes. |
| `D1-PREPARE` | Legacy prototype is explicitly marked legacy and cannot serve as D1-DOGFOOD evidence. |
| `D1-DOGFOOD` | Runs on the current repository in the isolated profile only.<br>Package has no blocking gaps for the sampled task; unknown fields are explicit.<br>Human reviewer records accept/reject and rationale.<br>Continue remains blocked unless authorization is approved.<br>No production profile, publish, or self-approval. |
| `A1-JOURNAL` | Journal survives process restart with contiguous seq and deterministic reduce.<br>Corrupt envelope and unknown event fail closed.<br>Lease acquire/renew/release and expiry/reclaim tested.<br>Stale fencing token is rejected.<br>No requestId-based dedupe is assumed.<br>Evidence recorded in docs/verification/A1.md. |
| `A1-CHILD` | Structural seed is used and journaled before create.<br>Lease/fencing is checked before agents.create.<br>Success journals checkpoint/committed; failure journals create/failed and returns recovery.<br>No prompt or Continue occurs in this task.<br>Held lease prevents a second creator.<br>Evidence recorded in docs/verification/A1.md. |
| `A1-CHECKPOINT` | Checkpoint message is written once and hash-verified.<br>Existing valid checkpoint is reused without duplication.<br>Journal records summary/validated/failed events.<br>Prompt is not called when checkpoint validation fails.<br>Prompt rejection returns recovery.<br>No Continue authorization.<br>Evidence recorded in docs/verification/A1.md. |
| `A1-CONTINUE` | Fresh flow reaches CONTINUATION_READY exactly once.<br>Second call reuses journal and does not re-prompt.<br>PROMPT_ACCEPTED resumes to ready without prompt.<br>CHILD_INTENT without reconciliation fails closed.<br>Abandon works and cannot abandon ready.<br>No automatic retry after recovery.<br>Evidence recorded in docs/verification/A1.md. |
| `A1-CLIENT` | Card registers and renders in the real isolated Web UI.<br>Checkbox click and keyboard Space update status.<br>Tab/Enter activate the copy button.<br>Card state resets when session changes.<br>Native approval shows allow/reject and writes review only on allow.<br>Continue is blocked without review and reaches ready with approval. |
| `A1-RECOVERY` | Live child reconciles to CHECKPOINT_COMMITTED.<br>Cold resume reconciles to CHECKPOINT_COMMITTED.<br>Absent child journals recovery/failed and stays RECOVERY_REQUIRED.<br>No create, prompt or automatic retry occurs.<br>Settled states are unchanged.<br>Evidence recorded in docs/verification/A1.md. |
| `A2-CRASH` | Deterministic crash matrix passes.<br>Real SIGKILL process crash leaves readable journal.<br>Self-contained upgrade and rollback boot in isolated profile.<br>Real governed child continuation reaches CONTINUATION_READY.<br>Old non-self-contained commit is rejected as rollback target. |
| `A2-DOGFOOD` | Human runs D1-D4 in an isolated profile.<br>Exactly one child and one prompt on happy path.<br>Reject writes no approval and blocks continuation.<br>Crash/restart produces no duplicate create/prompt.<br>Stale lease rejects the second creator.<br>Evidence and sign-off recorded in docs/verification/A2-DOGFOOD.md. |
| `A3-ARTIFACTS` | Deterministic tarball builds twice with the same hash.<br>Package is self-contained, installs and boots in an isolated profile.<br>SBOM, SHA256SUMS and PROVENANCE are written.<br>Packed package imports outside the monorepo.<br>Evidence recorded in docs/verification/release.md. |
| `A3-PUBLISH` | Public Git/index release exists.<br>Discover lists the version.<br>Install from Discover completes in an isolated profile.<br>Evidence recorded in docs/verification/A3.md. |
| `D1-PROMPT` | Review card binds handoffId/packageHash and states that it is not Continue authorization. |
| `A3-MARKET` | Public HTTPS index is published and validates.<br>Plugin Market lists the plugin from the index.<br>Install from Discover completes in an isolated profile.<br>Exact Git source commit and package path are shown.<br>Evidence recorded in docs/verification/market.md. |
| `D1-HSM` | Schema compiles; all HSM vectors validate.<br>Required/unknown/none/conflict/stale/blocking matrix has executable tests.<br>Every blocking field has a named gap code and a Continue fail-closed test.<br>Design doc and schema are linked; human approval is recorded separately. |
| `D1-SOURCES` | Adapters for git, tests, plan, approvals and tool-events each have fixtures.<br>Adapter failure yields unknown/adapter-error, never a crash or fabricated fact.<br>No network access; all collection is bounded and deterministic.<br>Adapter contract tests prove provenance IDs and hashes.<br>Text fallback can only produce inferred/candidate records. |
| `D1-STATE` | Dedupe, supersession, conflict and staleness each have positive and negative tests.<br>Gap report marks missing/unknown/conflict/stale and blocking state.<br>Same input produces byte-identical JSON after canonicalization.<br>Schema invariants and required-field rules are enforced. |
| `D1-RENDER` | HSM maps to all six sections plus provenance and gap appendix.<br>Golden snapshots are deterministic; no repeated full-message quote.<br>Review card binds handoffId and packageHash.<br>Renderer never creates a child session or grants Continue. |
| `D1-GOLDEN` | All eleven fixture categories exist, including injection and secret cases.<br>Each fixture has expected HSM, gap report and rendered Markdown.<br>Fixtures contain no real secrets; redaction behavior is asserted.<br>pnpm test fails when expected and actual diverge. |
| `D1-EVAL` | Blind successor sees only the package and answers all critical questions.<br>A hallucinated fact fails the evaluation.<br>Metrics are emitted: required coverage, unsupported claims, conflicts/stale, blind accuracy.<br>CI uses a deterministic scripted successor; no model dependency for the gate. |
| `D1-CONTRACTS` | Adapter result/timeout/error contract has executable tests.<br>HSM artifact path and packageHash/stateHash mapping are explicit.<br>Review record schema binds handoffId and packageHash and cannot be model-approved.<br>Redaction covers secrets, paths, headers and injection-looking text.<br>Legacy/hsm engine migration and default-off rollout are explicit. |


## 7. 关键路径

```text
S0-PROTOCOL (3–4h)
  ↓
S0-AUDIT (1–2h)
  ↓
P0-REPO (1–2h)
  ↓
Q0-TOOLCHAIN (3–4h)
  ↓
Q0-CI (1–2h)
  ↓
Q0-EVIDENCE (0.5–1h)
  ↓
P1-VALIDATOR (2–3h)
  ↓
P1-CANON (2–2h)
  ↓
P1-EVIDENCE (2–3h)
  ↓
P1-RENDER (2–2h)
  ↓
P1-PACKAGE (2–2h)
  ↓
P1-CONFORMANCE (1–2h)
  ↓
P2-SKILL (2–3h)
  ↓
P2-RELEASE (3–3h)
  ↓
T0-PROBES (2–3h)
  ↓
T0-TOPOLOGY (1–1h)
  ↓
D1-PREPARE (2–3h)
  ↓
D1-PROMPT (1–2h)
  ↓
D1-CONTRACTS (2–3h)
  ↓
D1-HSM (2–3h)
  ↓
D1-SOURCES (3–4h)
  ↓
D1-STATE (2–3h)
  ↓
D1-RENDER (1–2h)
  ↓
D1-EVAL (2–3h)
  ↓
D1-DOGFOOD (1–1h)
  ↓
A1-JOURNAL (1–2h)
  ↓
A1-CHILD (2–3h)
  ↓
A1-CHECKPOINT (1–2h)
  ↓
A1-CONTINUE (1–2h)
  ↓
A1-CLIENT (2–3h)
  ↓
A2-CRASH (3–4h)
  ↓
A2-DOGFOOD (0–0h)
  ↓
A3-ARTIFACTS (2–3h)
  ↓
A3-MARKET (1–2h)
```

## 8. 计划纪律

- 状态只在 `workflow.yaml` 更新；任务、依赖、估算只在 `plan/plan.yaml` 更新。
- 完成任务必须提交对应 evidence；没有 evidence 的 done 由 `pnpm plan:check` 和代码审查阻断。
- 估算变化必须更新 `plan/plan.yaml` 并重新生成，不接受手改本文。
- 外部等待、账户升级、凭据获取不计入 AI 小时；它们作为 gate/阻塞记录。
- 任何阶段的范围变化先改 DESIGN/Work Order，再改计划模型。
