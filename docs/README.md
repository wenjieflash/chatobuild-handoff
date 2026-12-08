# Documentation Map

This repository is self-contained for implementation. The documents here are the implementation authority; the older design workspace is historical and must not be edited as a second source of truth.

| Document                                             | Authority                                                           |
| ---------------------------------------------------- | ------------------------------------------------------------------- |
| [DESIGN.md](./DESIGN.md)                             | Architecture, invariants, protocol, transaction and security design |
| [PRODUCT_CONTRACT.md](./PRODUCT_CONTRACT.md)         | Users, JTBD, metrics, dogfood, stop conditions                      |
| [UX_SPEC.md](./UX_SPEC.md)                           | Client state machine, review UI, errors, accessibility, i18n        |
| [OPERATIONS.md](./OPERATIONS.md)                     | Release trust, privacy lifecycle, SLO, support, EOL                 |
| [EXECUTION_PLAN.md](./EXECUTION_PLAN.md)             | Phases, gates, work orders and estimates                            |
| [../protocol/v1/README.md](../protocol/v1/README.md) | Normative wire protocol and schemas                                 |
| [../CODE_QUALITY.md](../CODE_QUALITY.md)             | Code quality metrics, CI gates and waivers                          |
| [TRACEABILITY.md](./TRACEABILITY.md)                 | Requirement ID to owner/evidence matrix                             |
| [product-contract.md](./product-contract.md)         | Public-safe product summary                                         |

## Change control

- Protocol changes update `protocol/v1` schemas/specs and test vectors **before** DESIGN.
- Product/UX/operations changes update the owning document and the traceability matrix.
- Any code change invalidates evidence tied to an older commit.
- Do not maintain a second copy of these documents outside this repository.
