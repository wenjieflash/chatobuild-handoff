# Quality and Reuse Design Note

Converge will not clone Handoff's implementation. It will consume these reusable semantics:

- plan/workflow data model;
- generated human views and drift checks;
- evidence binding and immutable artifacts;
- quality profiles and waiver expiry;
- reproducible release/readback;
- isolated host probes and explicit Verified/Probe vocabulary.

Converge adds:

- design dimension applicability;
- evidence invalidation graph;
- WorkUnit scheduling and conflict sets;
- independent verifier role;
- generic external-effect recovery;
- host capability adapters.

The first implementation intentionally stays offline and host-independent. DSH is an adapter experiment, not the core's source of truth.
