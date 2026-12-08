# Traceability Matrix

| Requirement group              | Source                                    | Phase    | Evidence                                            |
| ------------------------------ | ----------------------------------------- | -------- | --------------------------------------------------- |
| HND-PROD-* value/JTBD          | `docs/product-contract.md`                | P0/P1    | dogfood checklist; no statistical claim             |
| HND-CORE-* protocol/package    | `protocol/v1/README.md`                   | P1       | schema vectors; canonical verifier; golden renderer |
| HND-SEC-* privacy/trust        | `protocol/v1/redaction.md`, evidence spec | P1/T4    | canary spy; injection effects; purge test           |
| HND-REC-* transaction/recovery | `protocol/v1/journal.schema.json`         | T1/T4/T5 | crash matrix; idempotency records                   |
| HND-DSH-* host contract        | `protocol/v1/remote.md`                   | T0/T3/T4 | one-off profile probes; Remote calls                |
| HND-UX-* client/a11y           | internal UX spec                          | T4       | state machine; keyboard/aria-live tests             |
| HND-QUAL-* quality             | `CODE_QUALITY.md`, `quality/config.json`  | Q0/all   | `quality-report.json`; selftest output              |
| HND-REL-* release              | internal operations spec                  | R1-R3    | provenance, tags, checksums, registry readback      |

## Open items

- P0: link each requirement ID to a test file.
- Q0: produce baseline quality report and selftest evidence.
- P1: implement protocol validator and golden renderer.
