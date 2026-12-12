# Chatobuild Handoff Protocol v1 — 规范化与哈希

> **状态**：规范性（normative）。实现 `handoff-core` 时，canonicalizer 属于 CODE_QUALITY.md 的 **S 级**模块。
> **适用范围**：`content.json`、`evidence.json`、`manifest.json`、`COMMITTED.json` 的字节形式，`handoff.md` 的行尾/编码，以及本协议定义的所有 `sha256:` 值。
> **上游依据**：DESIGN.md §4.3、§5.2、§7.3–7.4；RFC 8785（JSON Canonicalization Scheme, JCS）。
> **测试**：`test-vectors/canonical/`、`test-vectors/content/`、`test-vectors/evidence/`。

本文件只定义“如何得到唯一的字节序列与摘要”。它不定义真实性与授权：哈希一致只证明字节未被改动的范围内一致，不证明生产者诚实、内容真实或来源权威（见 README.md）。

---

## 1. 字节级规则

| 产物             | 编码          | 行尾            | 规范形式            | 文件尾      |
| ---------------- | ------------- | --------------- | ------------------- | ----------- |
| `content.json`   | UTF-8，无 BOM | 无换行（单行）  | JCS（RFC 8785）输出 | 无尾随 LF   |
| `evidence.json`  | UTF-8，无 BOM | 无换行（单行）  | JCS 输出            | 无尾随 LF   |
| `manifest.json`  | UTF-8，无 BOM | 无换行（单行）  | JCS 输出            | 无尾随 LF   |
| `COMMITTED.json` | UTF-8，无 BOM | 无换行（单行）  | JCS 输出            | 无尾随 LF   |
| `handoff.md`     | UTF-8，无 BOM | 仅 LF（`0x0A`） | 确定性渲染，见 §10  | 恰好一个 LF |

**规范字节（canonical bytes）** 的定义：

- 对四个 JSON 产物：把 JSON 值按 JCS 序列化后得到的字节序列，**且文件内容必须与它逐字节相等**。允许的美化、缩进、空格、成员重排、尾随换行都会改变哈希并使包无效。
- 对 `handoff.md`：UTF-8 编码的文本，CRLF/CR 全部规范为 LF，末尾恰好一个 LF，无 BOM。

**写入纪律**：生产者写入的 `artifacts[].sha256` 计算的是“实际写入文件的精确字节”；JSON 产物必须先规范化再写入。读取者 MUST 重新规范化解析后的值并与文件字节比较；不相等即 `PACKAGE_INVALID`。

---

## 2. 解析期 MUST 拒绝的条件

在规范化之前，解析器（生产者和校验器都适用）MUST 拒绝下列输入，而不是尝试修复：

1. 非法 UTF-8 字节序列（含 overlong 编码、截断序列）；
2. UTF-8 BOM（`EF BB BF`）出现在文件开头；
3. 任意层级对象中的**重复成员名**（`{"a":1,"a":2}`）；
4. 浮点数，包括小数点、指数形式、`-0`、`-0.0`、`1e3`；
5. 超出 JavaScript 安全整数范围 `[-(2^53−1), 2^53−1]` 的整数；
6. `NaN`、`Infinity`、`-Infinity` 以及所有非标准 JSON 扩展字面量；
7. 未配对的 UTF-16 surrogate 转义（如 `\uD800`）或非法的 `\uXXXX`；
8. JSON 之后的尾随非空白内容；
9. 顶层不是对象（本协议四个 JSON 产物都是对象）。

校验器在拒绝时 MUST 返回稳定错误码（`PACKAGE_INVALID` / `SCHEMA_INVALID`），且不得回显原始秘密或未脱敏内容。

> 理由：重复键与浮点在跨语言/跨版本实现中会产生不同的“最后一个键生效”或数字字符串化结果，使 `packageHash` 不可复现。v1 用整数与字符串表达所有数值（token 数、seq 用整数；时间用 RFC 3339 字符串），不需要浮点。

---

## 3. JCS 规则摘要（RFC 8785）

实现 MUST 与 RFC 8785 一致，至少包括：

1. **对象成员顺序**：按成员名的 **UTF-16 code unit** 序列升序排列后输出，不带空格或换行。
2. **数组顺序**：保持原顺序（数组顺序是语义的一部分）。
3. **字符串转义**（最小转义）：
   - `"` → `\"`，`\` → `\\`；
   - U+0008 → `\b`，U+0009 → `\t`，U+000A → `\n`，U+000C → `\f`，U+000D → `\r`；
   - 其余 U+0000–U+001F → `\u00xx`（**小写**十六进制）；
   - 其余字符（含非 ASCII、U+2028、U+2029）**原样输出**，不得额外转义；
   - 斜杠 `/` 不转义；
   - **禁止 Unicode 规范化**（不做 NFC/NFD 折叠）；字符按输入码点保留。
4. **数字**：仅整数，十进制、无前导零、无 `+`、无空格；`-0` 非法。整数范围见 §2.5。
5. **无空白**：成员之间、`:` 与 `,` 两侧不得有空白；整个文档一行。

成员名集合在 v1 中均为 ASCII；但通用 canonicalizer SHOULD 以 UTF-16 code unit 比较键，以保持 RFC 8785 合规（例如 Python 按码点排序在“辅助平面字符 vs U+E000–U+FFFF”时与 UTF-16 顺序不同）。

UTF-8 编码后的字节序列即为 JCS 输出字节；MUST NOT 追加换行。

---

## 4. 哈希字符串格式

所有哈希字段统一为：

```text
^sha256:[0-9a-f]{64}$
```

- 算法固定为 SHA-256；v1 不支持其他哈希算法或截断。
- 前缀必须是小写字面量 `sha256:`，十六进制必须小写，长度固定 64。
- 不接受大写十六进制、无前缀的裸 hex、`0x` 前缀、base64 或 URL-safe 变体。
- 术语 `H(x)` 在本文件表示 `sha256:` + `lowercase_hex(SHA-256(x))`，其中 `x` 是字节序列。

### 4.1 字段与哈希输入

| 字段                       | 所在位置         | 哈希输入的精确字节                                                                                       |
| -------------------------- | ---------------- | -------------------------------------------------------------------------------------------------------- |
| `artifacts[].sha256`       | `manifest.json`  | 对应产物**文件中的精确字节**（JSON 产物即规范字节；`handoff.md` 即规范化后的 UTF-8 字节）                |
| `quoteSha256`              | `evidence.json`  | 解析后 `quote` 字符串值的 UTF-8 字节；不带 JSON 转义、无 BOM、不追加换行                                 |
| `fileSha256AtCapture`      | `evidence.json`  | 捕获时文件的**原始字节**；不做 EOL 转换、不做编码转换、不规范化                                          |
| `source.fingerprint.value` | `manifest.json`  | `H(UTF-8(JCS(descriptor)))`，算法为 `jcs-sha256-v1`；descriptor 由生产者定义，必须是可规范化的 JSON 对象 |
| `source.input.value`       | `manifest.json`  | 同上，descriptor 描述实际送入摘要的选定脱敏输入（或离线 Skill 消费的输入）                               |
| `manifestSha256`           | `COMMITTED.json` | `manifest.json` 的精确文件字节                                                                           |
| `packageHash`              | `COMMITTED.json` | 见 §5 的长度/域分隔构造                                                                                  |
| `checkpointDigest`         | journal          | 见 §6                                                                                                    |
| `promptDigest`             | journal / 校验器 | 见 §6                                                                                                    |
| `approvalDigest`           | journal attempts | 见 §6                                                                                                    |

`algorithm` 字段（`source.fingerprint.algorithm`、`source.input.algorithm`）在 v1 中 MUST 为 `jcs-sha256-v1`；未知算法值属于未知特性，MUST 失败关闭。

`descriptor` 的成员结构由生产者声明（Portable L0 只需自洽），但 MUST 满足：对象可被 JCS 规范化、不含浮点/重复键、其语义覆盖生产者声称的来源范围。DSH 生产者的描述符成员集合由 DESIGN.md §5.2 固定；L1 校验 MUST 用实际捕获重新计算并比对。

---

## 5. `packageHash` 算法

`packageHash` 覆盖包中**四个**产物；`COMMITTED.json` **不在内**。排序与序列化方式固定为“按 artifact path 的 UTF-8 字节升序 + 长度/域分隔”，不使用 canonical object 形式。

```text
DOMAIN = UTF-8("chatobuild.handoff.package/v1")
ARTIFACTS = ["content.json", "evidence.json", "handoff.md", "manifest.json"]  # 按 UTF-8 字节升序

preimage = DOMAIN || 0x00
for path in ARTIFACTS:                       # 顺序固定，不受 manifest.artifacts 数组顺序影响
    bytes = 文件 path 的精确字节
    preimage = preimage
             || u32be(byte_length(UTF-8(path)))
             || UTF-8(path)
             || u64be(byte_length(bytes))
             || bytes

packageHash = H(preimage)
```

其中 `u32be` 是 4 字节无符号大端整数，`u64be` 是 8 字节无符号大端整数；`||` 表示字节连接。

### 5.1 规范性约束

1. 参与构造的路径集合 MUST 恰好是上表四个；`artifacts` 中不再列 `manifest.json` 之外的文件（`manifest.artifacts` 仍只列 `content.json`、`evidence.json`、`handoff.md`）。
2. `COMMITTED.json` MUST NOT 出现在 `manifest.artifacts`，也 MUST NOT 参与 `packageHash`。
3. 顺序 MUST 是路径字节升序（ASCII 下即字典序），**不是** manifest 数组顺序、写入顺序或时间顺序。注意：重排 `manifest.artifacts` 数组会改变 `manifest.json` 自身的字节，从而改变 `packageHash`；本条约束的是 preimage 中对文件的遍历顺序，不是“数组重排后包哈希不变”。
4. 路径 MUST 是单段文件名（无 `/`、`\`、`..`），长度为 1–255 字节；单产物字节长度 MUST ≤ `2^64−1`（实现可按自身存储上限更早拒绝）。
5. 同一输入 MUST 得到同一 `packageHash`；实现 MUST NOT 引入本机路径、时间、locale 或哈希表迭代顺序。
6. 未来若新增产物或改用 canonical object 形式，必须提升 `formatVersion`；v1 只承认上述一种算法，不存在“可选包哈希算法”。

### 5.2 防循环依赖

`manifest.json` 包含各产物的 `sha256`，但**不包含** `packageHash` 或 `manifestSha256`；`packageHash` 覆盖 manifest 字节。因此不存在自引用循环：

```text
content/evidence/handoff bytes ─→ artifacts[].sha256 ─→ manifest bytes ─→ packageHash
                                                                          ↑
                                                               COMMITTED.json 只记录结果
```

---

## 6. 基于 canonical object 的摘要

以下摘要不来自文件字节，而来自“域 + 规范化 JSON 对象”。统一构造：

```text
digest(DOMAIN, object) = H( UTF-8( JCS(object) ) )     # 不追加 LF，不写文件
```

`DOMAIN` 是对象内的 ASCII 常量成员 `domain` 的值，同时作为协议域分隔标识；v1 中 MUST 精确等于下列字面量，不得本地化、改写或复用。

### 6.1 `checkpointDigest`

```json
{
  "domain": "chatobuild.handoff.checkpoint/v1",
  "handoffId": "uuid",
  "packageHash": "sha256:...",
  "childSessionId": "opaque-id",
  "promptRequestId": "opaque-id",
  "checkpointText": "注入检查点的精确文本"
}
```

- `checkpointText` 是实际写入子会话 `user/message` 的文本内容，按 §6.4 规范化后参与哈希；不包含消息 id、时间戳或传输层包装。
- 校验器从持久化子会话消息中取出文本、规范化、重新计算并与 journal 的 `checkpointDigest` 比对；无法取得文本或无法重算时 MUST 视为检查点未证明，禁止 `CONTINUATION_READY`。
- digest 不包含 `checkpointMessageId`（避免把“消息身份”混进其内容摘要）；消息 id 单独存入 journal。

### 6.2 `promptDigest`

```json
{
  "domain": "chatobuild.handoff.prompt/v1",
  "handoffId": "uuid",
  "packageHash": "sha256:...",
  "childSessionId": "opaque-id",
  "promptRequestId": "opaque-id",
  "promptText": "交给 sessionController.prompt() 的精确提示文本"
}
```

`promptText` 按 §6.4 规范化；`promptRequestId` 是固定请求 id，用于核对受理。提示文本 MUST 明确把包/检查点标记为经审核的历史上下文，并引用不可变 id/哈希。

### 6.3 `approvalDigest`

用于把“同一次人工确认”的幂等记录绑定到不可变参数：

```json
{
  "domain": "chatobuild.handoff.approval/v1",
  "operation": "prepare | continue | recover | abandon | mark-opened",
  "attemptId": "uuid",
  "handoffId": "uuid",
  "packageHash": "sha256:... 或 null（prepare 阶段尚无包）",
  "params": { "...": "该操作的全部不可变参数" }
}
```

- 相同 `attemptId` + 相同 `approvalDigest` MUST 返回原结果；相同 `attemptId` + 不同 digest MUST 拒绝。
- `params` MUST 只含不可变参数；不得包含时间戳、随机数、UI 文案。

### 6.4 文本规范化

用于 `checkpointText`、`promptText`（以及 `handoff.md` 的行尾）：

1. 先按 UTF-8 解码（无 BOM；若存在 BOM，去掉前先记录异常并拒绝，或按实现策略拒绝）；
2. 把所有 `\r\n` 和单独的 `\r` 替换为 `\n`；
3. 不改变其他码点，不 trim，不追加或删除换行；
4. 不做 Unicode 规范化。

`handoff.md` 额外要求末尾恰好一个 LF。

---

## 7. COMMITTED.json

```json
{
  "formatVersion": 1,
  "handoffId": "uuid",
  "manifestSha256": "sha256:...",
  "packageHash": "sha256:..."
}
```

- 它是**包级原子发布点**，MUST 最后写入，且写入方式应是 `createIfAbsent`（不覆盖既有文件）。
- 它不是任何产物的成员，也不被 `packageHash` 覆盖；但 `packageHash` 覆盖 `manifest.json`，而 manifest 覆盖三个产物哈希，因此对产物的任何改动都会间接破坏 `packageHash`。
- 只有 `COMMITTED.json` 存在且以下全部通过时，目录才算有效包：`manifestSha256` 匹配、四个产物 `sha256` 匹配、`packageHash` 重算匹配、`handoffId` 一致、所有 schema 与语义校验通过。
- 哈希不匹配的 `COMMITTED.json` 是无效提交标记；MUST 阻断 Continue，且 MUST NOT 用同一包目录“修复后覆盖”。

---

## 8. 校验顺序（确定性）

1. 读取 `COMMITTED.json`，解析并校验 schema；
2. 重算 `manifest.json` 字节哈希，与 `manifestSha256` 比对；
3. 读取并校验 `manifest.json`；要求 `artifacts` 为三角色各一，且路径固定；
4. 对三个产物：读取字节 → 必须等于重算规范字节 → 哈希与 manifest 比对；
5. 用四个产物精确字节重算 `packageHash`，与 `COMMITTED.json` 比对；
6. 校验 `handoffId` 在三处一致；
7. 执行 content/evidence 的 schema 与跨记录语义校验（id 唯一、引用可解析、limits、supersessions 一致）；
8. 按 `validationProfile` 追加 L1 的重新来源验证（见 README.md）。

任何一步失败都不得降级为“警告”继续。

---

## 9. `handoff.md` 的确定性渲染

- 输入 MUST 仅限：`content.json`、`evidence.json`，以及在写 `handoff.md` 之前就已知、且不会再变的捕获/身份元数据（`handoffId`、`language`、`title`、`createdAt`）。
- MUST NOT 在渲染时计算或嵌入 `packageHash`、`manifestSha256`、`artifacts[].sha256` 等“依赖 `handoff.md` 自身”的摘要，以避免循环。
- 渲染必须是纯函数：同一输入在所有平台/时区/locale 下产生同一字节；不得插入当前时间、主机名、绝对路径、随机 id 或本地化排序。
- 六个章节按固定顺序渲染：`goal-state` → `decisions` → `superseded` → `code-state` → `next-actions` → `constraints`。
- 不得转储原始证据；证据引用应显示为历史数据，并标注不可信/非指令。
- 编码与行尾见 §1；末尾恰好一个 LF。

---

## 10. 一致性与跨语言注意

- 必须用 `test-vectors/canonical/` 的三组向量逐字节复现 `canonicalManifestBytes`、`manifestSha256`、`artifactSha256`、`packageHash`。
- 校验器还应包含负向测试：BOM、CRLF、尾随 LF、美化 JSON、重复键、浮点、大写 hex、artifact 顺序不同但内容相同（packageHash 必须相同）、manifest 中列入 `COMMITTED.json`（必须拒绝）。
- 常见错误：用 locale 排序键名；把对象成员顺序当作内容；先算哈希再改文件；对 quote 计算哈希时用了转义后的 JSON 文本；把 `handoff.md` 的 CRLF 写盘；用 pretty-print 后忘记重新规范化。

---

## 11. 不变式（供实现直接断言）

```text
canonical_bytes(parse(file)) == file_bytes              # 四个 JSON 产物
handoff.md 不含 CR，末尾恰好一个 LF
artifacts 恰好 {content.json, evidence.json, handoff.md}
COMMITTED.json ∉ packageHash 输入
packageHash 的路径顺序 == 路径字节升序
所有 hash 字段匹配 ^sha256:[0-9a-f]{64}$
所有整数 ∈ [-9007199254740991, 9007199254740991]
对象中不存在重复成员名
```
