# CAP-21: The autonomy policy record

- ID: `CAP-21`
- Title: The autonomy policy record
- Lead: `seed`
- Touches: `bloom`
- Horizon: `next`
- Milestone: `M3`
- CLI phase: none
- Status: `landed`
- Claim: `implemented`
- Depends on: [CAP-20](CAP-20-agent-definition.md) (`agent.definition` references the policy by id)
- Research: unavailable (no corpus; see Evidence)

## Why

The product rule is that a person chooses what their agent may do without asking, and
nothing is preselected (umbrella ADR-0003, first-run setup and no default autonomy). Until
this slice, no seed record held that choice. Without one, every consumer invents its own
rule, and the easy rules are the dangerous ones: a default level that appears because
nothing was picked, a standing rule made of prose a harness later reads as permission, or a
run that proceeds with no policy at all.

`CAP-21` gives seed one validated policy record and one decision function, so every surface
that gates an action reads the same table.

## What it does

- One closed record, `autonomy.policy`: a required level from 1 to 5, per-class overrides,
  standing rules that match one exact action and scope, and a spend budget. No default level
  exists in the schema, the code, or any fallback.
- A starter policy explicitly records its origin and fixes its level at 2 with empty
  overrides and standing rules and no budget. It allows a read only inside a folder the
  caller verifies the person opened. It asks for every other class.
- `decide(policy, actionClass, context)` returns `ask`, `auto`, `standing-rule`, `budget`,
  or `deny` per the design brief's action-class table: reads ask at level 1 and run from 2;
  reversible writes ask through level 2 and run from 3; external or irreversible actions ask
  through level 4 and run at 5 only under a standing rule; spending runs at 5 only within a
  set budget and with an explicit matching currency; and credentials ask at every level,
  so no override lowers that.
- An unknown or ambiguous action class classifies upward, to the strictest class.
- A missing or invalid policy denies every non-read and says why, in a typed reason; it
  never invents a level.
- Standing rules are records, not prose: one tool id and one scope, display-only note,
  repeat refusal, revocable by id.
- The record is portable: credential-shaped fields and values are refused, and errors name
  fields without repeating values.

## Contract touchpoints

- `seed`: `docs/contracts/autonomy-policy.md` (the record, the decision table, and the
  no-default rule), implemented in `src/autonomy-policy.mjs`.
- `seed`: `docs/contracts/agent-definition.md` (the definition references a policy by id
  and its readiness wants the `autonomyPolicy` fact bound to that id).
- `seed`: `docs/contracts/tool-id.md` (each standing rule's action passes the tool grammar).
- `bloom`: reads the policy on every gated action, renders each question with the setting
  that caused it in the product's words, and recomputes decisions after a policy change.

## Tool IDs and events

### Tool IDs

None defined by this capability.

| Tool ID | Effect | Third-party egress | Owner gate | Summary |
| --- | --- | --- | --- | --- |

### Events

None defined by this capability.

| Event | Emitter | Payload summary |
| --- | --- | --- | --- |

## Acceptance tests

In `test/autonomy-policy.test.mjs`:

- `the package entry exports the autonomy policy surface`
- `the record carries no default level anywhere`
- `starter origin round-trips without recording an owner choice`
- `starter origin rejects elevation and authorization records`
- `starter reads require a caller-verified target in the opened folder`
- `starter decisions always ask for non-reads`
- `the design brief table decides every level and class cell` (all 25 cells)
- `a run without a policy is denied every non-read, with its reason`
- `an unknown action class classifies upward, to the strictest class`
- `a per-class override sets the level for that class only`
- `a standing rule covers one exact action and scope, and revocation ends it`
- `spending at level 5 runs only within the budget the person set`
- `spend asks when the currency is missing`
- `spend asks when the currency is not a string`
- `spend asks when the currency is malformed`
- `the record is closed, and its errors name fields and never repeat values`
- `a standing rule record is exact and repeats are refused`
- `the canonical copy is frozen and serialization is deterministic`

## Slices

- `CAP-21.1` (`seed`, milestone `M3`, status `landed`): the autonomy policy record, its
  validator, the decision function over the design brief's table, and the no-default rule,
  including the explicit starter origin and read scope.

## Non-goals

- Rendering questions or naming levels in the product's words: `bloom`'s job.
- Storing policies, generating ids, or reading settings: the caller's job.
- The setup-answers record, the question record, and per-rule budgets and expiry: later
  slices, named in the roadmap.

## Shared rules and conflicts

- **No default autonomy.** `level` is required and nothing preselects or infers it (umbrella
  ADR-0003).
- **Credentials ask at every level.** The table holds `ask` under every level for the
  credential class; an override may record a person's answer and can never lower the ask.
- **Higher autonomy never widens access.** The policy decides when to ask; it grants no
  tool, adds no scope, and reads no text as permission.
- **Text never grants.** A standing rule matches one tool id and one scope; its note is
  display-only and is never read for matching.

## Open owner decisions

None. The table is the public design brief's section 2.3, confirmed with the product
decisions of 2026-11-25.

## Evidence

- Four tests cover starter serialization, escalation refusal, the folder check, and
  decisions for non-reads. Existing owner-policy tests still exercise all 25 table cells
  and unchanged canonical serialization.
- The spend currency tests exercise missing, non-string, and malformed codes. The budget
  test still covers matching and mismatched currencies, the amount check, and the cap.
- `npm test` green with the slice: 128 tests pass on this branch (117 on `main` before;
  +11, one per acceptance test above).
- The no-default rule is held three ways: the missing-`level` validation error, a source
  assertion that no default-level constant or fallback exists, and the fail-closed
  decisions without a policy.
- Research attempt: the corpora route returned no evidence (plan and queue, exit 2, no
  registered corpus). The slice is built against the recorded product decisions and the
  umbrella's published table; the corpus reconciliation stays open.

## Changes

- `2026-11-29`: Add the explicit starter origin and scoped read decisions
  (seed#15, [ADR-0002](../adr/0002-explicit-starter-autonomy.md)).
- `2026-11-29`: Ask before spending if the action lacks a valid currency code
  (follow-up to CAP-21, seed#11).
- `2026-11-28`: Ship the autonomy policy record, validator, and decision function in seed
  0.12.0, and mark `CAP-21.1` landed (CAP-21, seed#11).
- `2026-11-28`: Initial capability specification registered with `CAP-21.1` landed
  (CAP-21, seed#11).
