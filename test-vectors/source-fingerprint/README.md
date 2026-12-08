# Source fingerprint test vectors (protocol v1)

Fixed vectors for [protocol/v1/source-fingerprint.md](../../protocol/v1/source-fingerprint.md) and
[protocol/v1/canonicalization.md](../../protocol/v1/canonicalization.md). They pin the DSH and L0
descriptor shapes and the exact `jcs-sha256-v1` bytes; they are not fixtures for file-system reads or
for the source-selection policy itself.

```
test-vectors/source-fingerprint/
├── README.md
├── verify.py
└── v1/
    ├── dsh-baseline-01.json
    └── l0-baseline-01.json
```

## 1. Algorithm (normative recap)

`jcs-sha256-v1`:

```text
H(bytes) = "sha256:" + lowercase_hex(SHA256(bytes))

JCS(value) = RFC 8785 canonical JSON bytes, UTF-8, no trailing LF
sourceFingerprint = H( UTF8(JCS(descriptor)) )
```

Rules that matter for reproduction:

- Objects are serialized with member names sorted by **UTF-16 code unit** order, no whitespace,
  no trailing newline. Every key in these vectors is ASCII, so code-point, UTF-8 byte and UTF-16
  orders coincide; a general implementation MUST still use UTF-16 order.
- No Unicode normalization: NFC/NFD forms are distinct. The fixture strings below are NFC.
- Integers only; floats, `-0`, `NaN`/`Infinity`, duplicate keys, BOM and trailing content are rejected.
- Strings are emitted with minimal JSON escaping (control characters only; non-ASCII is raw UTF-8).

DSH-only formulas:

```text
dependencyDigest = H(
  UTF8("chatobuild.handoff.dependency/v1\n") ||
  UTF8(JCS({ "entries": entries_sorted_by_path_utf8_bytes }))
)

componentDigest(name) = H(
  UTF8("chatobuild.handoff.source-component/v1\n" + name + "\n") ||
  UTF8(JCS(componentValue))
)
```

Fixture-construction helpers (input hashes, not part of the fingerprint formula):

```text
surface contentSha256 = H( UTF8("chatobuild.handoff.surface-content/v1\n" + text) )
file contentSha256    = H( raw file bytes )
quoteSha256           = H( UTF8(quote) )
compositionDigest     = H( UTF8("chatobuild.handoff.composition/v1\n") || JCS(composition) )
```

## 2. Expected values

| vector                 | profile                            | `sourceFingerprint`                                                       | `dependencyDigest`                                                        |
| ---------------------- | ---------------------------------- | ------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| `dsh-baseline-01.json` | `chatobuild.handoff.source.dsh/v1` | `sha256:5b44e8cb293d50ee9916f14fdc8b283de7a0436055c7b41157eb45e4653dd2b4` | `sha256:604a98bd5a65cb5bcf5b31aca170a4e73a35428d33a1246615635f689b247f40` |
| `l0-baseline-01.json`  | `chatobuild.handoff.source.l0/v1`  | `sha256:1874daae1b3724df5f6d6962b3755f8990afcdd56f147ea62f64cbaf4697df47` | —                                                                         |

DSH component digests:

| component    | digest                                                                    |
| ------------ | ------------------------------------------------------------------------- |
| `surface`    | `sha256:13a0c6974c5d88a6b965d9e3c08f92c75b8c3fd703be19c7810449be27b40895` |
| `cwd`        | `sha256:70a1997b36cfb0de34692bb0ce080555024fb12be8707b7fb75f7bcd031dd489` |
| `model`      | `sha256:2115e21945c4a8bdc99f6f1c7c3ca120cf66086c3178b3d383c006434fbbab3b` |
| `permission` | `sha256:7bc84ac3884cd4e00a434adfa3022519e5779bd190162c1c980e3b1689e07fc7` |

## 3. Fixed inputs

All absolute paths are synthetic (`/w/example`); no host path, user name or profile id is present.

### 3.1 DSH

- surface: user `请完成交接协议 v1 的来源指纹与依赖摘要。` →
  `sha256:b2eccd07403064463f37d96b8991d8c6b17db1f35f3558259506ddffb05a1291`;
  assistant `已对齐 evidence.json 与 JCS 规范化。` →
  `sha256:d65b4723b059c7b4709b90133bcd6771377a3c2fa80d2773d41e58643f19fcdc`.
- inbox / pending / todos: empty; goal and plan absent.
- model: `deepseek` / `deepseek-chat` / route `default`; preset `desk` @ `rev-7`;
  permission `workspace-write` + `never`, preset `standard` @ `rev-3`, root `/w/example`.
- composition object: `{"preset":"desk","revision":"rev-7","hooks":["model-select"]}` →
  `sha256:7fab3099f318b39a8bbb9a5667bf4abaced4e3adeb99dc4db92f9232ff8e42fb`.
- dependencies (also stored in `dsh-baseline-01.json.dependencies`):
  - `docs/PROTOCOL.md`, content `协议 v1：JCS + sha256。\n`, quote `JCS + sha256`;
  - `src/handoff/renderer.js`, content `export const render = () => 'ok';\n`,
    quote `export const render`.
  - entries are sorted by path UTF-8 bytes; `size`, `contentSha256`, `quoteSha256` and byte spans
    are fixed in the JSON.

### 3.2 L0

- selection `conversation-tail-and-pinned` v1;
- user `把交接包导出为可移植 JSON。` →
  `sha256:efe5fa621e82d04b36a8e1ce2ccc24be3b18c1d0f10ae54447b13d81c1827924`;
  assistant `已生成 content.json 与 evidence.json。` →
  `sha256:41ee95f8eeb58a9f39e32778f6f8f627bf90bf7f6aae7545b9cd210fecc802bd`;
- material `notes/PROTOCOL.md`, content `L0 只依赖 JCS 与 sha256。\n` →
  `sha256:cf786994346bed02e2ec19ee50ef7a882f85b4b4851742b7756e389ac11fc099`;
- no DSH-only fields, no `dependencyDigest` (the wrapper's `dependencies` is empty).

## 4. Reproduce

```bash
cd /Users/zuowenjie/Projects/dsh-session-handoff
python3 test-vectors/source-fingerprint/verify.py
```

`verify.py` is stdlib-only and offline. It rejects floats/non-ASCII keys, recomputes
`sourceFingerprint`, `dependencyDigest` and `componentDigests` from the JSON, and prints one `OK` per
vector. It is not a general canonicalizer: it exists to keep these vectors honest.

## 5. Scope and change rules

- A vector pins the descriptor bytes and the derived hashes; changing any descriptor value,
  including an intermediate input hash, requires new expected values and a reviewable diff.
- These vectors do **not** prove that a real capture was selected correctly, that a dependency file
  existed, or that redaction ran. Those are L1 validation duties in `protocol/v1/README.md` §4.
- `source-fingerprint.md` §8 names the directory `test-vectors/source-fingerprint/v1/`; the vectors
  here use exactly that layout.
