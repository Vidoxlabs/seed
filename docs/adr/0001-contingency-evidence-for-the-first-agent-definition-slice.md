# 0001: Contingency evidence for the first agent-definition slice

Status: `Proposed`
Date: `2026-11-28`
Capability: `CAP-20`

## Context

This repository's working method requires research before planning a change to a module that
serves a capability: `research_plan` for this repository first, `research_queue` to avoid
re-raising a gap, and for a capability the plan calls `untouched`, `research_raise` and a stop.
It forbids planning such a slice on general knowledge.

For `CAP-20.1`, the first user-created agent-definition record, that route cannot run. On
2026-11-28 the research tool reported that the corpus it reads has no registry: `verify` failed
with `missing-registry`, and `plan seed`, `queue`, and the slice query each refused with "no
corpus (missing-registry); this is not an empty corpus". No claim, axis, or gap was returned,
so the research requirement is not satisfied, and a raise had no notebook to record into. The
exact output is in [the evidence file](../evidence/cap-20-1-contingency.json).

A query that returns nothing does not satisfy the requirement, and missing research is not
permission to proceed on general knowledge. The only alternative is an explicitly approved
pathway. The owner approved a bounded contingency pathway, for this slice only, in typed words
on 2026-11-27. That approval is recorded in the owner's decision record; it is not yet recorded
under the hub's owner questions process, so this record stays `Proposed` until it is.

## Decision

`CAP-20.1` may be planned and implemented on contingency evidence, under these bounds:

1. **Scope.** This slice only: the agent template and agent definition records, their
   validation states and readiness reasons, in this repository. No other slice or capability
   inherits this pathway. It does not extend to setup answers, the autonomy policy, model route
   readiness, the question record, any security fix, any autonomous execution, or any other
   repository.
2. **Eligible evidence.** Only these kinds count:
   - primary technical sources, actually inspected and cited by section;
   - accepted architecture decisions of the product, cited by revision;
   - repository contracts at an exact revision, with the file, the location, and the test that
     holds it;
   - reproducible synthetic experiments, with inputs, the command, and the result;
   - decision axes, with the accepted option, the rejected alternatives, and a falsifiable
     acceptance condition.
3. **Records.** Each item is a contingency evidence record with a `CE-` id, kept in
   `docs/evidence/cap-20-1-contingency.json`. A `CE-` id never uses or imitates a corpus id. Each
   record carries its claim, source and locator, the contract it applies to, integrity (a commit
   and blob id, or a content hash), alternatives, a falsification test, an independent
   challenger, a review disposition, and its remaining uncertainty. The author of a record never
   challenges it.
4. **Labels.** The plan, the pull request, and the capability spec say "contingency-supported".
   None of them says the research corpus returned evidence.
5. **Binding inputs.** Accepted product decisions and the owner's rulings are requirements, not
   options. Implementation choices made inside them are decision axes and are open to challenge.
6. **Expiry.** The pathway ends at the first of: `CAP-20.1` implemented and independently
   verified; authentic research applicable to this slice becoming available; or 2026-12-27.
7. **Reconciliation.** When applicable corpus research returns, every `CAP-20.1` decision is
   checked against it. Each conflict gets a documented follow-up in this repository; a `CE-`
   record is never renamed into a corpus record, and a mapping between them does not establish
   that they hold the same evidence.

## Consequences

- `CAP-20.1` can land as tested code while the corpus is unavailable, with every decision traced
  to a record a reviewer can check.
- Later slices still wait for normal research, or for their own approved pathway.
- The evidence file and its test keep the records' shape honest: a record without a challenger
  field, a falsification test, or an integrity value fails `npm test`.
- When research returns, the reconciliation may revise this slice. That cost is accepted.

## Alternatives

**Stop the slice until the corpus is restored.** The default under the research rule. Not
selected because the owner approved this bounded pathway; it remains the rule for every other
slice.

**Plan on general knowledge.** Rejected. It is the outcome the research rule exists to prevent.

**Mint new corpus-style records for the slice.** Rejected. A record that looks like corpus
research would misstate where the evidence came from.

## Links

- Capability: [CAP-20](../capabilities/CAP-20-agent-definition.md)
- Evidence: [cap-20-1-contingency.json](../evidence/cap-20-1-contingency.json)
- Research rule: `AGENTS.md`, "Research corpora"
- Owner decision anchor: none yet in the hub ledger; the owner's approval is dated 2026-11-27.
