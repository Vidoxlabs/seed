# Seed evidence

This folder holds evidence records that a capability spec cites.

- `cap-20-1-contingency.json`: contingency evidence records (`CE-` ids) for `CAP-20.1`, the
  first agent-definition slice. They exist because the research corpus that `research_plan`
  reads was unavailable for this slice; the bounded procedure is
  [ADR-0001](../adr/0001-contingency-evidence-for-the-first-agent-definition-slice.md). They are
  not corpus records and never take a corpus id.

Each `CE-` record carries its claim, source and locator, the contract it applies to, integrity
(a commit and blob id, or a content hash written as two halves), alternatives, a falsification
test, an independent challenger, a review disposition, and its remaining uncertainty. The
author of a record does not challenge it. `test/contingency-evidence.test.mjs` checks the shape.

A record labelled `observed` in a capability spec still needs a dated run with its receipts
here, under the claim discipline in `AGENTS.md`.
