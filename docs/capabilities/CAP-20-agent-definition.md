# CAP-20: User-created agent definition

- ID: `CAP-20`
- Title: User-created agent definition
- Lead: `seed`
- Touches: `bloom`
- Horizon: `next`
- Milestone: `M3`
- CLI phase: none
- Status: `in-progress`
- Claim: `specified`
- Depends on: none
- Research: contingency-supported (see [ADR-0001](../adr/0001-contingency-evidence-for-the-first-agent-definition-slice.md))

## Why

A person creates their own agents in first-run setup, and every system has to read the same
record of what that person chose. Today no seed contract holds that record. Without one, each
consumer invents its own shape, and the easy shapes are the dangerous ones: an example template
that runs as if someone had chosen it, an autonomy level that appears because nothing was
picked, an agent whose identity is its display name or its job in a run, or a sentence of
persona text that a harness later reads as permission.

`CAP-20` gives seed one canonical, validated agent-definition contract that the other first
agent records build on.

## What it does

`CAP-20` adds two separate records and three validation states:

1. **Generic template** (`agent.template`): an example a person may start from. It carries no
   user identity and no autonomy choice; its autonomy slot holds only the placeholder
   `chosen-in-setup`. A template is never runnable, by any path.
2. **Incomplete user configuration** (`agent.definition` that is valid but not runnable): a
   person's own agent, with a stable identity, saved before every choice is made. It is
   savable and never silently runnable: readiness names each missing choice or unverified
   fact as a typed reason.
3. **Executable definition**: the same `agent.definition`, once every readiness reason is
   cleared by a verified fact from the record that owns it. Executability is computed for a
   run, never stored.

The rules the contract encodes:

- **Identity is the person's.** A definition's `id` is assigned when the agent is created and
  never derived from its display name, its template, or an execution role. Renaming an agent
  keeps its identity; the role an agent takes in a run is the run's, and is not a field of the
  definition.
- **Text never grants.** Display name, character, job, and free-form instructions are display
  data. None of them is read for authority, and the authority view of a definition is the same
  with or without them.
- **No implicit defaults.** Every field is present; an unmade choice is an explicit `null` or
  an empty list, and the validator fills nothing in. `chosen-in-setup` is refused anywhere in a
  definition, so a placeholder can never become executable authority.
- **Narrow downstream interfaces.** The definition references an autonomy policy by id and does
  not hold a level. Model routes hold a route kind and a label only. Readiness takes verified
  facts from the records that own them; seed never infers one.
- **No credentials.** The records are portable: closed fields only, and any string shaped like
  a key, a token, or an endpoint is refused.

## Contract touchpoints

- `seed`: `docs/contracts/agent-definition.md` (the records, validation states, readiness
  reasons, and the reference and authority views), implemented in `src/agent-definition.mjs`.
- `seed`: `docs/contracts/tool-id.md` (each `toolScope` entry passes the tool grammar; the scope
  is a ceiling, and admission per objective still decides).
- `bloom`: reads agent definitions through seed and refuses to start an agent that is not
  runnable, showing the typed reasons.

Relationship to the first agent lifecycle in the `vivarium` umbrella repository
(`docs/roadmap/system-work.md`, seed slices S1 to S5):

| Lifecycle slice | Record | Relationship to `CAP-20` |
| --- | --- | --- |
| S1 | `agent.definition` | This capability. `CAP-20.1` is S1. |
| S2 | `setup.answers` | Turns a template and the person's answers into a definition, and supplies the owner confirmation fact. Not part of `CAP-20`. |
| S3 | `autonomy.policy` | Owns the level, the per-class overrides and structured standing rules. The definition holds only `autonomy.policy`, a policy id. Not part of `CAP-20`. |
| S4 | model route kinds | Owns route readiness. The definition holds the ordered `{ kind, label }` list; S4 supplies the model route fact. Not part of `CAP-20`. |
| S5 | question record | References an agent through `agentReference`. Not part of `CAP-20`. |

Sources the contract follows: the umbrella's first-run setup and model access product specs,
its ADR-0002 (internal agents use the public setup), ADR-0003 (first-run setup and no default
autonomy), ADR-0004 (model access routes), and its draft agent schema
(`templates/agent-setup/agent.schema.json`), each at the revision recorded in the evidence
file. Execution roles, the autonomy policy, tool admission, and memory scope stay with their
owners: roles with bloom's assembly, the policy with S3, admission with `tool-id.md`, and
memory consent with `myosotis`.

## Tool IDs and events

### Tool IDs

None defined by this capability.

| Tool ID | Effect | Third-party egress | Owner gate | Summary |
| --- | --- | --- | --- | --- |

### Events

None defined by this capability.

| Event | Emitter | Payload summary |
| --- | --- | --- |

## Acceptance tests

1. `agent-template-validates-and-never-runs`: A generic template validates, carries no user identity, holds only the autonomy placeholder, and is refused by readiness and execution.
2. `incomplete-configuration-is-savable-and-not-runnable`: A definition with unmade choices validates and builds, and readiness lists every typed reason.
3. `executable-definition-requires-verified-facts`: A definition with every choice made becomes executable only with verified facts bound to its own policy, route, and confirmation.
4. `stable-identity-is-required`: A definition without a valid `id`, or with the placeholder as its `id`, is refused.
5. `unknown-contract-version-is-refused`: A record whose `kind` or `schema` is missing or unknown is refused.
6. `placeholder-is-refused-at-execution`: `chosen-in-setup` is refused anywhere in a definition, and nothing carrying it reaches execution.
7. `missing-autonomy-is-not-runnable`: A definition with no autonomy policy, or an unverified one, is not runnable with a typed reason, and a level in the definition is refused.
8. `missing-model-route-is-not-runnable`: A definition with no model route, or none verified ready, is not runnable with a typed reason.
9. `free-text-grants-no-authority`: Persona text and free-form instructions leave the authority view and readiness unchanged.
10. `display-name-change-preserves-identity`: Renaming an agent keeps its reference and its authority view.
11. `role-change-does-not-replace-identity`: An execution role is refused as a definition field, and the reference a run binds to a role is the same for every role.
12. `serialization-and-validation-are-deterministic`: Equal records serialize to identical bytes whatever their key order, and validation errors come in a fixed order.
13. `portable-records-carry-no-credentials`: Credential fields are refused, and key, token, and endpoint shapes are refused in every string without the value being repeated.

## Slices

- `CAP-20.1` (`seed`, milestone `M3`, status `landed`): Agent template and agent definition records, the three validation states, typed readiness reasons, and the reference and authority views in `seed`.
- `CAP-20.2` (`bloom`, milestone `M3`, status `proposed`): bloom reads agent definitions through seed and refuses to start an agent that is not runnable, showing the typed reasons.

## Non-goals

- Setup answers, the autonomy policy record, model route readiness, and the question record (lifecycle slices S2 to S5). `CAP-20` defines only the narrow references and readiness facts they plug into.
- Autonomy levels, per-class overrides, and structured standing rules. They belong to the autonomy policy record, and the definition holds no competing policy model.
- Execution roles. A role belongs to a run; the definition has no role field.
- Context routes, question delivery, memory scope, and packs. They are left out of `CAP-20.1` until their owning decisions and records exist.
- Reading files, storing definitions, generating identifiers, or calling any network service. The caller parses and stores; seed validates.

## Shared rules and conflicts

- **No default autonomy.** Nothing in `CAP-20` preselects or infers an autonomy level, a workflow style, or a model route (umbrella ADR-0003).
- **Route kinds and labels only.** A definition never holds a key, a token, or an endpoint (umbrella ADR-0004).
- **Generic templates.** Templates carry no personal names and no user identity (umbrella ADR-0002).
- **Conflict with the umbrella's draft schema.** The draft holds `autonomy.level` with overrides, free-text `standingRules`, `contextRoutes`, `questions`, `memoryScope`, and `packs` in one record, and its example tool grants `shell.run` and `test.run` fail seed's tool grammar. `CAP-20.1` keeps the level and structured rules in the policy record, renames free text to display-only `instructions`, and leaves the other fields to their owners. The umbrella aligns its templates to this contract in its own repository.
- **Research.** The research corpus `research_plan` reads is unavailable for this slice. `CAP-20.1` is contingency-supported under ADR-0001, which covers this slice only.

## Open owner decisions

- Whether the umbrella's draft agent schema is revised to this contract, and on what schedule. Recommendation: revise it in the umbrella repository when `CAP-20.1` lands, with the field mapping in `docs/contracts/agent-definition.md`.
- Whether ADR-0001 moves to `Accepted`, once the owner's approval of the bounded pathway is recorded under the hub's owner questions process.

## Evidence

- `CAP-20.1` is contingency-supported, not corpus-supported. The research route was attempted first and returned no evidence (`research verify` exit 1, `missing-registry`; `plan seed`, `queue`, and `for CAP-20.1` exit 2, "no corpus"); the output is in `docs/evidence/cap-20-1-contingency.json`, with thirteen `CE-` records under ADR-0001. Each record's independent challenge is pending.
- `CAP-20.1` is exercised by fifteen cases in `test/agent-definition.test.mjs`: one per acceptance test above and the export surface, committed failing (as `todo`) before `src/agent-definition.mjs` existed, plus a single-read check added with the implementation; and by four cases in `test/contingency-evidence.test.mjs` that hold the evidence records' shape and check that each named falsification test exists.

## Changes

- `2026-11-28`: Ship the agent template and agent definition contract and validator in seed 0.11.0, and mark `CAP-20.1` landed, contingency-supported (CAP-20, seed#10).
- `2026-11-28`: Record the bounded contingency evidence procedure (ADR-0001) and the `CE-` evidence records (CAP-20, seed#10).
- `2026-11-28`: Initial capability specification registered with `CAP-20.1` and `CAP-20.2` proposed (CAP-20, seed#10).
