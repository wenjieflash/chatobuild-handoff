# G4P 人工审核卡（非技术版）

你不需要读代码。请确认这个 Skill 是否适合让外部用户安装。

## 它是什么

`handoff-package` 是一个离线 Skill：

- 写入不可变交接包；
- 校验交接包；
- 不需要 DSH；
- 不创建会话；
- 不访问网络；
- 不发布任何东西。

## 安装方式

```bash
npx skills add wenjieflash/chatobuild-handoff --skill handoff-package
```

## 已经验证

- Skill 目录现在是自包含的：`bin + lib + schema + vendor`；
- 离线 `author` 成功；
- 离线 `validate` 成功；
- 公开仓库可被 skills.sh 识别为 1 个 Skill；
- 独立安装到临时目录的测试尚未完成，因为网络克隆超时。

## 请确认

- [ ] 安装命令是否合理
- [ ] Skill 描述是否清楚
- [ ] 是否允许对外发布/收录
- [ ] 是否接受“不创建 DSH 会话”的范围

回复：

```text
G4P 通过
```

或指出需要修改的地方。这个确认不能由 AI 自签。

## 批准记录

- 决定：G4P 通过
- 范围：handoff-package Skill 安装/审核
- 批准人：project-owner
- 批准时间：2026-12-12T00:00:00+08:00
- 不包含：npm 发布、生产安装、Continue 授权

人工原话：

> G4P 通过
