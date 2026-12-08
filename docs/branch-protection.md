# 分支保护状态

## 结论

**已接受本地防护，远端服务端保护暂缓。**

- 决策人：wenjieflash
- 决策日期：2026-12-09
- 原因：GitHub 私有免费仓库不支持 branch protection / ruleset（API 返回 403）
- 当前阶段：私有、单人开发

## 已生效

- [`.github/CODEOWNERS`](../.github/CODEOWNERS) 已提交。
- [`.githooks/pre-push`](../.githooks/pre-push) 已安装：
  - 默认阻止直接推送 `main`；
  - 仅 `ALLOW_MAIN_PUSH=1` 可显式例外；
  - 不替代 GitHub 服务端强制。
- CI 必需检查：`quality (22)`、`quality (24)`。

## 明确的风险

- 本地 hook 可被删除或绕过，不能约束其他 clone。
- 没有服务端 force-push / 分支删除保护。
- 单人阶段接受；多人协作或公开发布前必须升级为 GitHub Pro 或 public + branch protection。

## 未来关闭方式

1. 升级 GitHub Pro，然后应用 branch protection/ruleset。
2. 走 G3 公开审查后转 public，再启用保护。
