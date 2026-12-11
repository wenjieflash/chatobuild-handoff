# skills.sh 收录证据

Status: blocked on install telemetry / network

## 机制

skills.sh 没有提交表单或 publish 命令。公开仓库中的 `SKILL.md` 被 `npx skills add` 发现，首次真实安装产生收录遥测。

## 已完成

- Skill 目录自包含：`bin + lib + schema + vendor`；
- 离线 author/validate 通过；
- `npx skills add wenjieflash/chatobuild-handoff --list` 能识别：

```text
Found 1 skill
handoff-package
```

## 未完成

- 真实安装验证遇到 GitHub clone 网络超时；
- 尚无收录页面或安装遥测证据。

因此 P2-SKILLS-SH 仍未完成，不能声称已收录。
