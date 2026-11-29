# Changelog

Earlier release history (0.2.0 through 0.8.0) lives in the Changes sections of docs/contracts/ (run-model.md, tool-id.md, provider.md) and docs/bloom-interop.md.

## Unreleased

### Added

- Capability ledger (`docs/capabilities/`), six lead capability specifications (`CAP-03`, `CAP-06`, `CAP-12`, `CAP-13`, `CAP-16`, `CAP-17`), ADR convention pointer (`docs/adr/README.md`), and roadmap capability mapping (CAP-01, seed#1).
- Standalone capability ledger checks and scaffold squash evidence (CAP-02, seed#2).
- Closed tool schema validation and optional registry output schemas (CAP-03, seed#3).
- Model profile validator with reported, probed, and unknown provenance, plus recorded offline provider conformance fixtures (CAP-16, seed#4).
- Recorded owner decisions for the bloom doctor probe slice, now landed in bloom (CAP-16, seed#6).
- End-to-end harness exercise that composes the registry, admission, provider, run record, receipt, lease and resume contracts in one run (CAP-12, seed#7).
- Agent template and agent definition contract (`docs/contracts/agent-definition.md`) and validator (`src/agent-definition.mjs`) with three validation states, typed readiness reasons, and reference and authority views; contingency-supported under ADR-0001 with its evidence records in `docs/evidence/` (CAP-20, seed#10).
- Autonomy policy record and decision function (`docs/contracts/autonomy-policy.md`, `src/autonomy-policy.mjs`): a required level 1 to 5 with no default anywhere, per-class overrides, standing rules that match one exact action and scope, a spend budget, and the design brief's action-class table; a missing policy denies every non-read (CAP-21, seed#11).
- Explicit starter policy origin with caller-verified reads inside an opened folder and an ask decision for every other action (CAP-21, seed#15).

### Changed

- Rule 3 of the run model and the run-engine paragraph state that a restart resumes from a receipt, not an intent, and that an intent with no receipt goes to the owner (CAP-12, seed#7).

### Fixed

- Ask before spending when the action currency is missing or malformed, addressing the autonomy policy review finding (CAP-21, seed#11).
