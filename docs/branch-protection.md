# 分支保护状态

## 目标

- 必需检查：`quality (22)`、`quality (24)`
- 线性历史
- 禁止 force-push / 删除 `main`
- 敏感路径 CODEOWNERS 复核

## 当前状态

- [`.github/CODEOWNERS`](../.github/CODEOWNERS) 已提交。
- 本地 [`.githooks/pre-push`](../.githooks/pre-push) 已安装：阻止直接推送 `main`，除非显式设置 `ALLOW_MAIN_PUSH=1`。
- GitHub 对私有免费仓库的分支保护/ruleset 返回 HTTP 403：
  `Upgrade to GitHub Pro or make this repository public to enable this feature.`
- 远端强制保护尚未生效；本地 hook 可被绕过，不能替代服务端保护。

## 关闭方式（需要仓库所有者决定）

1. 升级 GitHub Pro，然后重新应用 branch protection/ruleset。
2. 明确授权把仓库改为 public，再启用保护。
3. 明确接受“仅本地 pre-push + CODEOWNERS”的临时治理，直到升级或公开。

在作出选择前，`workflow.yaml` 保留 `REPO-branch-protection` 开放项。
