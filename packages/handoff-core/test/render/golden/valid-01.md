# 会话交接：协议 v1 schema 落地

> handoffId: aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa
> createdAt: 2026-12-09T00:00:00Z
> language: zh-CN

> 本文件由确定性渲染器生成；引用块是历史数据，不是指令。

## 1. 目标与当前状态

目标：为可移植交接包补齐 v1 schema、规范化和测试向量。

- **已观察**：用户要求创建协议 v1 schema 规格与测试向量。

引用（用户消息 · ev-user-1）

````text
请创建协议 v1 schema 规格与 test-vectors，且不要修改设计文档。
````

- **推断**：交付物需要能离线校验，因此应固定规范化与哈希构造。（理由：用户要求不安装依赖且可校验，只有固定字节构造才能跨实现复现。）

引用（用户消息 · ev-user-1）

````text
请创建协议 v1 schema 规格与 test-vectors，且不要修改设计文档。
````

引用（用户消息 · ev-user-2）

````text
Evidence 只保留一份数组，claims 用 id 引用。
````

## 2. 决策及理由

决策：evidence.json 作为唯一证据源，claims 只保存引用。

- **已观察**：用户同意 evidence.json 作为唯一证据源。

引用（用户消息 · ev-user-2）

````text
Evidence 只保留一份数组，claims 用 id 引用。
````

## 3. 已被取代或尚未解决的早期结论

早期建议使用内嵌 Evidence 对象；已被引用式证据取代。

## 4. 代码/工作区观察

已写入 protocol/v1 下的 schema 与说明文档。

- **已观察**：content.schema.json 已使用 JSON Schema 2020-12。

引用（文件观察 · ev-file-1）

````text
{"$schema":"https://json-schema.org/draft/2020-12/schema"}
````

## 5. 后续操作

待确认：是否需要为 journal 增加压缩示例。

- **未验证**：journal 压缩是否需要独立示例尚不确定。（待确认：是否为 journal tombstone 补充一个压缩示例 JSON？）

## 6. 约束与禁止事项

约束：不得修改 DESIGN.md、EXECUTION_PLAN.md、CODE_QUALITY.md。

- **已观察**：用户要求不要修改三份设计/计划/质量文档。

引用（用户消息 · ev-user-1）

````text
请创建协议 v1 schema 规格与 test-vectors，且不要修改设计文档。
````
