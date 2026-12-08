# 门禁清单

> 自动生成。人工门禁不能由 AI 自签。

| Gate | 内容 | 前置任务 | 状态 |
|---|---|---|---|
| G0 | 仓库、License、首发范围 | `P0-SIGNOFF` | 可申请 |
| G1 | 一次性 DSH 探针授权 | `P2-RELEASE` | 未就绪 |
| G2P | Portable 真实 dogfood | `P1-CONFORMANCE` | 未就绪 |
| G3P | 公开 Portable RC | `P2-RELEASE` | 未就绪 |
| G4P | Skill 安装/审核 | `P2-RELEASE` | 未就绪 |
| G2A | 自动化真实 dogfood | `A2-DOGFOOD` | 未就绪 |
| G3A | 公开自动化 RC | `A2-DOGFOOD` | 未就绪 |
| G4A | 既有 Skill 兼容核验 | `A2-DOGFOOD` | 未就绪 |
| G5 | npm/索引/发布授权 | `A3-ARTIFACTS` | 未就绪 |

## 规则

- 人工门禁必须记录批准人、日期、范围与不可逆动作。
- 技术门禁必须有 commit-bound evidence。
- 门禁失败只允许修复、缩范围或停止，不允许用“已完成”状态绕过。
