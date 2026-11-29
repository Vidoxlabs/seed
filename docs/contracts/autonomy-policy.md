# Contract: autonomy policy

Status: `implemented` in `src/autonomy-policy.mjs` (CAP-21.1), exercised by
`test/autonomy-policy.test.mjs`.

An autonomy policy records either the person's chosen level, overrides, standing rules, and
spend budget, or the limits a starter agent uses until the person chooses. An agent
definition references a policy by id
([agent-definition](agent-definition.md)); this record is the only place a level exists.
Nothing here reads a file, opens a connection, or grants a tool: the caller parses and
stores, and seed validates and decides.

```
checkAutonomyPolicy(record)   -> frozen { ok, errors }
autonomyPolicy(record)       -> frozen canonical copy, or throws AutonomyPolicyError
decide(policy, class, ctx?)  -> frozen { decision, reason }
serializeAutonomyPolicy(record) -> canonical JSON text
```

Enums are frozen: `AUTONOMY_CLASSES` (`read`, `write`, `external`, `spend`, `credential`),
`AUTONOMY_DECISIONS` (`ask`, `auto`, `standing-rule`, `budget`, `deny`), `POLICY_FIELDS`,
`RULE_FIELDS`, `BUDGET_FIELDS`, `DECISION_TABLE`. Levels run `1` to `5`; there is no
constant for a default level, because there is no default level.

## The record

The policy accepts only the fields below. Only `origin` is optional.

| Field | Holds |
| --- | --- |
| `kind` | `"autonomy.policy"` |
| `schema` | `1` |
| `id` | the id an agent definition references; lowercase letters, digits, hyphens, 2 to 63 |
| `origin` | `"starter"` for the fixed starter policy, or absent for a person's explicit choice |
| `level` | an explicit integer `1` to `5` for a person's choice, or exactly `2` for a starter policy |
| `overrides` | per-class levels, keyed `read`, `write`, `external`, `spend`, `credential`, each `1` to `5`; any key may be absent |
| `standingRules` | 0 to 32 rules, each `{ id, action, scope, note? }`: one exact action and scope |
| `spendBudget` | `null`, or `{ amount, currency }`: a positive amount and a three-letter uppercase code |

A standing rule's `action` passes the tool grammar in [tool-id.md](tool-id.md); `scope` and
the display-only `note` are 1 to 200 characters; a repeat of one action and scope is refused.
Every free string is checked for the shapes of a key, a token, or an endpoint, and a match
is refused without repeating the value. Field names that would hold a credential or an
endpoint are refused with a message saying so.

## The decision table

`decide(policy, actionClass, context)` reads the table from section 2.3 of the public design
brief. The class is one of `read`, `write`, `external`, `spend`, `credential`; anything else
classifies upward to the strictest class, `credential`, and the reason says so.

| Class | Level 1-2 | Level 3 | Level 4 | Level 5 |
| --- | --- | --- | --- | --- |
| Read | ask at 1, auto at 2 | auto | auto | auto |
| Reversible write | ask | auto | auto | auto |
| External or irreversible | ask | ask | ask | standing rule only |
| Spend | ask | ask | ask | within a set budget only |
| Credential | ask | ask | ask | ask |

The level for one class is its override when set, else the policy's level. Credentials ask
at every level, so a credential override may record a person's answer and can never lower
the ask: the table holds `ask` under every level for that class.

The return is a frozen `{ decision, reason }`:

- `ask`: the run must ask the person first.
- `auto`: the run may proceed.
- `standing-rule`: the person wrote a rule covering this exact action and scope, and it is
  still in the list. `context` carries `{ action, scope }`; the match is exact, the note is
  never read, and removing the rule by id ends the permission.
- `budget`: `context` carries `{ amount, currency }` and the amount is within the budget
  the person set, in the same currency. A missing or invalid amount asks with
  `amount-unknown`. A missing or invalid three-letter uppercase currency code asks with
  `currency-unknown`. A different valid code asks with `currency-mismatch`. No budget or
  an amount over the cap also asks.
- `deny`: no execution under the current policy. A missing policy asks before a read and denies
  every other class, with its reason (`autonomy-policy-missing`); an invalid record is the
  same, with `autonomy-policy-invalid`. A run without a policy never invents a level.

Standing rules are consulted only where the table names them (external, at an effective
level of 5) and the budget only where the table names it (spend, at an effective level of
5). A rule recorded under another level is stored and never read.

## Starter agents

A starter policy requires `origin: "starter"`, `level: 2`, empty overrides and standing
rules, and a null spend budget. The validator rejects attempts to customize those limits.

A read returns `auto` with reason `starter-read` only when the caller supplies
`{ insideOpenedFolder: true }`. The caller verifies that the person opened the folder and
that the target resolves inside it. Without that fact the decision is `deny` with reason
`starter-read-outside-opened-folder`. Every other action returns `ask` with a
`starter-<class>` reason, or `starter-unknown-action-class` for an unrecognized class.
These decisions give the caller a reason to show the person. The caller separately checks
which tools the agent may use and keeps external actions outside starter execution.

When the person explicitly chooses a level, the caller replaces the starter policy with
a policy that records the chosen level and omits `origin`.

## No default level

`level` is required by the validator, the error names the rule, and `decide` has no
fallback: an invalid or missing policy fails closed rather than guessing. The tests hold
all three: the missing-level error, the source's lack of a default constant, and the
fail-closed decisions.

## Serialization

`serializeAutonomyPolicy` validates and writes canonical JSON: fields in `POLICY_FIELDS`
order, overrides in class order, each rule in `RULE_FIELDS` order, the budget in
`BUDGET_FIELDS` order. Equal records give identical bytes whatever their key order, and a
parse and re-serialize is byte-identical. Records without `origin` keep their existing
canonical JSON.

## Downstream

- **bloom** reads the policy on every gated action and renders each question with the
  setting that caused it, in the product's words for the level. It recomputes decisions
  after a policy change; it never caches an executable state across one.
- **The agent definition** references this record; the definition's readiness wants the
  `autonomyPolicy` fact bound to the id this record carries.
- **The setup answers record** (later slice) writes this record from the person's answers,
  and the person changes it at `settings.autonomy.level` and `settings.autonomy.overrides`.

## Changes

- Unreleased: Add the explicit starter origin, its scoped read decision, and its
  non-read ask reasons (CAP-21, [ADR-0002](../adr/0002-explicit-starter-autonomy.md)).
- Unreleased: Require the spend action to supply a valid currency code before applying a
  budget (follow-up to CAP-21, seed#11).
- `0.12.0` adds `src/autonomy-policy.mjs` with `checkAutonomyPolicy`, `autonomyPolicy`,
  `decide`, `serializeAutonomyPolicy`, `AutonomyPolicyError`, and the frozen enums above
  (CAP-21, seed#11). Additive; no existing export changed.
