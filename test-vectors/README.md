# Test Vectors — Protocol v1

> **用途**：验证 `canonicalization.md` 的字节构造与哈希，以及 `protocol/v1/*.schema.json` 的结构约束。全部为合成数据，不含真实会话、绝对路径或秘密。
> **索引**：[`index.json`](./index.json) 列出每个用例的文件、目标 schema 与期望结果（`pass`/`fail`）。

---

## 1. 布局

```text
test-vectors/
  index.json                     # 机器可读索引：case -> schema -> expect
  canonical/
    manifest-01-minimal-l0.json
    manifest-02-full-automated.json
    manifest-03-unicode-extensions.json
  content/
    valid-01.json  valid-02.json
    invalid-01.json  invalid-02.json
  evidence/
    valid-01.json  valid-02.json
    invalid-01.json  invalid-02.json
  journal/
    valid-01.json  valid-02.json
    invalid-01.json  invalid-02.json
```

`content/valid-01.json` 与 `evidence/valid-01.json` 配对（同一 `handoffId`、证据 id 可解析）；`valid-02` 同理。非法示例只针对其声明的一条（或同族）规则，不代表“只有这一处错误”。

---

## 2. Canonical manifest 向量

每个向量文件是一个 JSON 对象：

| 成员                | 含义                                                                                                                          |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `vector`            | 用例名                                                                                                                        |
| `input`             | manifest 的 JSON 值（未规范化；运行器需自行 JCS 序列化）                                                                      |
| `sourceDescriptors` | `source.fingerprint` / `source.input` 的规范化对象，供复现摘要；它们不出现在 manifest 中                                      |
| `artifactBytes`     | `content.json` / `evidence.json` / `handoff.md` 的**精确文件字节**（JSON 字符串；UTF-8 写出时不得转义非 ASCII、不得追加换行） |
| `expected`          | `artifactOrder`、`artifactSha256`（含 `manifest.json`）、`canonicalManifestBytes`、`manifestSha256`、`packageHash`            |

### 2.1 运行器必须断言

1. `canonicalManifestBytes == JCS(input)`（逐字节/逐码点）；
2. `manifestSha256 == H(UTF-8(canonicalManifestBytes))`；
3. 把 `artifactBytes` 三个值按 UTF-8 写为字节，`manifest.json` 写为 `canonicalManifestBytes` 的字节；
4. 每个 `artifactSha256[path] == H(fileBytes)`；
5. `packageHash` 按 `canonicalization.md` §5 的域分隔/长度分隔 preimage 重算一致；
6. `input.artifacts` 恰好三角色且路径固定，`COMMITTED.json` 不在其中。

### 2.2 向量覆盖

| 向量                             | 覆盖点                                                                                                                                   |
| -------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `manifest-01-minimal-l0`         | 最小 L0：无 `summary`、无 `extensions`；`git` 为 null；三个产物哈希与 `packageHash`                                                      |
| `manifest-02-full-automated`     | `summary: model-assisted`（provider/model/tokens/attemptId）、reverse-DNS `extensions`、`L1-source-verified`、40 位 git commit、隐私计数 |
| `manifest-03-unicode-extensions` | 非 ASCII/emoji 字符串、最大安全整数、`human-authored` summary（字段为 null）、多命名空间 `extensions`、Unicode `handoff.md` 字节         |

> `artifactBytes` 只是**用于派生哈希的占位字节**，不是符合 content/evidence schema 的示例；合法结构示例见 `content/` 与 `evidence/`。`sourceDescriptors` 同样是**用于字节复现的最小前像**，不是合规的 DSH/L0 描述符；真实描述符见 `source-fingerprint/v1/` 与 `source-fingerprint.md`。真实包中，`manifest.artifacts[].sha256` 必须来自符合 schema 的规范产物。

---

## 3. Content / Evidence 示例### 3.1 合法

| 文件                     | 要点                                                                                                                  |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------- |
| `content/valid-01.json`  | 六节齐全；`observed`/`inferred`/`unverified` 三种状态；一个 supersession；`limits` 声明；claim id 与 section 归属一致 |
| `content/valid-02.json`  | 最小内容：空 section body、空 `claimIds`、空 `supersessions`、`unverified` 的 `evidenceIds` 为空                      |
| `evidence/valid-01.json` | 四种 kind 齐全；`file-observation` 带 `filePath`/`fileSha256AtCapture`；`quoteSha256` 为 quote 的 UTF-8 哈希          |
| `evidence/valid-02.json` | 最小证据数组：user-message + tool-observation                                                                         |

### 3.2 非法（必须被 schema 拒绝）

| 文件                       | 违反点                                                             | 期望错误                                   |
| -------------------------- | ------------------------------------------------------------------ | ------------------------------------------ |
| `content/invalid-01.json`  | `claim.status = "assumed"`                                         | 未知 enum（未知特性失败关闭）              |
| `content/invalid-02.json`  | `status = observed` 但 `evidenceIds = []`                          | 条件约束 `minItems: 1`                     |
| `evidence/invalid-01.json` | `tool-observation` 的 `trust = "user"`                             | kind→trust 固定映射被违反                  |
| `evidence/invalid-02.json` | `file-observation` 缺 `filePath`/`fileSha256AtCapture`，且带 `seq` | 必填字段缺失 + file-observation 禁止 `seq` |

跨文件语义（claim id 唯一、引用可解析、supersession 一致）不在上述单文件 schema 中表达；见 `protocol/v1/README.md` §3。`invalid` 示例仅用于 schema 级负向测试。

---

## 4. 校验与回放

当前仓库不含实现；以下为离线命令示例。

```bash
cd /Users/zuowenjie/Projects/dsh-session-handoff

# 1) 所有 JSON 可解析（标准库）
for f in protocol/v1/*.json test-vectors/*.json test-vectors/*/*.json; do
  python3 -m json.tool "$f" > /dev/null || { echo "INVALID: $f"; exit 1; }
done

# 2) schema 校验（需环境已有 jsonschema；handoff-core P0/P1 将提供无依赖 validator）
#    对 index.json 中每个 kind=schema 的用例，按 expect 断言通过/失败。

# 3) canonical 向量回放（当前可用，标准库）
python3 test-vectors/verify_canonical.py

# 4) 实现交付后
node packages/handoff-core/scripts/run-vectors.mjs test-vectors
```

**修改纪律**：任何 `expected` 值都应由 canonicalizer 重新生成，不得手改。新增/修改向量必须同时更新 `index.json`，并在 PR 中说明覆盖的规范条款。

---

## 5. 负向补充建议（实现测试应覆盖，非本目录文件）

- BOM、CRLF、尾随 LF、pretty-print 后的 JSON 作为产物 → 规范字节检查失败；
- 重复成员名、浮点、越界整数、大写十六进制哈希 → 解析/校验失败；
- `manifest.artifacts` 列入 `COMMITTED.json` → 失败；
- 路径穿越 `../x`、绝对路径、反斜杠 → `filePath` 失败；
- 同一 claim id 重复、引用不存在证据、supersession 自指/成环 → 语义校验失败；
- `formatVersion: 2`、`journalVersion: 99`、未知 `validationProfile` → 失败关闭。

---

## 6. Source fingerprint 向量

`source-fingerprint/v1/` 包含 DSH 与 L0 各一组固定描述符及期望摘要；`source-fingerprint/verify.py` 仅用 Python 标准库离线重算。运行：

```bash
python3 test-vectors/source-fingerprint/verify.py
```

期望值：DSH `sourceFingerprint` 为 `sha256:5b44e8cb…3dd2b4`、`dependencyDigest` 为 `sha256:604a98bd…247f40`；L0 `sourceFingerprint` 为 `sha256:1874daae…97df47`。完整值以向量文件为准，不得手改。

---

## 7. Journal 向量

`journal/` 下五份文件是单条 journal 记录（不是包产物），按 `journal.schema.json` 校验：

| 文件              | 情况                                         | 期望                                                                                        |
| ----------------- | -------------------------------------------- | ------------------------------------------------------------------------------------------- |
| `valid-01.json`   | `PREPARED`                                   | 通过；`promptDigest: null`（尚未到 `CONTINUE_AUTHORIZED`）、`language: "zh-CN"`             |
| `valid-02.json`   | `CONTINUATION_READY`                         | 通过；`checkpointState: committed`、非空 `checkpointDigest`/`promptDigest`、非空 `language` |
| `valid-03.json`   | `RECOVERY_REQUIRED` + 持久化 `lastError`     | 通过；`retryClass: only-recover` 与 `retryable: true` 一致                                  |
| `invalid-01.json` | 未知 `state: "READY"`                        | 失败：`state` enum / `lastError.code` enum 不匹配                                           |
| `invalid-02.json` | `CONTINUATION_READY` 且 `promptDigest: null` | 失败：`CONTINUE_AUTHORIZED` 起条件强制非空                                                  |

注意：`journal.schema.json` 已用条件强制 `CONTINUE_AUTHORIZED` 起 `promptDigest` 非空，并要求 `lastError` 同时含 `retryable` 与 `retryClass`。五份文件只验证结构与条件，不验证摘要前像。
