# Contract: agent definition

Status: `implemented` in `src/agent-definition.mjs` (CAP-20.1), exercised by
`test/agent-definition.test.mjs`. Contingency-supported: the decisions here trace to the
`CE-` records in `docs/evidence/cap-20-1-contingency.json` under
[ADR-0001](../adr/0001-contingency-evidence-for-the-first-agent-definition-slice.md), not to the
research corpus.

A person creates their own agents. This contract is the one record every system reads for
what that person chose. Seed validates; the caller parses, stores, and assigns identifiers.
Nothing here reads a file, opens a connection, or grants a tool.

```
checkAgentTemplate(record)            -> frozen { ok, errors }
agentTemplate(record)                 -> frozen canonical copy, or throws AgentDefinitionError
checkAgentDefinition(record)          -> frozen { ok, errors }
agentDefinition(record)               -> frozen canonical copy, or throws AgentDefinitionError
agentReadiness(definition, facts?)    -> frozen { runnable, reasons }
executableAgent(definition, facts?)   -> frozen executable, or throws AgentNotRunnableError
isExecutableAgent(value)              -> boolean
agentReference(definition)            -> frozen { kind: 'agent.reference', schema, id }
agentAuthority(definition)            -> frozen { id, autonomyPolicy, toolScope }
serializeAgentRecord(record)          -> canonical JSON text
```

Enums are frozen: `AGENT_RECORD_KINDS`, `WORKFLOW_STYLES`, `MODEL_ROUTE_KINDS`,
`READINESS_FACTS`, `FACT_VERDICTS`, `READINESS_REASONS`, `TEMPLATE_FIELDS`,
`DEFINITION_FIELDS`. `AGENT_SCHEMA_VERSION` is `1` and `AUTONOMY_PLACEHOLDER` is
`chosen-in-setup`.

## Records

Two record kinds, each closed: every listed field is required, and no other field is accepted.
An unmade choice is an explicit `null` or an empty list. The validator fills nothing in.

| Field | `agent.template` | `agent.definition` |
| --- | --- | --- |
| `kind` | `"agent.template"` | `"agent.definition"` |
| `schema` | `1` | `1` |
| `template` | the template's id | not a field |
| `id` | not a field: a template carries no user identity | the agent's stable identity |
| `fromTemplate` | not a field | `null`, or the id of the template it started from (provenance only) |
| `displayName` | 1 to 60 characters | 1 to 60 characters |
| `character` | 1 to 400 characters | 1 to 400 characters |
| `job` | 1 to 400 characters | 1 to 400 characters |
| `workflowStyle` | `simple`, `advanced`, or `null` (a suggestion) | `simple`, `advanced`, or `null` (unselected) |
| `autonomy` | exactly `"chosen-in-setup"` | `null` (unselected) or `{ policy }` |
| `modelRoutes` | 0 to 8 `{ kind, label }` | 0 to 8 `{ kind, label }`, ordered |
| `toolScope` | 0 to 64 tool ids | 0 to 64 tool ids |
| `instructions` | 0 to 32 strings of 1 to 200 characters | 0 to 32 strings of 1 to 200 characters |
| `ownerConfirmation` | not a field | `null` or `{ confirmation }` |

An id (`id`, `template`, `fromTemplate`, `autonomy.policy`, `ownerConfirmation.confirmation`) is
lowercase letters, digits, and hyphens, starting with a letter, 2 to 63 characters.

## Validation states

1. **Generic template.** `checkAgentTemplate` passes. A template is an example. Its autonomy is
   only the placeholder, and it is never runnable: `agentReadiness`, `executableAgent`,
   `agentReference`, and `agentAuthority` all refuse it. Turning a template into a definition
   is the setup answers record's job, not this module's.
2. **Incomplete user configuration.** `checkAgentDefinition` passes and `agentReadiness`
   reports `runnable: false` with its reasons. The record is savable as it is, and never
   silently runnable.
3. **Executable definition.** `agentReadiness` reports `runnable: true`, and `executableAgent`
   returns `{ kind: 'agent.executable', schema, agent, authority, modelRoute }`. The executable
   state is computed for a run and never stored: `isExecutableAgent` recognises only a result
   of `executableAgent` in the same process, so a copy, a parsed file, or a hand-built
   lookalike is not executable. Recompute it after any reload or policy change.

A record of the other kind is refused by its kind alone, and the check stops there.

Every function reads the caller's record once, as plain JSON data, and checks and copies that same snapshot, so an accessor cannot show the check one value and the copy another. A value that is not plain JSON data (a cycle, a `BigInt`) is refused as not an object.

## Identity

1. **The person's identity, not a role's.** `id` is assigned by the caller when the agent is
   created. It is never derived from the display name, the template, or an execution role,
   and seed never generates one.
2. **Renaming keeps identity.** `displayName`, `character`, `job`, and `fromTemplate` can change
   without changing `agentReference` or `agentAuthority`.
3. **A role belongs to a run.** `role`, `roles`, `executionRole`, and `executionRoles` are
   refused with a message saying so. A run binds a role to `agentReference(definition)`; the
   reference is the same for every role.
4. **The placeholder is never an identity.** `chosen-in-setup` is refused as any id.

## Autonomy

The definition references an autonomy policy; it does not hold one. `autonomy` is `null` until
the person chooses, then `{ policy }`, the id of the autonomy policy record that holds the
level, the per-class overrides, and structured standing rules. `level`, `overrides`, and
`standingRule`, at the top level or inside `autonomy`, are refused with a message naming the
policy record. `chosen-in-setup` is refused as the autonomy value and as the policy id, so a
placeholder can never become executable authority.

## Model routes

A route is a kind (`subscription`, `api-key`, `local-model`) and a label, and nothing else.
The list is ordered, and the order is kept. An empty list is valid: setup may finish without a
route, and the agent is then not runnable with `model-route-missing`. A repeated route is
refused.

## Tool scope

Each entry passes the tool grammar in [tool-id.md](tool-id.md), and a repeat is refused. The
scope is a ceiling: admission per objective (`allowedTools`) and the owner gate still decide
each call, and no autonomy level widens the scope. The scope is a set, so the constructors write
it sorted.

## Text never grants

`displayName`, `character`, `job`, and `instructions` are display data. None of them is read for
authority, readiness, or matching. `standingRules` is refused as a field: free text goes in
`instructions`, and a standing rule that permits anything is a structured record in the
autonomy policy.

## Authority view

`agentAuthority(definition)` returns `{ id, autonomyPolicy, toolScope }`: the only fields a run
may read for authority. It is the same for two definitions that differ only in text.

## Readiness

`agentReadiness(definition, facts)` takes facts from the records that own them. `facts` is an
object with any of:

| Fact | Shape | Supplied by |
| --- | --- | --- |
| `autonomyPolicy` | `{ policy, verdict }` | the autonomy policy record's own validation |
| `modelRoute` | `{ kind, label, verdict }` | model route readiness (one of the definition's routes) |
| `ownerConfirmation` | `{ confirmation, verdict }` | the setup answers record, when the person finishes review |

`verdict` is `verified`, `refused`, or `unknown`. An absent fact is unknown. A fact about a
record the definition does not reference, an unknown fact, or an unknown verdict throws
`AgentDefinitionError`: it is a caller error, not a verification. Seed infers no fact.

Reasons, in this order:

| Reason | When |
| --- | --- |
| `workflow-style-unselected` | `workflowStyle` is `null` |
| `autonomy-unselected` | `autonomy` is `null` |
| `autonomy-policy-unverified` | the policy fact is absent, `unknown`, or `refused` |
| `model-route-missing` | `modelRoutes` is empty |
| `model-route-not-ready` | the route fact is absent, `unknown`, or `refused` |
| `owner-confirmation-missing` | `ownerConfirmation` is `null` |
| `owner-confirmation-unverified` | the confirmation fact is absent, `unknown`, or `refused` |

`executableAgent` throws `AgentNotRunnableError` (a subclass of `AgentDefinitionError`) with
`reasons` when any reason applies. The executable result names the verified route as
`modelRoute`.

## No credentials

1. Field names that would hold a credential or an endpoint (`apiKey`, `token`, `secret`,
   `password`, `credential`, `endpoint`, `baseUrl`, `url`, `host`, `port`, and similar) are
   refused with a message saying so, at the top level and inside a route.
2. Every free-form string and id is checked for the shape of a URL, an IPv4 address, a
   loopback name, a host name, a vendor key prefix, a bearer value, a key block, or a long
   opaque run. A match is refused, and the error names the field without repeating the value.
3. Error text never repeats a supplied value.

## Serialization

`serializeAgentRecord` validates and writes canonical JSON: fields in `TEMPLATE_FIELDS` or
`DEFINITION_FIELDS` order, the tool scope sorted, routes and instructions in their own order.
Equal records give identical bytes whatever their key order, and a parse and re-serialize is
byte-identical. Validation errors come in a fixed order: unknown fields sorted by name, then
the fields in record order.

## Downstream integration

What later records must supply. None of them exists yet; until each does, no definition is
runnable outside tests.

- **Setup answers.** Builds a definition from a template and the person's answers: assigns `id`
  at creation, sets `fromTemplate`, never copies `chosen-in-setup`, leaves an unanswered choice
  `null`, and supplies the `ownerConfirmation` fact when the person finishes review.
- **Autonomy policy.** Owns levels, overrides, and structured standing rules, keyed by the
  policy id the definition references, and supplies the `autonomyPolicy` fact bound to that id.
  It never widens `toolScope`. The record now exists: [autonomy-policy](autonomy-policy.md).
- **Model routes.** Supplies the `modelRoute` fact for one of the definition's routes, by kind
  and label. Keys stay in the credential store, never in a record.
- **Question record.** Names the agent with `agentReference`.
- **Execution roles.** Bind a role to `agentReference` in the run, never in the definition.

## Mapping from the umbrella's draft agent schema

| Draft field | Here |
| --- | --- |
| `schema`, `id`, `displayName`, `character`, `job`, `workflowStyle` | same names; `workflowStyle` may be `null` |
| `autonomy.level`, `autonomy.overrides` | the autonomy policy record; the definition holds `autonomy.policy` |
| `modelRoutes[].kind`, `modelRoutes[].label` | same; `label` is required and `note` is not a field |
| `toolGrants` | `toolScope`, each id passing the tool grammar |
| `standingRules` | free text goes to `instructions`; structured rules to the autonomy policy |
| `contextRoutes`, `questions`, `memoryScope`, `packs` | not in `CAP-20.1`; left to their owning records |
| (none) | `kind`, `fromTemplate`, `ownerConfirmation` |

## Changes

- `0.11.0` adds `src/agent-definition.mjs` with `checkAgentTemplate`, `agentTemplate`,
  `checkAgentDefinition`, `agentDefinition`, `agentReadiness`, `executableAgent`,
  `isExecutableAgent`, `agentReference`, `agentAuthority`, `serializeAgentRecord`,
  `AgentDefinitionError`, `AgentNotRunnableError`, and the frozen enums above (CAP-20, seed#10).
  Additive; no existing export changed.
- `0.12.0` names the autonomy policy contract as the owner of the `autonomyPolicy` fact this
  record's readiness wants (CAP-21, seed#11). The definition's own surface is unchanged.
