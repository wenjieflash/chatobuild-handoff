# Chatobuild 会话交接 — 运维与供应链规范 v1

> **状态**：S0 初稿（G0 定稿并冻结）；**G3/G5 为发布阻断门禁**
> **日期**：2026-12-08
> **适用范围**：公开仓库 `chatobuild-handoff`、npm 包、`handoff-package` Skill、GitHub Release、自定义 DSH format-1 索引、运行数据、安全响应与维护
> **配套文档**：[DESIGN.md](./DESIGN.md)、[EXECUTION_PLAN.md](./EXECUTION_PLAN.md)、[CODE_QUALITY.md](../CODE_QUALITY.md)、[PRODUCT_CONTRACT.md](./PRODUCT_CONTRACT.md)、[UX_SPEC.md](./UX_SPEC.md)
> **证据分级**：沿用 DESIGN 的 **Verified / Probe**。未在目标版本实测的控制只能标为 Probe，不得写成“已支持”。

**本文的“世界级”不是认证徽章，而是四种可验证属性：**

1. **身份可证明**：每个发布产物都能追溯到唯一 commit、唯一 tag、唯一 CI 运行和唯一 tarball 哈希；
2. **产物可复现**：两个独立构建环境对同一 commit 产出字节一致的 tarball；
3. **访问可最小化**：发布使用 OIDC 短时凭据、环境审批和 2FA，不存在可长期滥用的发布 token；
4. **失败可恢复**：数据可导出、发布可弃用、索引可回滚、漏洞有 SLA、维护者失联有预案。

没有证据的控制一律不算达标。**“配置过”不是证据，“最近一次真实运行通过”才是证据。**

---

## 0. 范围、威胁模型与 v1 分级

### 0.1 阶段映射

| 里程碑 | 纳入本规范的范围 | 本文首次强制的章节 |
|---|---|---|
| **Portable v0.1** | 公开仓库、`handoff-core` 源码、`handoff-package` Skill 树、GitHub Release 归档 | §3 治理、§4.1/§4.3/§4.4 确定性归档、§6.5 公共证据、§8.1–§8.4 |
| **DSH Prepare v0.2** | DSH 插件 Preview/Prepare、本地测试 tarball、KV 日志、包清理 | §5–§7（Preview/Prepare）、§6（KV） |
| **Automated v1** | Continue、checkpoint、恢复、npm 插件发布、自定义 DSH 索引、完整 SLO | §1–§2、§4.2/§4.5、§5–§7（Continue/checkpoint）、§9.4 全部门禁 |

Portable v0.1 **不发布 npm 插件包**，也不被 DSH T0 探针或自动化门禁阻塞；Portable 的 GitHub Release 只归档 Skill/协议/源码与哈希，不创建可执行插件 npm 制品。npm、双构建、索引和完整 SLO 从 Automated v1（A3/G5）起强制。

本文是 S0 规格硬化产物，与 `PRODUCT_CONTRACT.md`、`UX_SPEC.md` 一起在 S0 审查后形成候选，**G0 定稿并标记 `frozen`**；冻结后的变更走 §15。支持指标与产品契约 §10 冲突时，以产品契约为准并回写本文。

### 0.2 规范用语

- **MUST / 必须**：违反即阻断合入或发布，除非走 §12 的有效豁免。
- **MUST NOT / 禁止**：默认无例外，安全关键项不可豁免。若 §1.6 break-glass 导致 provenance 缺失，必须公开披露并复盘。
- **SHOULD / 应当**：默认执行；偏离必须在 PR 或发布证据中说明。
- **MAY / 可以**：可选能力，不得写成 v1 承诺。
- 文中 `V1` 指该里程碑首次公开发布前必须通过；`后续` 指明确不进入 v1 声明、只能列入 roadmap 的增强。

### 0.3 威胁模型

| 威胁 | 典型路径 | 主控制 | 检测/证据 |
|---|---|---|---|
| 发布账号或 CI 令牌被窃 | 长期 `NPM_TOKEN` 泄漏、PAT 滥用 | OIDC + 2FA + environment 审批 + 禁止长期 token | `npm token list`、workflow grep、provenance |
| 依赖投毒 / typosquatting | 新增传递依赖、install 脚本、浮动版本 | lockfile + 精确版本 + `ignore-scripts` + 依赖预算 + SBOM | lockfile diff、SBOM、audit |
| 构建环境被篡改 | 不可信 Action、缓存污染、fork PR | Actions 全 SHA + 最小权限 + 发布 job 隔离 | `check-actions-pins`、permissions 审计 |
| Git 历史 / 分支 / tag 被改写 | force-push、移动 tag、直接 push main | ruleset + linear history + 不可变 tag | `gh api` ruleset、`git log --merges` |
| 发布 tarball 被替换 | registry 被投毒、本地重打包 | 双容器同 SHA + SHA256SUMS + registry readback | 双 SHA 比对、readback 哈希 |
| 索引被劫持 / 降级 | Pages 被改、默认版本回退 | HTTPS + append-only + `releaseSequence` + 明确信任边界 | 索引探针、sequence 校验 |
| 包 / 证据泄密 | 真实转录、绝对路径、canary 进入公开仓库 | 仅合成证据 + 脱敏 + gitleaks + 发布前扫描 | canary 测试、public-evidence-scan |
| 用户数据被误删 | 卸载、清理、升级 | 三副本 + 三档 purge + 导出 + 卸载不清数据 | 数据生命周期测试 |
| 维护者失联 | 单人持有全部权限 | 恢复包 + 备份维护者 + 访问清单 | 季度访问复核 |
| 漏洞不披露 / 拖延 | 公开 issue、无 SLA | SECURITY.md + 私有 advisory + SLA | advisory 记录、SLA 计时 |
| 本地资源耗尽 / 卡死 | 无界缓存、大包、长事务 | 配额 + TTL + SLO + 资源上限 | `ops-report.json`、quota 测试 |

### 0.4 “世界级”控制的 v1 分级

> **判定规则**：标 `V1` 的控制必须在对应里程碑首次公开发布前全部通过。标“后续”的控制**不得**写入 v1 发布声明，只能写为 roadmap；把后续能力说成“已具备”属于发布阻断级虚假声明。

| 控制 | 首次强制 | 后续增强（不进入 v1 声明） |
|---|---|---|
| npm 账号 / 组织 2FA | **V1**：`auth-and-writes` | 全员硬件密钥 / passkey |
| Trusted Publishing + OIDC | **V1** | 多发布者审批链 |
| environment `npm-release` 审批 | **V1**：至少 1 名 reviewer | 至少 2 名 + prevent self-review |
| `--provenance` + GitHub attestation | **V1** | cosign / Rekor / SLSA L3 |
| 禁止长期 npm token | **V1** | 自动令牌审计与轮换 |
| break-glass | **V1**：仅安全紧急 | 硬件密钥托管 / 双人恢复 |
| pnpm 固定 + lockfile | **V1** | 持续依赖最小化 |
| `ignore-scripts` + 构建脚本白名单 | **V1** | 沙箱化构建 |
| Dependabot + npm audit | **V1** | OSV / VEX / 自动修复 |
| SBOM CycloneDX | **V1**：source + release | 签名 SBOM / VEX / CSAF |
| license allowlist | **V1** | 法务复核 / 专利审查 |
| Actions 全 SHA 固定 | **V1** | zizmor / step-security 策略 |
| branch protection + linear history | **V1** | 签名提交 / 强制 2 人审批 |
| 不可变 `v*` tag | **V1** | GitHub immutable releases + 透明日志 |
| CODEOWNERS | **V1** | 敏感路径强制 2 名 code owner |
| secret scanning + push protection | **V1** | 自定义模式 + 自动轮换 |
| gitleaks | **V1** | 全历史持续扫描 + 泄露取证 |
| merge queue | 后续（见 §3.5 触发条件） | 多维护者 / 高 PR 吞吐时启用 |
| tarball `files` 白名单 | **V1** | 自动最小化 |
| 双容器 pack 同 SHA | **V1** | 三平台 bit-for-bit |
| `SOURCE_DATE_EPOCH` | **V1** | 完整可复现构建证明 |
| `SHA256SUMS` | **V1** | cosign 签名 + Rekor |
| registry readback | **V1** | 自动回读 + 监控 |
| 索引 HTTPS / exact spec / digest | **V1** | 宿主校签 + CDN 监控 |
| 索引 append-only / anti-downgrade | **V1**：策略与 CI 校验 | 宿主强制执行 |
| 索引签名 | 后续 | minisign / Ed25519 + 宿主校验 |
| 插件安装前 hash 校验 | **V1**：外部脚本 + T0 探针 | 宿主内置 preinstall 校验 |
| 三副本一致性 | **V1**：DSH v0.2+ | 自动对账 |
| 配额 | **V1** | 自适应配额 / 告警 |
| TTL | **V1**：策略 + 手动执行 | 自动调度清理 |
| purge 三档 | **V1**：DSH v0.2+；Portable 至少包档 | 图形化清理 / 审计导出 |
| 卸载不清数据 | **V1** | 自动备份提示 |
| 公共证据脱敏 | **V1** | 自动 DLP / 双人复核 |
| Preview / Prepare / Continue SLO | **V1**：对应里程碑 | 长稳监控 / 趋势告警 |
| 失败率 / 错误预算 | **V1** | 自动发布阻断 |
| 资源上限 | **V1** | 压力测试矩阵 |
| 安全披露 SLA | **V1** | 外部审计 / 漏洞赏金 |
| 支持版本窗口 | **V1** | 长期支持分支 |
| 弃用 / EOL | **V1** | 自动迁移工具 |
| issue triage | **V1** | 社区轮值 |
| bus factor | **V1**：恢复包 + 备份读者 | bus factor ≥ 2（v1.0 前） |
| 维护节奏 | **V1** | 维护者团队 |
| CI 最小权限 | **V1** | 细粒度 OIDC 策略 |
| 证据与 commit 绑定 | **V1** | 透明日志 |
| 回滚 / 弃用 | **V1** | 自动回滚 |

> **v1 发布声明不得声称**：索引签名已被 DSH 宿主验证、99.9% 托管 SLA、自动 TTL 清理、bus factor ≥ 2、merge queue、SLSA L3、Windows/Linux 支持，或“世界级认证”。这些只能在 roadmap 中出现。

### 0.5 权威与冲突处理

- **DESIGN.md** 是产品行为与安全不变量权威；**CODE_QUALITY.md** 是代码门禁权威；本文是发布、供应链、数据生命周期与维护权威。
- 三者冲突时，**取更严格者**；不得用本文放宽 DESIGN 的权限、脱敏、恢复或证据不变量。
- 任何控制若要降级，只能走 §12 豁免；安全关键项不可降级。
- 本文的命令名（如 `handoff-purge`、`pnpm bench:ops`）是语义契约；实现时可调整拼写，但三档语义、确认门槛和证据要求不得削弱，调整必须同时更新本文与 DESIGN。
- 本文引用的 `scripts/*.mjs` 是 R3 发布门禁脚本；Q0 只落地 `quality-report`/`waiver` 相关工具，不实现 branch/tag/index/双构建脚本。脚本存在前，用同节命令人工执行并留证；脚本与本文冲突时以本文为准并修复脚本。

### 0.6 命令与证据约定

以下命令默认在仓库根目录、`bash`、UTC 时区执行：

```bash
export REPO=chatobuild/chatobuild-handoff
export PKG=@chatobuild/dsh-session-handoff
export VERSION=0.1.0
export TAG="v$VERSION"
export TAG_COMMIT="$(git rev-parse "$TAG^{commit}")"
export EVID="ops/release-evidence/$TAG"
```

- 依赖工具：`git`、Node、pnpm、npm、`gh`、`jq`、`gitleaks`、`actionlint`、`docker`、`openssl`；Linux 下 `shasum -a 256` 可用 `sha256sum` 等价替换。
- 本文使用 `ops/` 与 `scripts/` 作为运维证据/门禁脚本的逻辑路径；若 S0 冻结的仓库布局把它们放在 `docs/ops/` 等位置，路径可等价映射，但证据内容与门禁语义不变。
- 所有发布证据写入 `$EVID/`，随 GitHub Release 附件保存。
- 任何“通过”必须同时有：命令、退出码、commit/tag、工具版本、产物哈希。
- 代码变更会使受影响证据失效；必须重新运行受影响门禁，不能复用旧绿勾。

---

## 1. 发布身份与信任根

### 1.1 账号、组织与 2FA

- 每个维护者使用**个人 npm 账号**；禁止共享账号、禁止 CI bot 使用密码登录。
- npm 账号开启 **`auth-and-writes`**；npm 组织 `chatobuild` 强制要求成员 2FA。
- 恢复码离线保存（密码管理器 + 离线副本）；至少一名备份维护者持有组织 owner 权限（单人期见 §8.6）。
- GitHub 组织同样强制 2FA；发布相关仓库权限仅授予需要的人。

**验证：**

```bash
npm whoami
npm profile get tfa          # 期望 auth-and-writes
npm org ls chatobuild --json | jq -r 'to_entries[] | select(.value=="owner") | .key'  # 期望至少 2 名 owner；单人期记录例外
```

### 1.2 npm Trusted Publishing / OIDC

发布只允许从 GitHub Actions 通过 **Trusted Publishing** 执行，不允许本地 `npm publish`（break-glass 除外）。

npm 包设置中的 Trusted Publisher 必须精确配置：

| 字段 | 值 |
|---|---|
| Provider | GitHub Actions |
| Organization / User | `chatobuild` |
| Repository | `chatobuild-handoff` |
| Workflow filename | `release.yml` |
| Environment | `npm-release` |

发布 job 必须具备：

```yaml
permissions:
  contents: read
  id-token: write        # 仅 publish job
```

- `id-token: write` **只出现在 publish job**；构建、测试、打包 job 一律无 OIDC 权限。
- npm CLI 版本固定（Trusted Publishing GA 要求 npm ≥ 11.5.1；以 R3 时 npm 官方支持矩阵复核并记录）。**不得**在 workflow 中 `npm install -g npm@latest`。
- 仓库公开；provenance 的 source 必须可公开追溯。私有仓库不得声称“公开 provenance”。

### 1.3 environment approval

GitHub environment `npm-release` 必须配置：

- **Required reviewers**：至少 1 名；团队 ≥ 2 人时至少 2 名，并开启 **Prevent self-review**。
- **Deployment branches and tags**：仅 `v*` tag（或受保护的 release 分支）。
- **Wait timer**：0；不要用等待时间冒充审批。
- **Environment secrets**：为空。OIDC 发布不需要任何长期 secret。
- 审批记录保存在 workflow run；发布证据引用 run URL 和 approver。
- **单人期例外**：只有一名维护者时，允许 release manager 自批，但必须在 G5 记录例外与补偿控制；团队 ≥ 2 人后必须开启 prevent self-review，禁止自批。

**验证：**

```bash
gh api "repos/$REPO/environments/npm-release" > "$EVID/npm-release-env.json"
jq -e '.protection_rules | map(.type) | index("required_reviewers") != null' \
  "$EVID/npm-release-env.json"
jq -e '.deployment_branch_policy.custom_branch_policies == true or .deployment_branch_policy.protected_branches == true' \
  "$EVID/npm-release-env.json"
gh api "repos/$REPO/environments/npm-release/secrets" | jq -e '.secrets | length == 0'
```

### 1.4 `--provenance` 与 attestation

发布命令必须包含：

```bash
npm publish --provenance --access public --tag "$DIST_TAG"
```

- `DIST_TAG`：正式版 `latest`，预发布 `next`；禁止用 `latest` 发布 RC。
- 同时用 `actions/attest-build-provenance` 对 tarball 与 `SHA256SUMS` 生成 GitHub artifact attestation。
- attestation job 需要 `contents: read`、`id-token: write`、`attestations: write`；不得与 publish job 合并。
- npm provenance 与 GitHub attestation **二者都要有**；缺一不得宣称“可验证供应链”。

**验证（发布后）：**

```bash
npm view "$PKG@$VERSION" --json > "$EVID/registry.json"
jq -e '.dist.attestations.provenance != null' "$EVID/registry.json"
gh attestation verify "$EVID/chatobuild-dsh-session-handoff-$VERSION.tgz" \
  --repo "$REPO"
```

### 1.5 禁止长期 token

- 仓库、组织、environment、Dependabot 中**禁止**存在 `NPM_TOKEN`、`NODE_AUTH_TOKEN`、`_authToken` 或等价长期 npm 凭据。
- 禁止把 npm token 写入 `.npmrc`、脚本、Actions secret、发布说明或本地仓库文件。
- GitHub PAT 仅使用 fine-grained、短有效期；发布流程不需要 PAT，使用 `GITHUB_TOKEN` 与 OIDC。
- `npm token list` 中不得存在 automation token；发现即吊销并启动事件响应。

**验证：**

```bash
! grep -RInE 'NPM_TOKEN|NODE_AUTH_TOKEN|_authToken|npm_[A-Za-z0-9]{36}' \
    .github .npmrc package.json 2>/dev/null
gh api "repos/$REPO/actions/secrets" | jq -e '.secrets | length == 0'
gh api "repos/$REPO/environments/npm-release/secrets" | jq -e '.secrets | length == 0'
```

> 说明：如果仓库确实需要非发布类 secret（例如通知 webhook），必须列入 `ops/secrets-inventory.md`，写明用途、owner、轮换周期，并证明发布 job 不读取它。

### 1.6 break-glass（仅安全紧急）

OIDC / Trusted Publishing 不可用时，默认策略是**等待或推迟发布**，不是降级。

只有同时满足以下条件才允许 break-glass：

1. 存在已确认的安全漏洞，延迟发布会造成实际风险；
2. G5 授权 + 安全负责人（或项目负责人）双批准；
3. 使用交互式 `npm login`（2FA），**不写入任何 token 文件**；
4. 发布后立即 `npm logout`，并在 1 小时内完成 registry readback 与事件记录；
5. 发布说明明确标注“无 provenance”及原因；后续尽快用正常 OIDC 发布补丁版。

**禁止**把 break-glass 用于常规发布、赶工期或绕过 CI。每次 break-glass 必须在 7 天内完成复盘。

### 1.7 DOD — 发布身份

- [ ] `npm profile get tfa` 显示 `auth-and-writes`，证据存档；
- [ ] GitHub 组织与 npm 组织均强制 2FA，成员列表与 owner 列表存档；
- [ ] Trusted Publisher 配置截图/导出（repo、workflow、environment 三项精确匹配）；
- [ ] `release.yml` 的 publish job 含 `id-token: write`，其他 job 不含；
- [ ] 仓库、组织、environment、Dependabot 无长期 npm token（§1.5 命令通过）；
- [ ] environment `npm-release` 有 required reviewer、tag 限制、无 secrets；
- [ ] 最近一次发布有 npm provenance + GitHub attestation，`npm audit signatures` 通过；
- [ ] break-glass 文档存在，且最近 12 个月未在非紧急场景使用（或已复盘）。

---

## 2. 依赖与构建供应链

### 2.1 包管理器与工具链固定

根 `package.json` 必须固定：

```json
{
  "packageManager": "pnpm@<exact-version>+sha512.<hash>",
  "engines": {
    "node": ">=22.14.0 <25"
  }
}
```

- pnpm 版本通过 Corepack 固定；禁止 `pnpm@latest`。
- Node 发布矩阵：**22.x 与 24.x**；发布 job 固定到具体 patch（例如 `22.14.0`），并在证据中记录。
- 发布用 npm CLI 固定版本；与 pnpm 分离，避免 `npm@latest` 漂移。
- macOS 仅声明经测试的版本（DESIGN §1.4）；CI 使用 `ubuntu-24.04`，dogfood 记录 macOS 版本。
- 所有构建设置 `TZ=UTC`、`LANG=C.UTF-8`、`LC_ALL=C`、`umask 022`。

### 2.2 lockfile 与依赖锁定

- `pnpm-lock.yaml` 必须提交；CI 一律 `pnpm install --frozen-lockfile`。
- `pnpm-lock.yaml` 的 SHA-256 写入发布证据；lockfile 变化必须由 PR 明确审查。
- 依赖版本使用**精确版本**，禁止 `^`、`~`、`*`、`latest`、`git:`、`http:`；仅 DSH peer 依赖可使用兼容范围。
- 每个 registry 依赖必须有 `resolution.integrity`；缺失即阻断。
- 禁止未声明的传递依赖被直接 import；`knip` / `dependency-cruiser` 负责架构与死依赖。
- 依赖预算沿用 CODE_QUALITY §5.3：`handoff-core` 运行时依赖 ≤ 2；插件只允许 DSH peer + bundled core；Skill 只用 Node 标准库。

`.npmrc` 基线：

```ini
registry=https://registry.npmjs.org/
save-exact=true
engine-strict=true
strict-peer-dependencies=true
prefer-frozen-lockfile=true
ignore-scripts=true
```

- `ignore-scripts=true` 默认阻断 install 脚本；确需构建的包通过 `pnpm.onlyBuiltDependencies` 白名单逐项批准，并记录理由。
- 禁止 `postinstall` 下载二进制、执行远程代码或修改发布产物。

### 2.3 Dependabot

`.github/dependabot.yml` 必须覆盖：

```yaml
version: 2
updates:
  - package-ecosystem: npm
    directory: "/"
    schedule:
      interval: weekly
      day: monday
      time: "03:00"
      timezone: "UTC"
    open-pull-requests-limit: 5
    groups:
      production:
        dependency-type: production
      development:
        dependency-type: development
    labels: ["dependencies", "supply-chain"]

  - package-ecosystem: github-actions
    directory: "/"
    schedule:
      interval: weekly
    labels: ["dependencies", "github-actions"]
```

- 安全更新必须开启；**禁止自动合并**到 `main`。
- 运行时依赖更新必须人工审查 + 全量 CI；开发依赖也至少通过 CI 与 license 检查。
- GitHub Actions 更新由 Dependabot 提议，仍以完整 SHA 形式合入。
- 每月检查一次 open Dependabot alerts；high/critical 必须清零或走漏洞 SLA。

### 2.4 漏洞审计

- 每次 PR 运行 `pnpm audit --audit-level=high`；发布前额外运行生产依赖审计。
- **high / critical 必须为 0**；medium 在 30 天内修复或有补偿控制；low 进入下一个 minor。
- 无可用修复时，必须记录 `ops/waivers.yaml`：影响、利用条件、补偿控制、owner、到期日（≤90 天），不得用 `audit --ignore` 永久静默。
- `npm audit` 有已知盲区；SBOM + Dependabot + 定期人工复核共同兜底。

### 2.5 SBOM（CycloneDX）

每个发布必须生成两份 SBOM：

1. **source SBOM**：仓库全部依赖（含 dev）；
2. **release SBOM**：实际发布 tarball 解包后的运行时依赖树。

要求：

- bundled core 必须作为独立 component 列出（`name`/`version`/`purl` 或自定义标识/`sha256`），不能因为位于 `dist/core/` 而省略；其哈希必须与 `verify-pack` 的 core 哈希一致。

- 格式 **CycloneDX JSON**，`specVersion` ≥ 1.5（目标 1.6）；
- 每个组件包含 `name`、`version`、`purl`、`licenses`、`hashes`（可得时）；
- 组件按 `purl` 排序，保证可复现；
- 不含本机绝对路径、用户名、环境变量或私有 registry 凭据；
- SBOM 自身纳入 `SHA256SUMS`，并由 attestation 覆盖。

参考命令（工具在 Q0 固定版本；以 cdxgen 为例）：

```bash
pnpm exec cdxgen -t pnpm -o "$EVID/sbom-source.cdx.json" --spec-version 1.6
# release SBOM：在干净临时目录安装实际 tarball 后生成
pnpm exec cdxgen -t npm -o "$EVID/sbom.cdx.json" --spec-version 1.6 \
  --project-name "$PKG" --project-version "$VERSION"
```

**验证：**

```bash
jq -e '.bomFormat=="CycloneDX" and (.specVersion|split(".")[0]|tonumber)>=1' \
  "$EVID/sbom.cdx.json"
jq -e '[.components[] | select(.purl == null)] | length == 0' "$EVID/sbom.cdx.json"
! jq -r '.. | strings' "$EVID/sbom.cdx.json" | grep -Eq '/Users/|/home/|[A-Za-z]:\\'
```

### 2.6 license allowlist

**允许的 SPDX 许可证**（发布包运行时依赖）：

```text
MIT
Apache-2.0
BSD-2-Clause
BSD-3-Clause
ISC
0BSD
CC0-1.0（仅限 fixture / 文档，不得用于代码依赖）
```

**禁止**：GPL-2.0/3.0、AGPL-3.0、LGPL-2.1/3.0、SSPL-1.0、BUSL-1.1、Elastic-2.0、Commons-Clause、专有许可证、`UNKNOWN`、`SEE LICENSE IN ...`、无许可证文件。

- 发布 tarball 必须包含 `LICENSE`、`NOTICE`；有 bundled 第三方代码时增加 `THIRD_PARTY_NOTICES.md`。
- 双许可证依赖只有全部选项都在 allowlist 时才算通过；否则阻断。
- 开发依赖若为 copyleft，必须证明不会进入发布包，并登记 `ops/waivers.yaml`（owner、到期日、补偿控制），不得直接忽略。
- license gate 脚本必须检查 **source 与 release 两棵树**，不能只查 lockfile。

参考命令：

```bash
pnpm licenses list --json > "$EVID/licenses.json"
node scripts/license-gate.mjs --allowlist ops/license-allowlist.json \
  --input "$EVID/licenses.json" --strict
```

### 2.7 GitHub Actions 固定 SHA

- 所有 `uses:` 必须固定到 **40 位 commit SHA**，并以注释标出版本，例如：

```yaml
- uses: actions/checkout@<40-hex-sha> # v4.2.2
```

- 禁止 `@main`、`@master`、`@v4`、`docker://image:latest`。
- 仅允许 allowlist 中的 action（`ops/allowed-actions.txt`）；新增 action 必须评审其发布者、权限、维护状态。
- 禁止 `pull_request_target`；如必须使用，不得 checkout PR head、不得注入 secrets。
- 所有 job 顶层 `permissions` 最小化；checkout 设置 `persist-credentials: false`。
- `actionlint` 作为 CI 门禁；workflow 语法错误阻断合入。

**验证：**

```bash
node scripts/check-actions-pins.mjs --workflows .github/workflows \
  --allowlist ops/allowed-actions.txt
actionlint
node scripts/check-workflow-permissions.mjs --workflows .github/workflows
```

### 2.8 vendored 代码

- Skill 运行时仅使用 Node 标准库；确需第三方时，必须 vendored 到 `third_party/<name>/`。
- 每个 vendored 项必须有：上游 URL、commit/tag、许可证、SHA-256、补丁说明、`VENDOR.md`。
- vendored 代码不得含 install 脚本、网络下载、混淆代码或未声明二进制。
- vendored 内容必须出现在 SBOM 与 `NOTICE` 中。

### 2.9 DOD — 供应链

- [ ] `packageManager` 与 Node 版本固定，Corepack 可用；证据记录 pnpm/npm/Node 精确版本；
- [ ] `pnpm install --frozen-lockfile` 在干净 checkout 通过，lockfile 无未提交变化；
- [ ] lockfile 中所有 registry 依赖有 integrity；无 `^`/`~`/`latest`/`git:` 运行时依赖；
- [ ] `ignore-scripts=true`，构建脚本白名单逐项有理由；
- [ ] Dependabot 覆盖 npm + github-actions，安全更新开启，自动合并关闭；
- [ ] `pnpm audit --audit-level=high` 无 high/critical；medium 有 issue/waiver；
- [ ] source + release SBOM 均通过 CycloneDX 校验，无本地路径；
- [ ] license gate 在 source 与发布树上通过；`LICENSE`/`NOTICE` 在 tarball 中；
- [ ] 所有 Actions 固定 40 位 SHA，allowlist 之外无 action；`actionlint` 通过；
- [ ] 无 vendored 代码，或 vendored 项全部有许可证/哈希/SBOM 记录。

---

## 3. 仓库治理

### 3.1 分支保护与线性历史

`main` 必须由 ruleset（优先）或 classic protection 保护：

- 禁止直接 push；所有变更走 PR；
- 禁止 force-push、禁止删除分支；
- 要求 **linear history**（squash/rebase，禁止 merge commit）；
- 要求状态检查全部通过（见 §9.1），且分支必须最新；required checks 至少包括 `quality`、`test (22)`、`test (24)`、`package`、`sbom`、`license`、`gitleaks`、`actions-pins`、`workflow-permissions`；新增 job 只有加入 ruleset 才算门禁；
- 要求 conversation resolution；
- 要求至少 1 名 reviewer；团队 ≥ 2 人时敏感路径要求 CODEOWNERS 审批；
- 管理员同样受约束；bypass 仅限有审计记录的 break-glass 账号。

**验证：**

```bash
# 统一脚本同时支持 rulesets 与 classic protection；退出码非零即失败。
# 必须检查：PR 必需、required checks 齐全、linear history、禁 force-push、禁删除、管理员受约束。
node scripts/check-branch-protection.mjs --repo "$REPO" --branch main \
  --json "$EVID/main-protection.json"

# main 上不得有 merge commit
test "$(git log --merges --oneline origin/main | wc -l | tr -d ' ')" = "0"
```

### 3.2 不可变 `v*` tag

- 版本 tag 使用 annotated tag（推荐签名）：`git tag -s vX.Y.Z -m "..."`；
- tag 一旦推送**永不移动、永不删除**；ruleset 对 `refs/tags/v*` 限制 update/delete；
- 发布错误的唯一修复方式是发布新 patch，不是改 tag；
- tag 必须指向 `main` 上已通过 CI 的 commit；
- 如果 GitHub 提供 immutable releases，启用；否则以 `SHA256SUMS` + attestation 作为补偿。

**验证：**

```bash
git cat-file -t "$TAG"                     # 期望 tag（annotated）
git merge-base --is-ancestor "$TAG_COMMIT" origin/main
git for-each-ref "refs/tags/$TAG" --format='%(objecttype) %(objectname)'
gh api "repos/$REPO/rulesets" > "$EVID/rulesets.json"
# ruleset 必须包含 refs/tags/v*，且 update/deletion 受限
node scripts/check-tag-protection.mjs --repo "$REPO" --pattern 'refs/tags/v*' \
  --json "$EVID/tag-protection.json"
```

### 3.3 CODEOWNERS

`.github/CODEOWNERS` 至少覆盖：

```text
*                                   @chatobuild/maintainers
/packages/handoff-core/             @chatobuild/core-owners
/plugins/dsh-session-handoff/       @chatobuild/plugin-owners
/protocol/                          @chatobuild/protocol-owners
/skills/handoff-package/            @chatobuild/skill-owners
/.github/                           @chatobuild/release-owners
/ops/                               @chatobuild/release-owners
/market/                            @chatobuild/release-owners
/SECURITY.md                        @chatobuild/security-owners
/LICENSE                            @chatobuild/maintainers
```

- CODEOWNERS 不能有语法错误；`gh api repos/$REPO/codeowners/errors` 返回的 `.errors` 必须为空。
- 敏感路径：`.github/`、`SECURITY.md`、`LICENSE`、`market/`、`ops/`、发布脚本、quality 配置。
- 团队 ≥ 2 人时，敏感路径至少 2 名 code owner 审批；单人期记录例外（§8.6）。

### 3.4 secret scanning、push protection 与 gitleaks

三层防护必须同时存在：

1. **GitHub secret scanning**：启用；
2. **Push protection**：启用，阻止含已知 secret 的 push；
3. **gitleaks**：pre-commit + CI 全历史扫描。

`.gitleaks.toml` 至少包含：

- npm token（`npm_` 前缀）；
- GitHub PAT（`ghp_`、`github_pat_`）；
- 常见云厂商 key（AWS `AKIA...` 等）；
- 私钥块（`BEGIN ... PRIVATE KEY`）；
- 模型 provider key（OpenAI/DeepSeek/Anthropic 等，按实际使用补充）；
- 高熵通用 API key（谨慎调参，避免误报淹没）。

规则：

- 新仓库不得导入私有 monorepo 历史；公开历史必须干净。
- 误报只能通过 `ops/gitleaks-allowlist.yaml` 放行，写明 fingerprint、owner、理由、到期日（≤90 天）；禁止永久全局 allowlist。
- 发现真实 secret：1 小时内吊销/轮换 → 清理受影响产物 → 事件记录 → 复盘；公开历史无法“删除即安全”，必须假定已泄露。

**验证：**

```bash
gh api "repos/$REPO" \
  | jq -e '.security_and_analysis.secret_scanning.status == "enabled"
           and .security_and_analysis.secret_scanning_push_protection.status == "enabled"'

gh api "repos/$REPO/secret-scanning/alerts?state=open" | jq -e 'length == 0'
gitleaks detect --source . --redact --exit-code 1 --config .gitleaks.toml
gitleaks protect --staged --redact --config .gitleaks.toml
```

### 3.5 PR、合并与 merge queue

- 一个 PR 只服务一个行为或一个 DOD 项；源码 diff 原则上 ≤ 400 行（fixture/生成文件除外）。
- PR 模板必须包含：需求 ID、风险级别、数据影响、安全影响、证据位置、回滚方式。
- PR 标题使用 Conventional Commits；squash 后保持线性历史。
- 单人期允许自我批准，但必须：全部门禁绿、PR 模板完整、发布证据记录“单人自审”；团队 ≥ 2 人后禁止敏感路径自审。
- **merge queue 为后续能力**，满足任一触发条件时启用：
  - 活跃维护者 ≥ 3；
  - 连续 4 周每周 PR ≥ 10；
  - 因“分支过期”导致的重复 CI 每周 ≥ 3 次。
  启用后必须保持与 `main` 相同的 required checks，不允许 queue 绕过。

### 3.6 DOD — 仓库治理

- [ ] `main` ruleset 生效：PR、linear、required checks、禁 force-push/删除、conversation resolution；
- [ ] 管理员不能被用于绕过保护，break-glass 有审计；
- [ ] `v*` tag 不可变，tag 为 annotated（或签名），指向 `main` 已通过 CI 的 commit；
- [ ] CODEOWNERS 覆盖所有敏感路径，`codeowners/errors` 的 `.errors` 为空；
- [ ] secret scanning + push protection 均为 `enabled`，开放告警为 0；
- [ ] gitleaks pre-commit 与 CI 均通过，allowlist 无过期项；
- [ ] PR 模板与风险分级存在；最近 PR 可追溯到需求 ID 与证据；
- [ ] merge queue 未启用时，记录触发条件与当前计数；启用时 required checks 不被绕过。

---

## 4. 可复现构建与产物完整性

### 4.1 tarball `files` 白名单

npm 包的 `files` 必须是**显式白名单**，不得依赖 `.npmignore` 的隐式排除。示例：

```json
{
  "files": [
    "index.js",
    "client.js",
    "cordis.patch.yml",
    "locale/",
    "docs/DETAIL.md",
    "docs/PRIVACY.md",
    "icon.svg",
    "dist/core/",
    "LICENSE",
    "NOTICE",
    "README.md"
  ]
}
```

必须排除：

```text
src/  test/  protocol/  quality/  ops/  .github/  docs/verification.md
workflow.yaml  node_modules/  *.map（除非运行时确实需要）  coverage/  .env*
```

`scripts/verify-pack.mjs` 必须检查：

- 必需文件全部存在（`package.json`、`README.md`、`LICENSE`、`NOTICE`、入口文件、`dist/core/`）；
- 禁止前缀零命中；
- 无绝对路径、无 `node_modules`、无 `.env`、无测试 fixture；
- 文件数 ≤ 40；解包大小 ≤ 8 MiB；tarball ≤ 2 MiB；
- bundled core 的版本与 SHA-256 等于 `packages/handoff-core` 的构建产物；
- `package.json` 的 `name/version/engines/exports` 与发布计划一致。

**验证：**

```bash
npm pack --dry-run --json > "$EVID/pack-dry-run.json"
jq -r '.[0].files[].path' "$EVID/pack-dry-run.json" | LC_ALL=C sort > "$EVID/pack-files.txt"
node scripts/verify-pack.mjs --files "$EVID/pack-files.txt" --manifest package.json
```

### 4.2 双容器 pack 同 SHA

同一 commit 必须在**两个独立容器环境**中完整构建并打包，产出 tarball 的 SHA-256 必须一致。

环境要求：

- 同一 OCI 镜像 digest（例如 `node:22.14.0-bookworm@sha256:<digest>`）；
- 同一 pnpm/npm/Node 版本；pnpm 由 Corepack 固定，npm 在容器内安装与 publish job 相同的精确版本（如 11.5.1）；
- 不同的工作目录、UID、容器实例、挂载路径与墙钟时间；
- 同一 `SOURCE_DATE_EPOCH`、`TZ=UTC`、`LANG=C`、`LC_ALL=C`、`umask 022`；
- 从 `git archive` 的干净源码构建，不依赖本地未提交文件或缓存产物。

参考脚本 `ops/scripts/pack-repro.sh`：

```bash
#!/usr/bin/env bash
set -euo pipefail

TAG_COMMIT="${1:?usage: pack-repro.sh <commit> <out-dir>}"
OUT="${2:?usage: pack-repro.sh <commit> <out-dir>}"
IMAGE="node:22.14.0-bookworm@sha256:<PINNED_DIGEST>"
NPM_VERSION="${NPM_VERSION:-11.5.1}"

export SOURCE_DATE_EPOCH="$(git show -s --format=%ct "$TAG_COMMIT")"
export TZ=UTC LANG=C LC_ALL=C

rm -rf "$OUT" && mkdir -p "$OUT"

for run in a b; do
  work="$(mktemp -d)"
  git archive "$TAG_COMMIT" | tar -x -C "$work"

  docker run --rm \
    --user "$(id -u):$(id -g)" \
    -e SOURCE_DATE_EPOCH -e TZ -e LANG -e LC_ALL -e NPM_VERSION \
    -e HOME=/tmp -e COREPACK_HOME=/tmp/corepack -e COREPACK_ENABLE_DOWNLOAD_PROMPT=0 \
    -v "$work:/src" -v "$OUT:/out" \
    -w /src "$IMAGE" \
    bash -euxo pipefail -c '
      npm install --global --prefix /tmp/npm-cli "npm@$NPM_VERSION"
      export PATH="/tmp/npm-cli/bin:$PATH"
      npm --version
      corepack pnpm --version
      corepack pnpm install --frozen-lockfile --ignore-scripts
      corepack pnpm --filter @chatobuild/dsh-session-handoff build
      cd plugins/dsh-session-handoff
      npm pack --ignore-scripts --pack-destination /out
      mv /out/*.tgz "/out/run-'"$run"'.tgz"
    '

  rm -rf "$work"
done

sha_a="$(shasum -a 256 "$OUT/run-a.tgz" | awk '{print $1}')"
sha_b="$(shasum -a 256 "$OUT/run-b.tgz" | awk '{print $1}')"

test "$sha_a" = "$sha_b"
printf '%s  run-a.tgz\n%s  run-b.tgz\n' "$sha_a" "$sha_b" > "$OUT/dual-pack.SHA256SUMS"
```

规则：

- 任一差异即阻断发布；不得用“源码相同”替代字节相同。
- 若 `npm pack` 产生非确定性 mtime/owner，改用 `tar --sort=name --mtime=@$SOURCE_DATE_EPOCH --owner=0 --group=0 --numeric-owner` + `gzip -n` 重打包，并验证 `npm install` 仍可安装。
- 建议追加 macOS 本地第三次构建作为观察项；v1 阻断条件是“两个容器同 SHA”。

### 4.3 `SOURCE_DATE_EPOCH`

- 值来自目标 commit 的提交时间：`git show -s --format=%ct "$TAG_COMMIT"`。
- 构建脚本、生成器、JSON 排序、文档渲染必须使用该时间或固定常量；禁止写入 `new Date()` 的当前时间。
- 生成的 schema/template/SBOM 必须确定性排序；SBOM 的 `metadata.timestamp` 固定为 `SOURCE_DATE_EPOCH` 对应的 UTC 时间。
- 若某工具无法接受 `SOURCE_DATE_EPOCH`，必须在构建后归一化，并在 `ops/reproducibility.md` 记录例外。

### 4.4 `SHA256SUMS`

**A. Portable v0.1（无 npm / 无插件 tgz）**：

```text
handoff-package-<version>.tar.gz          # Skill 树确定性归档
protocol-fixtures.tar.gz
quality-report.json
```

**B. Automated v1（A3/G5，在 A 基础上追加）**：

```text
chatobuild-dsh-session-handoff-<version>.tgz
sbom.cdx.json
ops-report.json
market/index.json
```

生成与验证：

```bash
cd "$EVID"
find . -maxdepth 1 -type f ! -name SHA256SUMS -print0 \
  | LC_ALL=C sort -z \
  | xargs -0 shasum -a 256 > SHA256SUMS
shasum -a 256 -c SHA256SUMS
```

规则：

- `SHA256SUMS` 使用两空格分隔的相对文件名；
- 附件上传 GitHub Release，并在 Release 正文给出验证命令；
- `SHA256SUMS` 本身由 GitHub attestation 覆盖；
- 发布后产生的 `registry.json`、`attestation.json` 等写入 `$EVID/post-publish/`，不修改已生成的 `SHA256SUMS`，由 `manifest.json` 记录其哈希；
- cosign 对 `SHA256SUMS` 的签名是**后续增强**，v1 不宣称已签名。

### 4.5 registry readback

发布后必须从 npm registry 重新读取并比对，不能只看本地 `npm publish` 输出。

```bash
# 1. 等待版本可见（最多 10 分钟；不要重复 publish）
for i in $(seq 1 20); do
  npm view "$PKG@$VERSION" version >/dev/null 2>&1 && break
  sleep 30
done

# 2. 元数据
npm view "$PKG@$VERSION" --json > "$EVID/registry.json"
jq -e --arg v "$VERSION" --arg c "$TAG_COMMIT" \
  '.version == $v and .gitHead == $c' "$EVID/registry.json"

# 3. 下载 registry tarball 并比对 SHA-256
mkdir -p "$EVID/readback"
npm pack "$PKG@$VERSION" --ignore-scripts --pack-destination "$EVID/readback" >/dev/null
shasum -a 256 "$EVID/readback"/*.tgz

# 4. integrity 比对（npm dist.integrity 是 tarball 的 sha512）
TGZ="$(find "$EVID" -name '*.tgz' -print -quit)"
local_integrity="sha512-$(openssl dgst -sha512 -binary "$TGZ" | openssl base64 -A)"
jq -e --arg i "$local_integrity" '.dist.integrity == $i' "$EVID/registry.json"

# 5. 签名 / provenance
TMP="$(mktemp -d)"
(cd "$TMP" && npm init -y >/dev/null && npm install "$PKG@$VERSION" --ignore-scripts)
(cd "$TMP" && npm audit signatures)
```

失败处理：

- 哈希或 `gitHead` 不匹配 → **阻断发布**，按安全事件处理；不得“重新发布覆盖”。
- npm 已存在同版本且内容不同 → npm 不允许覆盖；只能弃用并发布新 patch。
- registry 延迟可见不等于失败；等待并记录时间，不要重复 publish。

### 4.6 跨产物身份矩阵

| 身份 | 期望 | 证据 |
|---|---|---|
| RC commit | 经 G5 审核的冻结 commit | `manifest.json` |
| tag | annotated，指向该 commit | `git cat-file -t` |
| npm `gitHead` | 等于 tag commit | `registry.json` |
| registry tarball SHA-256 | 等于本地双容器 SHA | `SHA256SUMS` + readback |
| `dist.integrity` | 等于本地 tarball sha512 | `registry.json` |
| SBOM 主体 | 覆盖实际发布 tarball | `sbom.cdx.json` + attestation |
| Skill 树哈希 | 等于归档记录 | `handoff-package-<v>.tar.gz` |
| 索引 install spec | 精确版本 + integrity | `market/index.json` |
| quality/ops 报告 | `commit` 等于 tag commit | 两份报告 |
| GitHub attestation | 主体 digest 等于 tarball SHA | `gh attestation verify` |

任一不匹配 = 发布阻断或事件。

### 4.7 DOD — 产物完整性

- [ ] `files` 为显式白名单；`pack-files.txt` 无禁止路径；大小在限额内；
- [ ] 双容器构建产出的 tarball SHA-256 完全一致；差异已阻断并定位；
- [ ] `SOURCE_DATE_EPOCH` 已导出并记录；生成文件无墙钟时间；
- [ ] `SHA256SUMS` 覆盖全部发布附件，`shasum -c` 通过；
- [ ] registry readback 的 `version`、`gitHead`、`dist.integrity`、tarball SHA 全部匹配；
- [ ] `npm audit signatures` 与 `gh attestation verify` 通过；
- [ ] 跨产物身份矩阵逐项有证据，无“内容相同”式口头声明；
- [ ] 实际 tarball 在隐藏 checkout 的空临时目录可安装并通过 smoke test。

---

## 5. 自定义 DSH 索引与插件安装信任

### 5.1 明确信任边界（V1）

> **V1 的 DSH format-1 自定义索引只作为“发现 / 版本指针”层，不作为密码学信任根。**
>
> 截至本文写作，尚未证明 DSH 宿主会验证索引签名或 `integrity`。因此 v1 的信任链是：
>
> **HTTPS + 受保护仓库 + npm provenance + GitHub attestation + `SHA256SUMS` + 用户可执行的安装前校验脚本。**
>
> 索引签名是**后续增强**；在宿主实现校验前，任何“索引已签名所以安装可信”的表述都是虚假声明。

T0 必须探明并记录：

- Plugin Manager 是否校验 npm `integrity`；
- 是否支持本地 tarball / `file:` 安装；
- 是否支持索引签名或公钥；
- 卸载是否删除插件数据。

探针结果写入 `docs/compatibility.md`；未探明前按“不校验”处理。

### 5.2 索引内容与摘要

索引必须是静态 JSON，通过 HTTPS 提供，且每个可安装项包含：

```json
{
  "formatVersion": 1,
  "releaseSequence": 7,
  "generatedAt": "2026-12-08T00:00:00Z",
  "plugins": [
    {
      "id": "dsh-session-handoff",
      "version": "0.1.0",
      "channel": "stable",
      "install": {
        "type": "npm",
        "spec": "@chatobuild/dsh-session-handoff@0.1.0",
        "integrity": "sha512-...",
        "tarballSha256": "..."
      },
      "engines": { "dsh": ">=0.2.2-rc.5 <0.3.0" },
      "minSecureVersion": "0.1.0",
      "deprecated": false,
      "releaseNotes": "https://github.com/chatobuild/chatobuild-handoff/releases/tag/v0.1.0"
    }
  ]
}
```

> 精确字段名以安装版 DSH 的 format-1 文档 / T0 探针为准；本节规定安全语义。若宿主字段不支持某项，必须在 `docs/compatibility.md` 明确写出“不支持”，不得假设。

规则：

- `install.spec` 必须精确版本，禁止 `latest`、`^`、`*`；
- `integrity` 与 `tarballSha256` 必须与 `SHA256SUMS` 一致；
- `engines.dsh` 必须如实；未知 DSH major 失败关闭；
- 图标单独存放并哈希，索引不引用远程脚本；
- `releaseSequence` 单调递增，作为 anti-downgrade 的序列号。

### 5.3 anti-downgrade

- 每次发布 `releaseSequence` 必须严格大于线上值；CI 比较线上索引与待发布索引。
- 默认安装版本只能向前移动；回退到更低 semver 仅允许作为**安全回滚**，必须：
  - 有 `ops/incidents/<id>.md` 事件记录；
  - 在索引中标记 `rollback: true`、`rollbackReason`、`incidentId`；
  - 在 Release / README 公开说明；
  - 不静默执行。
- 客户端不得自动降级已安装版本；若宿主支持，安装前比较 `installed >= minSecureVersion`，不满足时警告或阻断。
- 旧索引快照保留在 git 历史；禁止 force-push 或改写发布历史。

参考校验：

```bash
node scripts/check-index-sequence.mjs \
  --live "https://<index-host>/index.json" \
  --next market/index.json \
  --incident "${INCIDENT_ID:-}"
```

### 5.4 索引部署与可用性

- 通过 GitHub Pages / 静态对象存储部署；源在受保护分支，禁止手工 FTP 上传。
- 强制 HTTPS；无重定向（`http` → `https` 除外，且最终 200）；启用 HSTS（自定义域名时）。
- 缓存：`index.json` 短缓存（≤5 分钟）；图标长缓存（1 年，immutable）。
- 部署后探针：HTTP 200、JSON 可解析、`releaseSequence` 正确、图标 200、无混合内容。
- 每日定时探针（见 §9.1 `probe-index.yml`）；失败开 issue，不静默。
- 正式 99.9% 可用性监控与告警是**后续**；v1 以发布时探针 + 每日探针为准。

### 5.5 插件安装前 hash 校验能力

**V1 提供外部校验脚本**，不假设宿主内置校验。`scripts/verify-plugin-install.sh`：

```bash
#!/usr/bin/env bash
set -euo pipefail

PKG="${PKG:-@chatobuild/dsh-session-handoff}"
VERSION="${1:?usage: verify-plugin-install.sh <version>}"
EVID="${EVID:-ops/release-evidence/v$VERSION}"

TMP="$(mktemp -d)"
npm pack "$PKG@$VERSION" --ignore-scripts --pack-destination "$TMP" --prefer-online >/dev/null
TGZ="$(find "$TMP" -maxdepth 1 -name '*.tgz' -print -quit)"
ACTUAL="$(shasum -a 256 "$TGZ" | awk '{print $1}')"

grep -q "$ACTUAL" "$EVID/SHA256SUMS" || {
  echo "FAIL: tarball SHA-256 不在 SHA256SUMS 中" >&2
  exit 1
}

# 校验 npm registry 签名与 provenance
VERIFY_DIR="$(mktemp -d)"
( cd "$VERIFY_DIR" && npm init -y >/dev/null && npm install "$PKG@$VERSION" --ignore-scripts )
( cd "$VERIFY_DIR" && npm audit signatures )

echo "OK: $TGZ"
echo "SHA256: $ACTUAL"
```

安装路径优先级：

1. 若 DSH 支持本地 tarball：先校验，再安装该 tarball；
2. 否则从 registry 安装精确版本，安装后对插件目录做文件清单哈希，与 tarball 解包清单比对；
3. 无宿主校验能力时，README 必须明确写“高保证用户应先运行外部校验脚本”。

安装后文件清单哈希（`PLUGIN_DIR` 为 T0 记录的干净 profile 实际安装目录）：

```bash
( cd "$PLUGIN_DIR" && find . -type f -print0 \
  | LC_ALL=C sort -z \
  | xargs -0 shasum -a 256 ) > "$EVID/installed.SHA256SUMS"
```

**后续增强**：宿主内置 preinstall 校验（integrity + 签名 + anti-downgrade）；在实现前不得宣称。

### 5.6 DOD — 索引与安装

- [ ] `docs/compatibility.md` 记录 T0 对 integrity/签名/本地 tarball/卸载行为的探针结果；
- [ ] 索引通过 HTTPS 提供，无重定向，`index.json` 可解析，图标可加载；
- [ ] 每个 install spec 精确版本，`integrity`/`tarballSha256` 与 `SHA256SUMS` 一致；
- [ ] `releaseSequence` 单调，CI 校验；回退有 incident 记录与公开说明；
- [ ] 外部 `verify-plugin-install.sh` 在干净环境通过；
- [ ] 安装后文件清单哈希与 tarball 解包一致（若宿主不支持本地 tarball）；
- [ ] 索引签名未被宣称；文档明确写出当前信任边界；
- [ ] 每日索引探针存在，最近 7 天无未处理失败。

---

## 6. 数据生命周期、配额与隐私

### 6.1 三处副本

| 副本 | 位置 | 权威性 | 内容 | 默认保留 | 删除方式 |
|---|---|---|---|---|---|
| **A. 包** | `<workspace>/docs/handoff/<utc>-handoff-<id>/` | 包字节的权威来源 | `content.json`、`evidence.json`、`handoff.md`、`manifest.json`、`COMMITTED.json` | 用户数据，默认永久 | 用户显式 purge（§6.4 二/三档） |
| **B. KV 日志** | DSH profile 的插件存储（精确路径由 T0 记录） | 事务意图/阶段/哈希/attempt 的权威来源 | id、哈希、阶段、脱敏错误；不含原始 prompt | 终态 180 天，或最近 50 条事务，取较长者 | 三档 purge；升级保留 |
| **C. checkpoint** | 子 Session 持久日志 | 子会话实际收到内容的权威来源 | 检查点 user/message 及会话事件 | 随 Session 生命周期 | 仅 DSH 显式删除 Session，或三档 purge 的 `--include-checkpoint` |

一致性规则：

- **KV 不是外部操作已完成的唯一证据**（DESIGN §3.2）；恢复必须先核对包/子会话日志，再更新 KV。
- 包哈希不匹配 → `PACKAGE_HASH_MISMATCH`，阻断 Continue；绝不覆盖或重新生成同名包。
- KV 显示已提交但包缺失 → 阻断；不得在相同 `packageHash` 下重建。
- checkpoint 缺失/无效 → 阻断自动 Continue；不得用“子会话直接读包文件”作为回退。
- 三处不一致只能通过显式 `recover` 核对；禁止静默修复、禁止自动删除“看起来多余”的副本。

### 6.2 配额

默认配置（可下调，不得无上限）：

```yaml
maxPackageBytes: 4194304          # 4 MiB，包目录总大小
maxEvidenceBytes: 1048576         # 1 MiB
maxContentBytes: 524288           # 512 KiB
maxHandoffMarkdownBytes: 262144   # 256 KiB
maxArtifactsPerPackage: 8
maxKvTransactionBytes: 65536      # 64 KiB
maxHandoffRootBytes: 268435456    # 256 MiB
maxTransactionsRetained: 50
maxCheckpointBytes: 65536         # 64 KiB
```

- **Preview** 显示当前包/目录用量与配额状态；
- **Prepare** 在调用模型前估算输出大小，预计超限则阻断，不产生模型费用；
- **Continue** 在副作用前检查；超限则阻断并给出安全清理建议；
- 任何配额失败都不得截断证据、丢弃声明或写半包；复用 `PACKAGE_INVALID` 并附 `quota` 详情；若新增稳定错误码，必须同步 DESIGN §8；
- 达到 80% 配额时 UI 警告；100% 时拒绝新 Prepare，但保留读取/导出/清理。

### 6.3 TTL 与保留策略

| 数据 | TTL / 保留 | 执行方式 |
|---|---|---|
| 包 | 默认无 TTL；用户可设 `retentionDays` | 仅在显式 purge 时执行；v1 不做后台自动删除 |
| KV 终态记录 | 180 天或最近 50 条，取较长者 | 三档 purge / 显式清理 |
| 活动/未知事务 | **永不自动过期** | 只能人工核对后处理 |
| checkpoint | Session 生命周期 | DSH 显式删除；插件不自动删 |
| 本地结构化日志 | 30 天 | 轮转 |
| CI artifacts | 90 天 | GitHub 设置 |
| 发布证据 / Release 附件 | ≥ 5 年（建议永久） | 不自动删除 |
| 安全事件记录 | 3 年 | 受限访问 |
| 公开证据 | 随 Release 永久 | 脱敏后保存 |

- TTL 以 UTC `createdAt` 计算，不以文件 mtime 计算。
- “自动调度清理”是**后续**；v1 只提供策略、警告与显式命令，避免静默数据丢失。

### 6.4 purge 三档命令

> 命令名在实现时可调整，但三档语义、默认 dry-run、确认门槛不可削弱。所有 purge 必须先打印 JSON 清单，再执行。

#### 第一档：cache（安全，零用户数据）

```bash
handoff-purge --tier cache --dry-run
handoff-purge --tier cache --yes
```

删除范围**仅限**：

- `.handoff/tmp/`、构建/渲染临时文件；
- 无 `content.json` 的孤立空目录；
- 过期锁文件 / 失效租约记录；
- 可重建的派生产物。

**不得**删除任何含 `content.json` 的包目录，即使未提交。幂等；不需要 tombstone。

#### 第二档：package（删除终态包，保留账本）

```bash
handoff-purge --tier package --older-than 90d --keep-last 10 --dry-run
handoff-purge --tier package --older-than 90d --keep-last 10 --yes
```

规则：

- 只处理终态事务（`PREPARED`、`ABANDONED`、`FAILED`、`OPENED`）；
- 默认**排除**存在活动子会话/checkpoint 引用的事务；如确需删除，必须 `--include-referenced` 并二次提示；
- 保留 KV 账本、`packageHash`、tombstone 与审计记录（≥180 天）；
- 删除前将目录移入 `.trash/`，成功后再清理，保证中断可恢复；
- 绝不处理 `RECOVERY_REQUIRED`、`CONTINUE_AUTHORIZED` 未完成、状态未知的事务。

#### 第三档：all（彻底删除某次交接）

```bash
handoff-purge --tier all --handoff-id <uuid> --dry-run
handoff-purge --tier all --handoff-id <uuid> --include-checkpoint \
  --yes --confirm "PURGE <uuid>"
```

规则：

- 删除包 + KV + 索引 +（可选）checkpoint；
- checkpoint 删除依赖 DSH 显式 Session 删除；必须单独确认，不能随包默认删除；
- 只允许终态事务；活动/未知状态拒绝；
- 执行前提示并建议 `handoff-export`；
- 不影响其他 handoff、其他 Session 或父会话；
- 写入不可逆审计 tombstone（不含敏感内容）。

#### 卸载

- `dsh plugin remove` **不得删除**包、KV 账本或子 Session；
- 卸载前文档提示导出；卸载后数据仍在，重装可读取；
- 若 T0 发现宿主会删除插件存储，必须：发布阻断 → 增加导出提示/自动备份 → 文档明确写出；不得静默接受。

#### 导出 / 恢复

```bash
HANDOFF_ID="<uuid>"   # 替换为实际 handoffId
OUT="<dir>"           # 替换为导出目录
handoff-export --handoff-id "$HANDOFF_ID" --out "$OUT"
handoff-import --dry-run --from "$OUT"
handoff-import --from "$OUT" --verify-hashes
```

导出包必须含 manifest + 哈希；导入前验证；不得自动采纳身份不明的子会话。

### 6.5 公共证据脱敏

公共仓库 / Release / 文档只允许**合成或彻底脱敏**的证据。

规则：

- `test/fixtures/` 只允许合成数据；用固定 seed 生成；不得包含真实转录、真实 Session ID、真实用户路径、真实 provider 错误。
- 发布前扫描：gitleaks、绝对路径、邮箱/手机号、会话 id、canary、内部域名。
- 真实 dogfood 证据只保留在私有位置；公开只发布聚合指标、计数、合成样例。
- 公共证据需**两名人类**复核（单人期由 release manager + 独立 reviewer，见 §8.6）；复核记录签名/日期。
- canary 测试必须覆盖：模型出站请求、包、checkpoint、KV、UI 错误、公开证据；任一 canary 出现 = S0，阻断发布。

参考扫描：

```bash
gitleaks detect --source "$EVID" --no-git --redact --exit-code 1
! grep -RIE '/Users/|/home/|[A-Za-z]:\\|canary|BEGIN .*PRIVATE KEY' "$EVID"
node scripts/public-evidence-scan.mjs --path "$EVID"
```

### 6.6 隐私披露

README 必须明确：

- 哪些数据离开本机（仅 Prepare 时选定的脱敏历史 → 当前模型路由）；
- 不添加遥测、不上传包、不后台采集；
- 包是潜在敏感数据，默认不提交 git；
- 卸载不清数据及数据位置；
- 清理命令与不可逆性；
- 支持的 DSH/OS 范围与已知限制。

### 6.7 DOD — 数据生命周期

- [ ] 三副本的位置、权威性、保留期写入文档，并由 T0 实测路径；
- [ ] 三副本不一致时失败关闭；有测试证明不会静默覆盖/重建；
- [ ] 配额在 Preview/Prepare/Continue 生效；超限不截断、不写半包；
- [ ] TTL 策略与执行方式明确；活动/未知事务永不过期；
- [ ] 三档 purge 均有 dry-run、清单、确认；第二档保留账本，第三档不影响无关数据；
- [ ] purge 中断后可恢复或幂等，不产生半删除状态；
- [ ] 卸载/重装后包、KV、checkpoint 哈希不变；有自动化测试；
- [ ] 导出/导入可验证哈希；恢复不自动采纳未知身份；
- [ ] 公共证据扫描通过，canary 零命中；公开证据有人类复核记录。

---

## 7. SLO 与资源上限

### 7.1 测量方法

SLO 是**本地产品目标**，不是托管服务 SLA。价值 dogfood 指标（`PM-*` / `AM-*` / `GR-*`）以 `PRODUCT_CONTRACT.md` §6 为准；本文不重新定义它们，只定义运行性能、可靠性与资源指标。测量必须可重复：

- 语料：`test/bench/corpus/` 合成会话，约 50k 事件、8 MiB 日志、200 条消息、20 个文件、3 个 goal、10 个 todo；不含真实数据。
- 环境：macOS 14/15 arm64（M1/8GB 级别）与 `ubuntu-24.04` 4 vCPU；Node 22.x；release 模式。
- 样本：Preview ≥ 100 次；Prepare/Continue 各 ≥ 30 次（本地开销用 mock 模型；端到端另测真实路由）。
- 输出：`ops-report.json` 绑定 commit/tag，记录 p50/p95/p99、n、失败数、内存、CPU、产物大小。
- 回归：相对上一个正式 tag，p95 恶化 > 20% 阻断发布，除非有豁免与补偿。

`ops-report.json` 最小 schema：

```json
{
  "commit": "...",
  "tag": "v0.1.0",
  "toolVersions": {},
  "bench": {
    "preview": { "n": 0, "p50": 0, "p95": 0, "p99": 0 },
    "prepareLocal": { "n": 0, "p50": 0, "p95": 0, "p99": 0 },
    "prepareE2E": { "n": 0, "p50": 0, "p95": 0, "p99": 0 },
    "continue": { "n": 0, "p50": 0, "p95": 0, "p99": 0 }
  },
  "sizes": {},
  "failures": {},
  "resources": {}
}
```

### 7.2 延迟目标

| 操作 | 适用里程碑 | p50 | p95 | p99 | 说明 |
|---|---|---:|---:|---:|---|
| Preview | DSH v0.2+ | ≤ 500 ms | ≤ 2 s | ≤ 4 s | 无 LLM；含投影/策略读取 |
| Prepare 本地开销 | DSH v0.2+ | ≤ 2 s | ≤ 10 s | ≤ 20 s | 不含模型生成 |
| Prepare 端到端 | DSH v0.2+ | — | ≤ 150 s | ≤ 180 s | 受 `summaryTimeoutMs: 180000` 约束；p99 等于超时上限，超时率 ≤ 0.5% |
| Continue 到 ready | Automated v1 | ≤ 2 s | ≤ 10 s | ≤ 20 s | mock 模型；不含模型首响应 |
| Portable author/validate | Portable v0.1 | ≤ 1 s | ≤ 3 s | ≤ 5 s | 8 MiB 输入 |
| 索引获取 | DSH 索引 | ≤ 100 ms | ≤ 300 ms | ≤ 1.5 s | 热缓存；冷启动可放宽到 p95 1.5 s |

> “ready”只代表检查点已提交、授权已持久化、预期 prompt 已受理；**不代表模型回答成功**。

### 7.3 大小上限

| 产物 | 上限 | 检查 |
|---|---:|---|
| 插件 tarball | ≤ 2 MiB | `stat` + CI |
| 插件解包 | ≤ 8 MiB | CI |
| Skill 安装树 | ≤ 2 MiB | 确定性 tar |
| 单包总大小 | ≤ 4 MiB | quota gate |
| `evidence.json` | ≤ 1 MiB | quota gate |
| `handoff.md` | ≤ 256 KiB | quota gate |
| SBOM | ≤ 1 MiB | CI |
| 协议 fixtures 归档 | ≤ 512 KiB | CI |
| `index.json` | ≤ 256 KiB | 索引 CI |

### 7.4 失败率与错误预算

失败率统计从 **v0.2 起的真实使用**开始，建议样本 ≥100 次显式操作/版本；首个 Portable v0.1 不因样本不足被阻塞：

| 指标 | 目标 |
|---|---:|
| 显式操作失败率（Preview/Prepare/Continue） | ≤ 0.5%（样本 <100 仅观察，不宣称达标） |
| `RECOVERY_REQUIRED` 比例 | ≤ 0.2%（同上） |
| 重复子会话 / 重复 prompt / 重复 checkpoint | **0**（每次运行均阻断） |
| 包哈希不匹配 | **0** |
| secret canary 进入任何产物 | **0** |
| 配额静默截断 | **0** |
| 发布读回不一致 | **0** |

- 硬零指标不依赖样本量，任何一次失败都阻断；0.5%/0.2% 在 <100 次时只记录观察值。
- 该失败率是运行可靠性指标，不是 `PRODUCT_CONTRACT.md` §6.3 的 n=5 价值 dogfood；n=5 只报告计数、方向、逐例与中位数。
- 公开文档涉及真实交接时必须逐字包含：“五次真实交接属于冒烟验收（n=5），不是统计可靠性”（PRODUCT_CONTRACT §6.3 / DESIGN §10.2）。
- 样本不足 100 次时标记 `insufficient-evidence`，不得宣称“达标”。
- 任意硬零指标失败 → 立即停止发布/功能冻结，修复并回归。
- 失败率超预算 → 下一个版本只做可靠性修复，不夹带功能。

### 7.5 资源上限

| 指标 | 上限 |
|---|---:|
| Preview RSS 增量 | ≤ 128 MiB |
| Prepare RSS 增量 | ≤ 512 MiB |
| Continue RSS 增量 | ≤ 256 MiB |
| 本地 CPU 开销（不含模型） | ≤ 10 s |
| 单次事务磁盘写入 | ≤ 8 MiB |
| 事件循环阻塞 | ≤ 100 ms |
| 文件描述符 / 监听器泄漏 | 0（重复 100 次后稳定） |
| 无界队列 / 缓存 | 禁止 |

- 以 `--max-old-space-size=512` 运行 Prepare 压力测试；超限失败。
- 所有循环、重试、缓存必须有界；超限返回稳定错误，不崩溃、不写半包。

### 7.6 观测与告警

- 本地只记录结构化指标（阶段耗时、token 估算、脱敏计数、错误码），不含原始 prompt/堆栈。
- 无遥测；用户可显式导出脱敏诊断包。
- v1：每次发布生成 `ops-report.json`；索引每日探针；SLO 回归阻断发布。
- 后续：持续监控、趋势告警、状态页；在实现前不得宣称“99.9% SLA”。

### 7.7 DOD — SLO

- [ ] `pnpm bench:ops` 在 macOS 与 Linux 各跑一次，`ops-report.json` 绑定 commit；
- [ ] Preview/Prepare/Continue 的 p50/p95/p99 达到上表，或有不超 90 天的豁免；
- [ ] 包/证据/SBOM/tarball 大小全部在上限内；
- [ ] 硬零指标全部为 0（无样本门槛）；
- [ ] 0.5%/0.2% 失败率：样本 ≥100 时按目标判定，<100 时只记录观察值并标 `insufficient-evidence`；
- [ ] 资源上限在压力测试中通过，无泄漏、无无界增长；
- [ ] SLO 相对上一 tag 无 >20% 的 p95 回归；
- [ ] 索引探针最近 7 天通过；失败有 issue 跟踪。

---

## 8. 安全披露、支持窗口与维护

### 8.1 SECURITY.md

必须包含：

- 私有报告渠道：GitHub Security Advisory 为首选；备用邮箱在 G3 前配置并测试可收信；不得使用个人邮箱作为唯一渠道；
- 范围：`handoff-core`、DSH 插件、Skill、索引、CI/发布流程；
- 安全港声明；
- 支持版本表；
- 披露政策与致谢方式；
- PGP 公钥（可选，但若公布必须可验证）。

**禁止**要求用户通过公开 issue 报告漏洞。

### 8.2 披露 SLA

| 阶段 | 目标 |
|---|---|
| 确认收到 | ≤ 2 个工作日 |
| 初始分级与影响评估 | ≤ 3 个工作日 |
| Critical 修复 | ≤ 7 天 |
| High 修复 | ≤ 30 天 |
| Medium 修复 | ≤ 90 天 |
| Low 修复 | 下一个 minor |
| 协调披露 | 默认 90 天，或修复发布后立即 |
| High/Critical 状态更新 | 每 7 天 |

- 依赖漏洞沿用同一 SLA（critical 7 / high 30 / medium 90）。
- 无法及时修复时，必须提供缓解措施与时间表，不能静默拖延。
- 安全发布可以加急，但**不得**跳过 CI、provenance、双 pack、readback。

### 8.3 支持版本窗口

| 产品线 | v1 支持策略 |
|---|---|
| Portable v0.1（`0.1.x`） | 仅最新 patch；下一个 minor 发布后 90 天 EOL |
| DSH Prepare v0.2（`0.2.x`） | 仅最新 minor；安全修复只回填最新 minor |
| Automated v1（`1.x`） | 最新 minor + 上一个 minor，安全修复覆盖最新 minor；上一个 minor 支持 6 个月 |
| DSH 运行时 | 仅声明测试矩阵中的版本；新 DSH minor 发布后 30 天内评估；未知 major 失败关闭 |
| OS | 仅声明经测试的 macOS 版本；Windows/Linux 未验证前不声明 |

- `docs/compatibility.md` 维护“产品版本 × DSH 版本 × OS”矩阵和 EOL 日期。
- 不在矩阵中的组合只能称“未测试”，不能称“支持”。

### 8.4 弃用与 EOL

- **Minor 弃用**：至少提前 90 天公告；**Major 弃用**：至少提前 180 天。
- 公告渠道：GitHub Release、README、CHANGELOG、npm `deprecate`、索引 `deprecated: true`。
- 弃用不等于删除：包版本保留，数据可导出，旧包仍可读。
- 协议 `formatVersion` 未知 major 必须失败关闭；不得猜测兼容。
- EOL 后至少保留 12 个月的安全公告渠道与导出说明；不得让用户数据变成不可读孤岛。

### 8.5 issue triage

标签：

```text
type:bug / type:security / type:docs / type:enhancement / type:question
severity:P0 / P1 / P2 / P3
status:needs-repro / status:blocked / status:ready / status:stale
```

支持指标（与 `PRODUCT_CONTRACT.md` §10.1 对齐；冲突时以产品契约为准）：

| ID | 指标 | 目标 |
|---|---|---|
| SP-1 | 首次有意义回复中位时长 | ≤ 72h |
| SP-2 | 未解决 S0/S1 issue 数 | **0** |
| SP-3 | 恢复/状态不明类 issue 占比 | ≤ 30%；超过触发 SC-6 评审（PRODUCT_CONTRACT §9） |
| SP-4 | 同一问题被 ≥2 次独立提问 | 立即补文档 + 加诊断提示 |
| SP-5 | 每版本重跑测试矩阵的 AI 小时 | 记录趋势，不得持续上升 |
| SP-6 | 过期 waiver 数 | **0** |

目标：

- 每周至少一次 triage；首次有意义回复中位 ≤72h（SP-1）；
- P0（安全/数据丢失/发布阻断）24 小时内响应；P1 7 天；P2 30 天；P3 进入 backlog；
- 安全 issue 立即转为私有 advisory，不在公开 issue 讨论利用细节；
- 60 天无响应的 `status:needs-repro` 可关闭，但必须给出模板与重开方式；
- 关闭不等于修复：`wontfix` 必须说明理由与替代方案。

### 8.6 维护与 bus factor

角色（可兼任，但必须命名）：

- Release manager：执行 G5、发布、回读、回滚；
- Security contact：advisory、SLA、披露；
- Backup maintainer：至少具备只读访问 + 紧急发布授权路径；
- Infrastructure owner：域名、Pages、npm/GitHub 组织。

**V1 必须：**

- `ops/access-inventory.md` 列出所有关键访问（GitHub org owner、npm owner、域名/Pages、CI、恢复码位置），不含 secret 本身；
- 离线恢复包（加密）包含：npm/GitHub 恢复码、硬件密钥备份、组织 owner 备份、域名/DNS 恢复流程；
- 至少一名 backup 能读取仓库与发布证据，并在 30 天内完成一次恢复演练；
- 单人维护时，G5 必须记录“单人例外”及补偿控制（硬件密钥、2FA、break-glass、季度导出）；
- 季度访问复核；离职/失联 7 天内移除权限。

**后续（v1.0 前目标）：**

- bus factor ≥ 2：至少 2 名发布者、2 名 org owner、2 名能处理安全披露的人；
- 敏感路径 2 人审批；
- 外部安全审计或漏洞赏金。

### 8.7 维护节奏

- 每周：CI/依赖/secret 告警巡检；
- 每月：依赖更新、SLO 趋势、索引探针、open high issue；
- 每季度：访问复核、waiver 复核、支持矩阵、恢复演练；
- 每 90 天至少一次发布（功能、修复或维护版）；超过 90 天无发布必须发布状态说明；
- 进入维护模式必须：README 横幅、只修安全、给出 EOL 日期与导出方式。

### 8.8 放弃维护（abandonment）

若决定停止维护：

1. 提前 90 天公告；
2. 归档仓库（只读），保留 Release 与包；
3. 索引标记 `deprecated` + EOL；
4. 提供数据导出与 fork 指引；
5. 保留安全联系渠道至少 12 个月；
6. 不删除 npm 版本、不删除文档、不静默消失。

### 8.9 DOD — 安全与维护

- [ ] `SECURITY.md` 含私有渠道、范围、SLA、支持版本、安全港；渠道已测试；
- [ ] 安全披露 SLA 写入文档，最近一次安全 issue 有计时记录；
- [ ] 支持矩阵与 EOL 日期已发布；未测试组合未标“支持”；
- [ ] 弃用公告 ≥90/180 天，渠道齐全，旧版本未删除；
- [ ] issue 标签与 triage 目标存在；SP-1 首次有意义回复中位 ≤72h；SP-2 未解决 S0/S1 = 0；SP-6 过期 waiver = 0；
- [ ] 访问清单完整；恢复包离线可用；备份维护者可读取；
- [ ] 季度访问复核与恢复演练有记录；
- [ ] 维护节奏与 abandonment 预案已文档化。

---

## 9. CI 最小权限、发布流水线与回滚

### 9.1 workflow 拓扑

| Workflow | 触发 | 职责 | 权限 |
|---|---|---|---|
| `ci.yml` | PR / push main | lint、type、test 22/24、quality、package、SBOM、license、gitleaks、actions-pins、workflow-permissions | `contents: read` |
| `release.yml` | tag `v*` / 手动 | 双 pack、证据、发布、readback、attestation、Release assets | 分 job 最小化；publish 仅 `id-token: write`，attest 另加 `attestations: write` |
| `pages.yml` | main `market/**` | 部署索引 | `pages: write` + `id-token: write` |
| `security.yml` | schedule weekly | 全历史 gitleaks、audit、Dependabot alerts | `contents: read` |
| `probe-index.yml` | schedule daily | 索引可用性/JSON/哈希/图标探针 | `contents: read` |

禁止在 PR 中执行 publish/deploy；禁止用 `workflow_run` 把 fork PR 的产物带入发布。

### 9.2 权限矩阵

```yaml
# 顶层默认
permissions:
  contents: read
```

- 构建/测试/打包 job：不增加任何写权限。
- 发布 npm job：`contents: read` + `id-token: write`；不授予 `contents: write`。
- attestation job：`contents: read` + `id-token: write` + `attestations: write`；独立于 publish。
- Release asset job：独立 job，`contents: write`，不得访问 OIDC。
- Pages deploy：独立 job，`pages: write` + `id-token: write`，environment `github-pages`。
- 禁止 `permissions: write-all`；禁止 `actions: write` 除非确有清理需求并评审。
- `actions/checkout` 设置 `persist-credentials: false`。
- 发布只在 GitHub-hosted runner；自托管 runner 不得执行 publish。

### 9.3 分支 / PR / merge queue

- 发布只能从 `main` 上的 `v*` tag 触发；禁止从 feature 分支发布。
- 所有变更经 PR；required checks 与 `main` 一致。
- merge queue 为后续能力，触发条件与配置见 §3.5；启用后不得降低 required checks。
- 紧急修复同样走 PR；不允许直接 push main，除非 break-glass 且有审计。

### 9.4 发布门禁

| Gate | 内容 | 通过条件 | 证据 |
|---|---|---|---|
| 0 | 冻结 RC | G5 批准；commit/tag 确定；工作区干净 | 审批记录、`git status` |
| 1 | 全量 CI | 所有 required checks 绿 | run URL |
| 2 | 双容器 pack | 两次 SHA-256 相同 | `dual-pack.SHA256SUMS` |
| 3 | SBOM/license/audit | 校验通过；high/critical = 0 | `sbom.cdx.json`、`licenses.json` |
| 4 | 质量/SLO | `quality-report.json`、`ops-report.json` 达标 | 两份报告 |
| 5 | environment 审批 | 指定 reviewer 批准 | environment run |
| 6 | npm 发布 | OIDC + provenance 成功 | npm run log |
| 7 | readback/attest | `gitHead`/integrity/SHA 匹配；attestation 可验 | `registry.json` |
| 8 | 索引部署 | 探针 200、schema、sequence 正确 | 探针日志 |
| 9 | 干净安装 | 空 profile/临时目录安装并通过 smoke | `install.log` |
| 10 | 证据归档 | `SHA256SUMS` + Release 附件 + 公告 | Release URL |

任一 Gate 失败 → 停止；不得“先发布后补证据”。

### 9.5 证据与 commit 绑定

`$EVID/manifest.json` 必须包含：

```json
{
  "version": "0.1.0",
  "commit": "<sha>",
  "tag": "v0.1.0",
  "tagObject": "<sha>",
  "runId": "<github-run-id>",
  "workflowRef": "<repo>/.github/workflows/release.yml@refs/tags/v0.1.0",
  "toolVersions": { "node": "...", "pnpm": "...", "npm": "..." },
  "tarball": { "name": "...", "sha256": "...", "size": 0 },
  "skillTreeSha256": "...",
  "sbomSha256": "...",
  "qualityReportSha256": "...",
  "opsReportSha256": "...",
  "indexSha256": "...",
  "publishedAt": "<RFC3339>"
}
```

校验：

```bash
jq -e --arg c "$TAG_COMMIT" '.commit == $c and .tag == env.TAG' "$EVID/manifest.json"
jq -e --arg c "$TAG_COMMIT" '.commit == $c' "$EVID/quality-report.json"
jq -e --arg c "$TAG_COMMIT" '.commit == $c' "$EVID/ops-report.json"
```

- 任何 commit 变化 → 所有受影响证据失效 → 新 RC。
- 不允许“代码没变”口头声明替代哈希。
- Release 正文链接 `manifest.json` 与 `SHA256SUMS`。

### 9.6 回滚与弃用

**npm 包：**

- 坏版本：`npm deprecate "$PKG@$VERSION" "原因；请升级到 $NEXT"`；
- 发布修复 patch；**禁止 unpublish**（malware/法律要求除外，且需 G5 + 安全负责人批准）；
- 若必须紧急阻止安装，使用 deprecate + 索引移除默认指针 + 公告。

**索引：**

- 回退 Pages 到上一个已验证 commit；清理 CDN 缓存；
- 若默认版本回退，必须记录 incident，并允许 `releaseSequence` 例外；
- 回退后运行探针与干净安装。

**运行时/数据：**

- 优先向前修复；数据迁移必须可备份、可导出；
- 降级仅在 schema 兼容时允许；不兼容时阻断并提示导出；
- 不得为了回滚删除包/checkpoint。

**事件沟通：**

- 受影响版本、影响、缓解、修复版本、时间线；
- 安全事件走私有 advisory，修复后公开；
- 7 天内完成无责复盘，行动项有 owner/到期日。

### 9.7 紧急发布

- 仍走 G5 + environment 审批，可缩短评审窗口但不跳过；
- 仍执行双 pack、SBOM、audit、readback、attestation；
- 可跳过非关键 dogfood，但必须说明理由并由 release manager + security contact 双签；
- break-glass 仅限 §1.6 条件；不得把“紧急”当作跳过证据的通用理由。

### 9.8 DOD — CI、发布与回滚

- [ ] 所有 workflow 顶层 `permissions` 最小化；publish job 仅 `id-token: write`；
- [ ] 无 `pull_request_target`、无 fork PR secret、无 `write-all`；
- [ ] 发布仅由 `v*` tag 触发；feature 分支不能发布；
- [ ] Gate 0–10 全部有记录，任一失败即阻断；
- [ ] `manifest.json`、quality/ops 报告的 commit 与 tag commit 一致；
- [ ] registry readback + attestation 可独立复验；
- [ ] 回滚/弃用演练完成：deprecate、索引回退、干净安装验证；
- [ ] 紧急发布预案存在，且最近 12 个月未滥用。

---

## 10. 发布 Runbook（可复制）

> 以下命令假设 §0.6 的环境变量已设置。所有步骤在 `main` 的干净 checkout 上执行；任何失败都停止，不带病发布。

### 10.1 冻结与预检

```bash
git fetch --tags --prune
test -z "$(git status --porcelain)"
mkdir -p "$EVID"
git merge-base --is-ancestor "$TAG_COMMIT" origin/main
test "$(git cat-file -t "$TAG")" = "tag"
test "$(git rev-parse "$TAG^{commit}")" = "$TAG_COMMIT"
```

### 10.2 全量门禁

```bash
pnpm install --frozen-lockfile
pnpm quality
pnpm test
pnpm audit --audit-level=high
pnpm license:gate
gitleaks detect --source . --redact --exit-code 1 --config .gitleaks.toml
node scripts/check-actions-pins.mjs --workflows .github/workflows --allowlist ops/allowed-actions.txt
actionlint
pnpm bench:ops --out "$EVID/ops-report.json"
```

### 10.3 双容器打包

```bash
ops/scripts/pack-repro.sh "$TAG_COMMIT" "$EVID/dual-pack"
( cd "$EVID/dual-pack" && shasum -a 256 -c dual-pack.SHA256SUMS )
```

### 10.4 SBOM、许可证、文件白名单

```bash
pnpm sbom:source --out "$EVID/sbom-source.cdx.json"
pnpm sbom:release --tarball "$EVID/dual-pack/run-a.tgz" --out "$EVID/sbom.cdx.json"
pnpm license:gate --release "$EVID/dual-pack/run-a.tgz"
node scripts/verify-pack.mjs --tarball "$EVID/dual-pack/run-a.tgz" --manifest package.json
```

### 10.5 质量与证据

```bash
pnpm quality:report --out "$EVID/quality-report.json"
pnpm evidence:build --version "$TAG" --out "$EVID"
```

### 10.6 生成 `SHA256SUMS`

```bash
cd "$EVID"
find . -maxdepth 1 -type f ! -name SHA256SUMS -print0 \
  | LC_ALL=C sort -z \
  | xargs -0 shasum -a 256 > SHA256SUMS
shasum -a 256 -c SHA256SUMS
cd -
```

### 10.7 G5 审批与打 tag

```bash
# 仅在 G5 批准后执行
git tag -s "$TAG" -m "Release $VERSION" "$TAG_COMMIT"
git push origin "$TAG"
```

### 10.8 发布（GitHub Actions）

1. `release.yml` 由 tag 触发；
2. 在 GitHub UI 批准 `npm-release` environment；
3. 确认 publish job 使用 OIDC、`--provenance`、精确 `$VERSION`；
4. 等待 readback 与 attestation job 通过。

### 10.9 registry readback

```bash
npm view "$PKG@$VERSION" --json > "$EVID/registry.json"
jq -e --arg v "$VERSION" --arg c "$TAG_COMMIT" \
  '.version == $v and .gitHead == $c' "$EVID/registry.json"

mkdir -p "$EVID/readback"
npm pack "$PKG@$VERSION" --ignore-scripts --pack-destination "$EVID/readback"
shasum -a 256 "$EVID/readback"/*.tgz
( cd "$EVID" && shasum -a 256 -c SHA256SUMS )

gh attestation verify "$EVID"/*.tgz --repo "$REPO"
```

### 10.10 索引与干净安装

```bash
# 部署 market/index.json 后
curl -fsS "https://<index-host>/index.json" -o /tmp/index.json
jq -e '.formatVersion == 1 and (.plugins | length > 0)' /tmp/index.json
node scripts/check-index-sequence.mjs --live "https://<index-host>/index.json" \
  --next market/index.json

# 干净 profile / 临时目录安装
TMP="$(mktemp -d)"
(cd "$TMP" && npm init -y >/dev/null && npm install "$PKG@$VERSION" --ignore-scripts)
(cd "$TMP" && npm audit signatures)
```

### 10.11 公告与归档

- GitHub Release 附件：tarball、Skill 归档、SBOM、quality/ops 报告、`SHA256SUMS`、`manifest.json`；
- Release 正文：验证命令、支持范围、已知限制、隐私/成本说明；
- 更新 `docs/compatibility.md`（如版本/DSH 支持变化）；
- 归档 `$EVID` 到只读存储；
- 若失败：执行 §9.6，不发“成功”公告。

---

## 11. 审计节奏与访问复核

### 11.1 每周

- Dependabot alerts、`pnpm audit`、secret scanning 告警；
- CI 失败/flaky 趋势；
- 索引探针失败；
- 新 issue triage。

### 11.2 每月

- 依赖更新与 license/SBOM 复核；
- SLO 趋势与错误预算；
- 发布证据完整性抽查（随机一个旧 release 重跑 readback）；
- open high/critical issue 与 waiver。

### 11.3 每季度

- 访问复核：GitHub org owners、npm owners、environment reviewers、Pages/域名、CI secrets；
- waiver 到期复核；
- 支持矩阵与 EOL 更新；
- 恢复演练：用离线恢复包在隔离环境恢复发布能力；
- 备份维护者演练一次只读审计。

### 11.4 每年

- 全链路桌面演练（账号丢失、registry 被投毒、索引被篡改、数据误删）；
- 安全披露流程复盘；
- 供应链工具与版本升级评估。

### 11.5 访问复核命令

```bash
gh api "orgs/chatobuild/members?role=admin" | jq -r '.[].login'
gh api "repos/$REPO/collaborators?affiliation=direct" | jq -r '.[].login'
gh api "repos/$REPO/environments/npm-release" | jq '.protection_rules'
gh api "repos/$REPO/actions/secrets" | jq '.secrets[].name'
gh api "repos/$REPO/keys" | jq 'length'          # deploy keys 应为 0
npm org ls chatobuild --json | jq -r 'to_entries[] | select(.value=="owner") | .key'
npm token list
```

发现未知访问 → 立即移除 → 事件记录 → 复盘。

---

## 12. 例外、豁免与违规处理

### 12.1 豁免文件

`ops/waivers.yaml`：

```yaml
- id: OPS-001
  control: HND-OPS-060
  reason: 说明为什么暂时无法满足
  owner: <name>
  issue: <url>
  createdAt: 2026-12-08
  expiresAt: 2027-03-08
  compensating: 说明补偿控制
  approvedBy: <name>
```

规则：

- 有效期 ≤ 90 天；到期 CI 失败；
- 必须有 owner、issue、补偿控制、批准人；
- 发布 DOD 列出所有生效豁免；有未解决安全豁免不得发布；
- 豁免不得写在源码注释或 workflow 注释里“永久生效”。
- 代码质量豁免仍由 `CODE_QUALITY.md` 的 `quality-waivers.yaml` 管理；`ops/waivers.yaml` 只覆盖本文的运维/供应链控制，不得用来绕过代码质量门禁。

### 12.2 不可豁免项

以下控制**不得通过 waiver 豁免**；其中只有 `--provenance` / attestation 可在 §1.6 break-glass 下例外（限时、公开披露、事后复盘），其余无例外：

- npm 2FA / OIDC / 禁止长期 token；
- `--provenance` 与 attestation；
- 双容器同 SHA / `SHA256SUMS` / registry readback；
- secret scanning + push protection；
- 不可变 `v*` tag；
- 公共证据 canary 零命中；
- 未授权权限扩大 / 父会话语义变更；
- 数据三副本的权威性规则。

### 12.3 违规处理

- 发现违反本文的控制：立即停止发布/合并；
- 涉及 secret/权限：1 小时内吊销，24 小时内事件记录；
- 7 天内完成复盘与行动项；
- 重复违规或故意绕过：撤销发布权限，重新走 G5 授权。

---

## 13. 全局发布 DOD（勾选表）

> 只有全部勾选并有证据，才可创建最终 tag / 发布 npm / 更新索引。标“后续”的项不阻塞 v1，但不得写成已具备。
>
> **范围限定**：§13 与 §9.4 的全部 npm/双构建/SBOM/索引门禁只适用于 Automated v1。Portable v0.1 只执行 §3、§4.3、§4.4-A、§6.5、§8.1–8.4 及 Gate 0/1/4/9/10 的等价项，不以未发生的 npm 发布阻塞 Portable tag。

### 13.1 身份与发布

- [ ] npm/GitHub 2FA 开启，owner 列表归档；
- [ ] Trusted Publisher 配置精确匹配 repo/workflow/environment；
- [ ] `npm-release` environment 有 reviewer、tag 限制、无 secrets；
- [ ] publish job 仅 `id-token: write`；其他 job 无 OIDC；
- [ ] 无长期 npm token / PAT；
- [ ] 发布有 provenance + GitHub attestation；
- [ ] break-glass 文档与审批链存在。

### 13.2 供应链

- [ ] pnpm/Node/npm 版本固定并记录；
- [ ] lockfile 提交、frozen、integrity 完整；
- [ ] 依赖精确版本、无浮动范围；
- [ ] `ignore-scripts` + 构建脚本白名单；
- [ ] Dependabot + audit 通过，high/critical 为 0；
- [ ] SBOM（source + release）通过 CycloneDX 校验；
- [ ] license allowlist 通过，LICENSE/NOTICE 在包内；
- [ ] Actions 全 SHA、allowlist、actionlint 通过；
- [ ] vendored 代码（如有）有许可证/哈希/SBOM。

### 13.3 仓库

- [ ] `main` 受保护、线性历史、required checks、禁 force-push/删除；
- [ ] `v*` tag 不可变、annotated/签名、指向 `main`；
- [ ] CODEOWNERS 覆盖敏感路径，无错误；
- [ ] secret scanning + push protection 开启，开放告警 0；
- [ ] gitleaks 通过，allowlist 无过期；
- [ ] PR 模板/风险分级/需求 ID 齐全；
- [ ] merge queue 未启用时记录触发条件（后续）。

### 13.4 产物

- [ ] `files` 白名单通过，无禁止路径；
- [ ] 双容器 tarball SHA 一致；
- [ ] `SOURCE_DATE_EPOCH` 固定，生成物确定性；
- [ ] `SHA256SUMS` 覆盖全部附件并通过；
- [ ] registry readback 的 version/gitHead/integrity/SHA 匹配；
- [ ] `npm audit signatures` 与 `gh attestation verify` 通过；
- [ ] 实际 tarball 在空临时目录安装并 smoke 通过；
- [ ] 跨产物身份矩阵无缺口。

### 13.5 索引

- [ ] T0 探针记录 integrity/签名/本地 tarball/卸载行为；
- [ ] 索引 HTTPS、无重定向、JSON 可解析、图标可用；
- [ ] install spec 精确版本，integrity/tarballSha256 匹配；
- [ ] `releaseSequence` 单调；回退有 incident；
- [ ] 外部安装前校验脚本通过；
- [ ] 索引签名未虚假宣称（后续）。

### 13.6 数据

- [ ] 三副本位置/权威性/保留写入文档并实测；
- [ ] 不一致失败关闭，有测试；
- [ ] 配额生效，不截断/不写半包；
- [ ] TTL 策略明确，活动事务不过期；
- [ ] 三档 purge 有 dry-run/确认/审计；
- [ ] 卸载/重装不丢数据，有测试；
- [ ] 导出/导入可验证；
- [ ] 公共证据脱敏 + canary 零命中 + 人类复核。

### 13.7 SLO 与资源

- [ ] Preview/Prepare/Continue 延迟达标；
- [ ] 包/证据/SBOM/tarball 大小达标；
- [ ] 硬零指标为 0；失败率从 v0.2 起统计，样本 <100 只标记 `insufficient-evidence`，不是 Portable v0.1 门禁；
- [ ] 资源上限压力测试通过；
- [ ] 无 >20% p95 回归；
- [ ] 索引探针通过。

### 13.8 安全与维护

- [ ] SECURITY.md + SLA + 支持矩阵 + EOL 发布；
- [ ] 最近安全 issue 有 SLA 记录；
- [ ] SP-2 未解决 S0/S1 = 0；SP-1/SP-3 在首个 release 后 90 天内首次达标，首个 release 前只要求 triage 流程与联络方式就绪；
- [ ] 访问清单/恢复包/备份维护者就绪；
- [ ] 季度复核与恢复演练在首个 release 后 90 天内建立记录；发布前只需指定负责人和计划；
- [ ] 维护节奏与 abandonment 预案文档化；
- [ ] `ops/waivers.yaml` 无过期项，且未用于绕过代码质量门禁；
- [ ] bus factor 2 为后续目标，未达成不虚假宣称。

### 13.9 CI 与回滚

- [ ] workflow 最小权限，无 `write-all`/`pull_request_target`；
- [ ] 发布仅由 tag 触发，Gate 0–10 有记录；
- [ ] 证据与 commit 绑定；
- [ ] 回滚/弃用演练完成；
- [ ] 紧急发布预案存在且未滥用。

### 13.10 发布签字

| 角色 | 姓名 | 日期 | 证据 |
|---|---|---|---|
| Release manager | | | `manifest.json` |
| Security contact | | | advisory / SLA 记录 |
| Product owner | | | G5 审批 |
| Backup reviewer | | | 公共证据复核 |

---

## 14. 需求 ID 追溯（建议）

发布证据应引用稳定 ID，便于与 DESIGN/EXECUTION_PLAN 对齐：

```text
HND-OPS-001  2FA / 账号安全
HND-OPS-002  Trusted Publishing / OIDC
HND-OPS-003  environment approval
HND-OPS-004  provenance / attestation
HND-OPS-005  禁止长期 token
HND-OPS-006  break-glass
HND-OPS-010  包管理器 / lockfile
HND-OPS-011  依赖精确版本 / install scripts
HND-OPS-012  Dependabot
HND-OPS-013  漏洞审计
HND-OPS-014  SBOM
HND-OPS-015  license allowlist
HND-OPS-016  Actions SHA
HND-OPS-017  vendored 代码
HND-OPS-020  branch protection / linear history
HND-OPS-021  不可变 tag
HND-OPS-022  CODEOWNERS
HND-OPS-023  secret scanning / push protection
HND-OPS-024  gitleaks
HND-OPS-025  PR / merge queue
HND-OPS-030  files 白名单
HND-OPS-031  双容器同 SHA
HND-OPS-032  SOURCE_DATE_EPOCH
HND-OPS-033  SHA256SUMS
HND-OPS-034  registry readback
HND-OPS-035  跨产物身份矩阵
HND-OPS-040  索引信任边界
HND-OPS-041  anti-downgrade
HND-OPS-042  索引签名（后续）
HND-OPS-043  安装前 hash 校验
HND-OPS-050  三副本
HND-OPS-051  配额
HND-OPS-052  TTL
HND-OPS-053  purge 三档
HND-OPS-054  卸载保留
HND-OPS-055  导出/恢复
HND-OPS-056  公共证据脱敏
HND-OPS-060  SLO
HND-OPS-061  大小上限
HND-OPS-062  失败率 / 错误预算
HND-OPS-063  资源上限
HND-OPS-070  安全披露 SLA
HND-OPS-071  支持窗口
HND-OPS-072  弃用 / EOL
HND-OPS-073  issue triage
HND-OPS-074  bus factor
HND-OPS-075  维护节奏
HND-OPS-080  CI 最小权限
HND-OPS-081  发布门禁
HND-OPS-082  证据-commit 绑定
HND-OPS-083  回滚 / 弃用
HND-OPS-084  紧急发布
HND-OPS-085  merge queue（后续）
```

这些 ID 只用于追溯，不替代具体测试和证据。

---

## 15. 变更记录

变更规则：

- 任何控制、阈值、SLO、保留期或 DOD 的变更，必须走 PR、版本号递增，并与 DESIGN / PRODUCT_CONTRACT / UX_SPEC / CODE_QUALITY 做交叉一致性审查；
- 与产品契约的支持指标冲突时，以 `PRODUCT_CONTRACT.md` §10 为准，并回写本文；
- 安全关键控制（2FA/OIDC/provenance/secret scanning/不可变 tag/canary）不得通过本文变更放宽，除非有 G5 记录与公开说明。

| 版本 | 日期 | 变更 |
|---|---|---|
| v1 | 2026-12-08 | 首版：发布身份、供应链、仓库治理、可复现产物、索引信任边界、数据生命周期、SLO、安全披露、CI 与回滚 |
