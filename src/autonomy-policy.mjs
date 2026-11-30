/**
 * The autonomy policy record. Specified in docs/contracts/autonomy-policy.md (CAP-21.1).
 * A policy records the person's explicit level and authorization settings, or the fixed
 * starter limits before they choose. Nothing here reads a file, opens a connection, or
 * grants a tool: the caller parses and stores, and seed validates and decides.
 *
 * There is no default level. A record without a level is invalid, and a run without a
 * policy is denied every non-read action with a stated reason. The decision table is
 * section 2.3 of the public design brief: reads ask at level 1 and run from 2; reversible
 * writes ask through level 2 and run from 3; external or irreversible actions ask through
 * level 4 and run at 5 only under a standing rule; spending runs at 5 only within a set
 * budget; and credentials ask at every level, so no level and no override lowers that.
 */

import { parseToolId } from './tool-id.mjs';

export class AutonomyPolicyError extends Error {
  constructor(message, errors = []) {
    super(message);
    this.name = 'AutonomyPolicyError';
    this.errors = Object.freeze([...errors]);
  }
}

export const AUTONOMY_POLICY_KIND = 'autonomy.policy';
export const AUTONOMY_POLICY_SCHEMA_VERSION = 1;
const STARTER_LEVEL = 2;
/** The action classes the design brief's table names, least to most strict. */
export const AUTONOMY_CLASSES = Object.freeze(['read', 'write', 'external', 'spend', 'credential']);
/** Every level a person may choose. Nothing is preselected and nothing fills a gap. */
export const AUTONOMY_LEVEL_MIN = 1;
export const AUTONOMY_LEVEL_MAX = 5;
/** What decide returns for an action. */
export const AUTONOMY_DECISIONS = Object.freeze(['ask', 'auto', 'standing-rule', 'budget', 'deny']);
/** Record fields, in the order the constructor and the serializer write them. */
export const POLICY_FIELDS = Object.freeze([
  'kind', 'schema', 'id', 'origin', 'level', 'overrides', 'standingRules', 'spendBudget',
]);
/** Fields of one standing rule, in order. */
export const RULE_FIELDS = Object.freeze(['id', 'action', 'scope', 'note']);
/** Fields of the spend budget, in order. */
export const BUDGET_FIELDS = Object.freeze(['amount', 'currency']);

// The table itself: class -> level -> decision. Credentials ask at every level, so the
// credential row holds 'ask' under every level and no override can change it.
export const DECISION_TABLE = Object.freeze({
  read: Object.freeze({ 1: 'ask', 2: 'auto', 3: 'auto', 4: 'auto', 5: 'auto' }),
  write: Object.freeze({ 1: 'ask', 2: 'ask', 3: 'auto', 4: 'auto', 5: 'auto' }),
  external: Object.freeze({ 1: 'ask', 2: 'ask', 3: 'ask', 4: 'ask', 5: 'standing-rule' }),
  spend: Object.freeze({ 1: 'ask', 2: 'ask', 3: 'ask', 4: 'ask', 5: 'budget' }),
  credential: Object.freeze({ 1: 'ask', 2: 'ask', 3: 'ask', 4: 'ask', 5: 'ask' }),
});

const ID = /^[a-z][a-z0-9-]{1,62}$/;
const ID_RULE = 'must be lowercase letters, digits, and hyphens, starting with a letter, 2 to 63 characters.';
const LIMITS = { scope: 200, note: 200, rules: 32, amount: 1_000_000_000 };
const isLevel = (value) => Number.isInteger(value) && value >= AUTONOMY_LEVEL_MIN && value <= AUTONOMY_LEVEL_MAX;
const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isCurrencyCode = (value) => typeof value === 'string' && /^[A-Z]{3}$/.test(value);

// The same shapes that mean a key, a token, or an endpoint in the agent-definition
// contract. The two lists can drift. Reconcile them when either changes.
const CREDENTIAL_SHAPES = [
  /[a-z][a-z0-9+.-]*:\/\//i,
  /(?<![\d.])\d{1,3}(?:\.\d{1,3}){3}(?![\d.])/,
  /\blocalhost\b/i,
  /\b[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|net|org|io|dev|ai|app|cloud|local|internal|lan)\b/i,
  /\b(?:sk|pk|rk)-[A-Za-z0-9_-]{8,}/,
  /\bbearer\s+\S{8,}/i,
  /-----BEGIN [A-Z ]*KEY-----/,
  /(?=[A-Za-z0-9_+=]*[A-Za-z])(?=[A-Za-z0-9_+=]*\d)[A-Za-z0-9_+=]{32,}/,
];
const looksLikeCredential = (value) => CREDENTIAL_SHAPES.some((shape) => shape.test(value));

// One read of the caller's value, as plain data, so the check and the copy see the same
// record even when a property is an accessor.
function snapshot(value) {
  try {
    const text = JSON.stringify(value);
    return text === undefined ? undefined : JSON.parse(text);
  } catch {
    return undefined;
  }
}

const CREDENTIAL_NAMES = /^(?:api-?key|key|token|secret|password|passphrase|credential|credentials|auth|authorization|bearer|endpoint|base-?url|url|uri|host|hostname|port|address)$/i;

function unknownField(path, key) {
  const name = path ? `${path}.${key}` : key;
  if (CREDENTIAL_NAMES.test(key)) return `${name} would hold a credential or an endpoint; a policy record holds none.`;
  if (AUTONOMY_CLASSES.includes(key)) return `${name} is a class override; the classes are ${AUTONOMY_CLASSES.join(', ')}.`;
  return `${name} is not an autonomy policy field.`;
}

function closedKeys(record, allowed, path, errors) {
  for (const key of Object.keys(record).sort()) {
    if (!allowed.includes(key)) errors.push(unknownField(path, key));
  }
}

function checkText(errors, path, value, max) {
  if (typeof value !== 'string' || value.trim().length === 0 || value.length > max) {
    errors.push(`${path} must be a non-empty string of at most ${max} characters.`);
  } else if (looksLikeCredential(value)) {
    errors.push(`${path} looks like a credential or an endpoint; a policy record holds none.`);
  }
}

function checkId(errors, path, value) {
  if (typeof value !== 'string' || !ID.test(value)) errors.push(`${path} ${ID_RULE}`);
  else if (looksLikeCredential(value)) errors.push(`${path} looks like a credential or an endpoint; a policy record holds none.`);
}

function checkStandingRules(errors, rules) {
  if (!Array.isArray(rules) || rules.length > LIMITS.rules) {
    errors.push(`standingRules must be a list of at most ${LIMITS.rules} rules.`);
    return;
  }
  const seenAction = new Set();
  rules.forEach((rule, index) => {
    const path = `standingRules.#${index}`;
    if (!isRecord(rule)) {
      errors.push(`${path} must be an object with id, action, and scope.`);
      return;
    }
    closedKeys(rule, RULE_FIELDS, path, errors);
    if (!Object.hasOwn(rule, 'id')) errors.push(`${path}.id is required.`);
    else checkId(errors, `${path}.id`, rule.id);
    if (!Object.hasOwn(rule, 'action')) errors.push(`${path}.action is required.`);
    else if (typeof rule.action !== 'string') errors.push(`${path}.action must be a tool id.`);
    else {
      try { parseToolId(rule.action); } catch { errors.push(`${path}.action is not a valid tool id.`); }
    }
    if (!Object.hasOwn(rule, 'scope')) errors.push(`${path}.scope is required.`);
    else checkText(errors, `${path}.scope`, rule.scope, LIMITS.scope);
    if (Object.hasOwn(rule, 'note')) checkText(errors, `${path}.note`, rule.note, LIMITS.note);
    const key = JSON.stringify([rule.action, rule.scope]);
    if (seenAction.has(key)) errors.push(`${path} repeats an earlier rule's action and scope.`);
    seenAction.add(key);
  });
}

function checkSpendBudget(errors, budget) {
  if (budget === null) return;
  if (!isRecord(budget)) {
    errors.push('spendBudget must be null or an object with amount and currency.');
    return;
  }
  closedKeys(budget, BUDGET_FIELDS, 'spendBudget', errors);
  if (!Object.hasOwn(budget, 'amount')) errors.push('spendBudget.amount is required.');
  else if (typeof budget.amount !== 'number' || !Number.isFinite(budget.amount) || budget.amount <= 0 || budget.amount > LIMITS.amount) {
    errors.push(`spendBudget.amount must be a positive number of at most ${LIMITS.amount}.`);
  }
  if (!Object.hasOwn(budget, 'currency')) errors.push('spendBudget.currency is required.');
  else if (!isCurrencyCode(budget.currency)) {
    errors.push('spendBudget.currency must be a three-letter code.');
  }
}

function checkPolicy(record, errors) {
  if (!isRecord(record)) {
    errors.push('An autonomy policy must be an object.');
    return false;
  }
  if (!Object.hasOwn(record, 'kind') || record.kind !== AUTONOMY_POLICY_KIND) {
    errors.push(`kind must be ${AUTONOMY_POLICY_KIND}.`);
    return false;
  }
  closedKeys(record, POLICY_FIELDS, '', errors);
  if (!Object.hasOwn(record, 'schema') || record.schema !== AUTONOMY_POLICY_SCHEMA_VERSION) {
    errors.push('schema must be 1.');
  }
  if (!Object.hasOwn(record, 'id')) errors.push('id is required.');
  else checkId(errors, 'id', record.id);
  const hasOrigin = Object.hasOwn(record, 'origin');
  const starter = hasOrigin && record.origin === 'starter';
  if (hasOrigin && !starter) errors.push('origin must be starter when present.');
  // Every policy supplies a level. The origin distinguishes the fixed starter policy.
  if (!Object.hasOwn(record, 'level')) errors.push('level is required. A person chooses 1 to 5; nothing is preselected.');
  else if (!isLevel(record.level)) errors.push(`level must be an integer from ${AUTONOMY_LEVEL_MIN} to ${AUTONOMY_LEVEL_MAX}.`);
  if (!Object.hasOwn(record, 'overrides')) errors.push('overrides is required; use an empty object when no class is overridden.');
  else if (!isRecord(record.overrides)) errors.push('overrides must be an object keyed by action class.');
  else {
    closedKeys(record.overrides, AUTONOMY_CLASSES, 'overrides', errors);
    for (const [key, value] of Object.entries(record.overrides)) {
      if (AUTONOMY_CLASSES.includes(key) && !isLevel(value)) {
        errors.push(`overrides.${key} must be an integer from ${AUTONOMY_LEVEL_MIN} to ${AUTONOMY_LEVEL_MAX}.`);
      }
    }
  }
  if (!Object.hasOwn(record, 'standingRules')) errors.push('standingRules is required; use an empty list when the person wrote none.');
  else checkStandingRules(errors, record.standingRules);
  if (!Object.hasOwn(record, 'spendBudget')) errors.push('spendBudget is required; use null when no budget is set.');
  else checkSpendBudget(errors, record.spendBudget);
  if (starter) {
    if (record.level !== STARTER_LEVEL) errors.push('a starter policy must have level 2.');
    if (isRecord(record.overrides) && Object.keys(record.overrides).length > 0) {
      errors.push('a starter policy must have empty overrides.');
    }
    if (Array.isArray(record.standingRules) && record.standingRules.length > 0) {
      errors.push('a starter policy must have no standing rules.');
    }
    if (record.spendBudget !== null) errors.push('a starter policy must have a null spend budget.');
  }
  return true;
}

/** Check an autonomy policy. Returns frozen { ok, errors }; errors name fields, never values. */
export function checkAutonomyPolicy(record) {
  const errors = [];
  checkPolicy(snapshot(record), errors);
  return Object.freeze({ ok: errors.length === 0, errors: Object.freeze(errors) });
}

/** Build a frozen canonical copy of a valid policy, or throw AutonomyPolicyError. */
export function autonomyPolicy(record) {
  const data = snapshot(record);
  const errors = [];
  if (!checkPolicy(data, errors)) throw new AutonomyPolicyError(errors.join(' '), errors);
  if (errors.length) throw new AutonomyPolicyError(errors.join(' '), errors);
  const copy = {
    kind: AUTONOMY_POLICY_KIND,
    schema: AUTONOMY_POLICY_SCHEMA_VERSION,
    id: data.id,
    ...(Object.hasOwn(data, 'origin') ? { origin: data.origin } : {}),
    level: data.level,
    overrides: Object.freeze(Object.fromEntries(
      AUTONOMY_CLASSES.filter((name) => Object.hasOwn(data.overrides, name)).map((name) => [name, data.overrides[name]])
    )),
    standingRules: Object.freeze(data.standingRules.map((rule) => Object.freeze(Object.fromEntries(
      RULE_FIELDS.filter((field) => Object.hasOwn(rule, field)).map((field) => [field, rule[field]])
    )))),
    spendBudget: data.spendBudget === null ? null : Object.freeze(Object.fromEntries(
      BUDGET_FIELDS.map((field) => [field, data.spendBudget[field]])
    )),
  };
  return Object.freeze(copy);
}

/** Canonical JSON for a valid policy: fixed field order. Equal records give equal bytes. */
export function serializeAutonomyPolicy(record) {
  return JSON.stringify(autonomyPolicy(record));
}

/** The strictest class an unknown or ambiguous action classifies upward to. */
const STRICTEST_CLASS = AUTONOMY_CLASSES[AUTONOMY_CLASSES.length - 1];

/**
 * Decide one action under a policy, per the design brief's action-class table.
 *
 * @param {unknown} policy the policy record (validated here; an invalid or missing policy
 *   fails closed)
 * @param {string} actionClass one of read, write, external, spend, credential; anything
 *   else classifies upward to the strictest class
 * @param {{ action?: string, scope?: string, amount?: number, currency?: string, insideOpenedFolder?: boolean }} [context]
 *   the exact action a standing rule matches: a tool id and its scope, and for spending,
 *   the amount and its three-letter uppercase currency code. For a starter read, the
 *   caller verifies that the target is inside a folder opened by the person.
 * @returns {{ decision: 'ask' | 'auto' | 'standing-rule' | 'budget' | 'deny', reason: string }}
 *   frozen. 'standing-rule' means a rule the person wrote covers this exact action and
 *   scope; 'budget' means the amount is within the budget in the same currency. 'deny'
 *   means either an unusable policy for a non-read or a starter read outside the folder.
 */
export function decide(policy, actionClass, context = {}) {
  const data = snapshot(policy);
  const errors = [];
  const usable = checkPolicy(data, errors) && errors.length === 0;
  if (!usable) {
    return Object.freeze({
      decision: actionClass === 'read' ? 'ask' : 'deny',
      reason: data === undefined || data === null ? 'autonomy-policy-missing' : 'autonomy-policy-invalid',
    });
  }
  const name = AUTONOMY_CLASSES.includes(actionClass) ? actionClass : STRICTEST_CLASS;
  const classified = name === actionClass ? null : 'unknown-action-class';
  if (Object.hasOwn(data, 'origin')) {
    if (name !== 'read') return Object.freeze({ decision: 'ask', reason: `starter-${classified ?? name}` });
    const opened = isRecord(context) && Object.hasOwn(context, 'insideOpenedFolder') && context.insideOpenedFolder === true;
    return Object.freeze(opened
      ? { decision: 'auto', reason: 'starter-read' }
      : { decision: 'deny', reason: 'starter-read-outside-opened-folder' });
  }
  const level = Object.hasOwn(data.overrides, name) ? data.overrides[name] : data.level;
  const base = DECISION_TABLE[name][level];
  const answer = { decision: base, reason: classified ?? `level-${level}-${name}` };
  if (base === 'standing-rule') {
    const action = typeof context.action === 'string' ? context.action : null;
    const scope = typeof context.scope === 'string' ? context.scope : null;
    const covered = action !== null && scope !== null &&
      data.standingRules.some((rule) => rule.action === action && rule.scope === scope);
    return Object.freeze({ decision: covered ? 'standing-rule' : 'ask', reason: covered ? 'standing-rule-covers' : (classified ?? 'no-standing-rule') });
  }
  if (base === 'budget') {
    if (data.spendBudget === null) {
      return Object.freeze({ decision: 'ask', reason: classified ?? 'no-budget-set' });
    }
    const amount = typeof context.amount === 'number' && Number.isFinite(context.amount) && context.amount > 0 ? context.amount : null;
    if (amount === null) return Object.freeze({ decision: 'ask', reason: classified ?? 'amount-unknown' });
    const currency = context.currency;
    if (!isCurrencyCode(currency)) {
      return Object.freeze({ decision: 'ask', reason: classified ?? 'currency-unknown' });
    }
    if (currency !== data.spendBudget.currency) {
      return Object.freeze({ decision: 'ask', reason: classified ?? 'currency-mismatch' });
    }
    return Object.freeze(amount <= data.spendBudget.amount
      ? { decision: 'budget', reason: classified ?? 'within-budget' }
      : { decision: 'ask', reason: classified ?? 'over-budget' });
  }
  return Object.freeze(answer);
}
