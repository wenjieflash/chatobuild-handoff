# skills.sh 收录证据

Status: PASSED

## 机制

skills.sh 没有提交表单或 publish 命令。公开仓库中的 `SKILL.md` 由
`npx skills add` 发现，首次真实安装产生收录遥测。

## 已验证

安装命令：

```bash
npx skills add wenjieflash/chatobuild-handoff --skill handoff-package
```

真实安装成功：

```text
Installed 1 skill
handoff-package (copied)
→ ./.claude/skills/handoff-package
```

安装后离线验证：

```text
author: pass
packageHash: sha256:8eecf50be3cb9868cdd441973f4d25658e498005bd1aaacc82673195b8e44a4a
validate: pass
```

公开索引页面：

```text
https://www.skills.sh/wenjieflash/chatobuild-handoff
title: wenjieflash/chatobuild-handoff — Agent skills
handoff-package references: present
```

## 结论

`P2-SKILLS-SH` 通过：Skill 可真实安装，安装后可运行，且 skills.sh 页面已出现 `handoff-package`。
