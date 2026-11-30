# 0002 Explicit autonomy for starter agents

Status: `Proposed`

Date: `2026-11-29`

Capability: `CAP-21`

## Context

Starter agents can begin a chat before the person chooses an autonomy level. The policy
record must distinguish the starter limits from a level the person chose.

## Decision

Add the optional `origin: "starter"` field to `autonomy.policy`. It requires level 2,
empty overrides and standing rules, and a null spend budget. A read may proceed when the
caller verifies its target is inside a folder the person opened. The policy asks for every
write, command, external action, spend, or credential action. External execution remains
outside the starter's tool scope.

The caller replaces the starter policy when the person explicitly chooses a level.
Previously saved policies retain their meaning and serialization.

## Alternatives considered

- Chat without tools until the person chooses a level. This leaves the opened-folder
  read experience unavailable until personalization.
- Preset an ordinary level 2 policy. This would record the same policy as an explicit
  choice and would omit the starter-specific read scope requirement.

## Trade-offs

Callers must verify the folder scope before passing the read fact to Seed. They must
enforce tool scope independently of a request for approval. The record carries neither
folder paths nor credentials.

- [Autonomy policy contract](../contracts/autonomy-policy.md)
- [Capability and tests](../capabilities/CAP-21-autonomy-policy.md)
