# 脱敏策略 v1（redaction-v1）

> **状态**：S0 规范性协议；`redactionPolicyVersion: 1`、`scannerVersion: "chatobuild.redact/1"`
> **适用**：Prepare 摘要出站前、证据/路径/元数据、模型输出、最终产物、检查点、错误与公开 fixtures
> **原则**：失败关闭；检测宁可误报，不得静默放行；版本变化必须改变 packageHash 输入。

## 1. 强制执行顺序

1. 选定来源消息/证据后，**在调用摘要模型之前**执行输入脱敏；
2. 模型输出先做安全 schema 解析，再执行输出脱敏；
3. 生成 content/evidence/handoff/checkpoint 后，逐产物再扫描一次；
4. 任何一次扫描失败（超时、异常、版本不支持）→ `REDACTION_FAILED`，禁止分发模型或写包；
5. 不存在 `redaction:false` 配置；CLI 也不得提供关闭开关。

## 2. 检测类别（全部必需）

| class            | 检测对象                                                                 | 处理                                               |
| ---------------- | ------------------------------------------------------------------------ | -------------------------------------------------- |
| `credential`     | API key、access token、bearer token、OAuth refresh token、云厂商密钥模式 | 删除并替换                                         |
| `cookie-auth`    | `Cookie`、`Set-Cookie`、`Authorization`、`Proxy-Authorization` 值        | 保留头名，值替换                                   |
| `private-key`    | PEM/OpenSSH/PGP 私钥块及其 base64 主体                                   | 整块替换                                           |
| `env-assignment` | `.env` 风格 `NAME=secret`，名称属于 credential 词表                      | 保留变量名，值替换                                 |
| `high-entropy`   | 长度 ≥24、字符集熵 ≥3.5 bits/char 的 token                               | 替换                                               |
| `private-marker` | 用户/项目配置的私有标记或 canary                                         | 替换                                               |
| `absolute-path`  | 用户主目录、profile、Host 内部绝对路径                                   | 路径归一化为 `<workspace>/...` 或 `<private-path>` |
| `session-id`     | DSH/子 Session 的本地原始 id（必要时）                                   | 用截断 SHA-256 引用替代                            |

`credential`/`cookie-auth`/`private-key` 命中是硬失败（不允许人工忽略）；其余类别可由策略增加，不能减少。

## 3. 替换格式

```text
[REDACTED:<class>]
```

- 同一 class 的重复命中不得写序号/长度/原文片段，避免侧信道。
- 不保留原值的首尾字符。
- 结构长度可保留在内部计数，不写入产物。
- `privacy.inputRedaction.findings` / `outputRedaction.findings` 只记录**命中次数**，按 class 汇总；不得记录原值。

## 4. findings 计数口径

`findings` 是一次产物生成中，所有扫描轮次命中的**非重叠区间总数**：

- 同一原值在输入和输出各命中一次，计 2；
- 同一行同时匹配 `credential` 与 `high-entropy`，只计更具体的 `credential` 一次；
- 路径归一化不计入 findings，单独记 `pathsNormalized`；
- 计数只用于诊断/质量指标，不参与语义判断。

## 5. Scanner 约束

- `scannerVersion` 必须是 `chatobuild.redact/1`；未知版本失败关闭。
- 每个扫描器必须有最大输入字节、最大单行长度、总超时（建议 250ms/10MB）；超时即 `REDACTION_FAILED`。
- 禁止灾难性回溯正则；必须用 `CODE_QUALITY.md` 的 fuzz/ReDoS 测试。
- 二进制/超大文件不得整体载入；超过 `maxArtifactBytes` 直接 `PACKAGE_TOO_LARGE`。
- 输出替换必须是确定性纯函数；同一输入跨进程/Node 版本产生相同字节。

## 6. 与包哈希/审核的关系

- 脱敏在包写入前完成；写入后的任何修改都会破坏 `packageHash`。
- `manifest.privacy` 只记录策略版本、scanner 版本和计数，不记录规则清单；规则版本变化时必须生成新包。
- 用户审核看到的是脱敏后的 content/evidence；`handoff.md` 不得包含原始未脱敏引文。
- 脱敏不能证明自然语言秘密已完全消除；公开文档必须声明这一限制。

## 7. 必需测试

- 输入 spy：摘要请求的完整序列化负载不含 canary；
- 输出 spy：模型输出、包、checkpoint、prompt、错误、日志均不含 canary；
- 私钥、cookie、Authorization、env assignment、高熵 token、私有路径、Session id 各至少一例；
- 误报样例：普通长英文、Git commit、UUID、公共 URL 不得被无差别清空（允许标记，但要有测试）；
- 幂等：`redact(redact(x)) == redact(x)`；
- 失败模式：未知 scannerVersion、超时、超大输入均阻断且返回 `REDACTION_FAILED` 或 `PACKAGE_TOO_LARGE`。

## 8. 与 DESIGN / EXECUTION_PLAN 的关系

本文件是 DESIGN §6.2 的唯一规则来源，也是 P1 输入/输出脱敏 DOD 的验收依据。实现只可增加更严格的类，不可减少类别或提供关闭开关。
