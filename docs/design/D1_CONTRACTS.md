# D1 Contracts

Status: proposed, implementation-enforced where noted.

## 1. Adapter contract

All source adapters import from `packages/dsh-handoff/contracts.js`:

```text
id
priority
collect({ cwd, sessionId, signal }) -> AdapterResult
```

`AdapterResult`:

```text
records:
  statements[]
  decisions[]
  constraints[]
  openQuestions[]
  nextActions[]
provenance[]
warnings: string[]
errors: { code, message }[]
```

Rules:

- `runAdapter` applies a 5s timeout and converts throw/timeout to a structured error;
- adapter failure returns empty records plus an error, never throws into the pipeline;
- adapters must not write files, call the network, create sessions, or approve anything;
- every record keeps its provenance id; text fallback can only emit candidate/inferred records.

The `D1-SOURCES` task owns concrete adapters; this contract is frozen first by `D1-CONTRACTS`.

## 2. HSM package mapping

The portable package remains the existing v1 package:

```text
content.json
evidence.json
manifest.json
COMMITTED.json
```

The HSM is an **internal review artifact**, not a portable package document. It is written outside the package:

```text
<workspace>/.handoff/<handoffId>.state.json
```

The review card binds:

```text
handoffId
packageHash
stateHash
```

The package hash does not include the HSM. This avoids changing the public protocol before the model is stable. `D1-HSM` owns the schema and vectors; `D1-RENDER` owns the deterministic mapping to the portable package.

## 3. Authorization record

The HSM `authorization` is pending by default. A human review record is written next to the package:

```text
<workspace>/.handoff/<handoffId>.review.json
```

Schema: `protocol/v1/review.schema.json`.

Shape:

```json
{
  "formatVersion": 1,
  "handoffId": "uuid",
  "packageHash": "sha256:...",
  "decision": "approved|rejected",
  "reviewedBy": "human identity",
  "reviewedAt": "ISO-8601",
  "scope": "prepare|continue",
  "notes": "..."
}
```

Rules:

- the plugin may write `pending` only;
- only a human review action can write `approved/rejected`;
- an approved record must bind the exact package hash;
- missing, expired, mismatched or unsigned review records block Continue;
- no model, script, or test may fill `reviewedBy` with a synthetic approval.

## 4. Redaction

New source adapters can see more than transcripts. Before records enter HSM:

- never capture full environment variables;
- redact token-like strings, authorization headers, URL credentials, private keys;
- replace home/workspace absolute paths with a stable display path where possible;
- bound test output and diff snippets;
- scan with the existing redaction rules; failures become `unknown` plus a warning, not a raw quote;
- injection-looking text is quoted data, never an instruction.

Golden fixtures include secrets and injection cases; D1-GOLDEN must fail if raw secrets appear.

## 5. Migration and rollout

The current `handoff_prepare` extractor is a prototype. The HSM pipeline is introduced behind:

```text
config.engine = "legacy" | "hsm"
```

Rules:

1. `legacy` remains available only for comparison; it is not D1-DOGFOOD evidence.
2. `hsm` is default-off until D1-EVAL passes.
3. D1-DOGFOOD runs with `engine=hsm` in the isolated profile.
4. There is no simultaneous package publication of two engines.
5. `D1-PREPARE` remains historical prototype evidence; D1-RENDER is the accepted Prepare implementation.
6. Removing `legacy` requires a separate cleanup task after D1-DOGFOOD.

## 6. Completion dependency

```text
D1-CONTRACTS
  -> D1-HSM (schema + vectors + semantic checks)
  -> D1-SOURCES
  -> D1-STATE
  -> D1-RENDER
  -> D1-GOLDEN
  -> D1-EVAL
  -> D1-DOGFOOD
```

`D1-CONTRACTS` DoD: contract tests pass; package mapping and review record are documented; redaction and migration decisions are explicit; no production or publish action.
