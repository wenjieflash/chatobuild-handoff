# 分支保护状态

## 结论

**远端 main 保护已启用。**

- 决策人：wenjieflash
- 启用时间：2026-12-09（G3P 公开 RC 时）
- 仓库：`wenjieflash/chatobuild-handoff`，public

## 已生效

- GitHub branch protection on `main`：
  - 强制 PR；
  - 必需检查：`quality (22)`、`quality (24)`；
  - 禁止 force-push；
  - 禁止删除分支；
  - `enforce_admins: true`；
  - 要求对话解决；
  - 0 个强制 approve（单人阶段可自行合并 PR）。
- [`.github/CODEOWNERS`](../.github/CODEOWNERS) 已提交。
- [`.githooks/pre-push`](../.githooks/pre-push) 仍保留，作为本地纵深防护。

## 备注

- 公开 RC 前私有免费仓库无法启用服务端保护，该限制已通过 G3P 转 public 解除。
- 分支保护不替代 review；单人阶段的 0 approve 是明确接受的风险。
