import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';

import * as seed from '../src/index.mjs';
import {
  AUTONOMY_CLASSES, AUTONOMY_DECISIONS, AUTONOMY_POLICY_KIND, AutonomyPolicyError,
  checkAutonomyPolicy, autonomyPolicy, decide, serializeAutonomyPolicy,
} from '../src/autonomy-policy.mjs';

const policy = (over = {}) => ({
  kind: 'autonomy.policy', schema: 1, id: 'policy-one', level: 3,
  overrides: {}, standingRules: [], spendBudget: null, ...over,
});

const levelPolicy = (level, over = {}) => policy({ level, ...over });

test('the package entry exports the autonomy policy surface', () => {
  for (const name of ['checkAutonomyPolicy', 'autonomyPolicy', 'decide', 'serializeAutonomyPolicy', 'AutonomyPolicyError']) {
    assert.equal(typeof seed[name], 'function', name);
  }
  assert.equal(AUTONOMY_POLICY_KIND, 'autonomy.policy');
  assert.deepEqual([...AUTONOMY_CLASSES], ['read', 'write', 'external', 'spend', 'credential']);
  assert.deepEqual([...AUTONOMY_DECISIONS], ['ask', 'auto', 'standing-rule', 'budget', 'deny']);
});

test('the record carries no default level anywhere', () => {
  const source = readFileSync(new URL('../src/autonomy-policy.mjs', import.meta.url), 'utf8');
  assert.ok(!/DEFAULT_LEVEL|defaultLevel|level \?\?/.test(source), 'no default level constant or fallback exists');
  // A record without a level is invalid, and the error names the rule, never a value.
  const without = policy();
  delete without.level;
  assert.deepEqual(checkAutonomyPolicy(without).errors,
    ['level is required. A person chooses 1 to 5; nothing is preselected.']);
  // An invalid policy fails closed: reads ask, everything else is denied with its reason.
  assert.deepEqual(decide(without, 'read'), { decision: 'ask', reason: 'autonomy-policy-invalid' });
  assert.deepEqual(decide(without, 'write'), { decision: 'deny', reason: 'autonomy-policy-invalid' });
});

test('starter origin round-trips without recording an owner choice', () => {
  const starter = levelPolicy(2, { origin: 'starter' });
  const text = serializeAutonomyPolicy(starter);
  assert.equal(JSON.parse(text).origin, 'starter');
  assert.equal(serializeAutonomyPolicy(JSON.parse(text)), text);
  assert.equal(Object.hasOwn(autonomyPolicy(levelPolicy(2)), 'origin'), false);
  assert.deepEqual(decide(levelPolicy(2), 'read'), { decision: 'auto', reason: 'level-2-read' });
});

test('starter origin rejects elevation and authorization records', () => {
  for (const change of [
    { origin: 'owner' },
    { level: 1 },
    { level: 3 },
    { overrides: { write: 3 } },
    { standingRules: [{ id: 'rule-one', action: 'mail.create', scope: 'status' }] },
    { spendBudget: { amount: 10, currency: 'USD' } },
  ]) {
    const starter = levelPolicy(2, { origin: 'starter', ...change });
    assert.equal(checkAutonomyPolicy(starter).ok, false);
    assert.deepEqual(decide(starter, 'write'), { decision: 'deny', reason: 'autonomy-policy-invalid' });
  }
});

test('starter reads require a caller-verified target in the opened folder', () => {
  const starter = levelPolicy(2, { origin: 'starter' });
  assert.deepEqual(decide(starter, 'read', { insideOpenedFolder: true }),
    { decision: 'auto', reason: 'starter-read' });
  for (const context of [undefined, null, {}, { insideOpenedFolder: false }, { insideOpenedFolder: 'true' },
    Object.create({ insideOpenedFolder: true })]) {
    assert.deepEqual(decide(starter, 'read', context),
      { decision: 'deny', reason: 'starter-read-outside-opened-folder' });
  }
});

test('starter decisions always ask for non-reads', () => {
  const starter = levelPolicy(2, { origin: 'starter' });
  const scope = { insideOpenedFolder: true, amount: 1, currency: 'USD' };
  for (const name of ['write', 'external', 'spend', 'credential']) {
    assert.deepEqual(decide(starter, name, scope), { decision: 'ask', reason: `starter-${name}` });
  }
  assert.deepEqual(decide(starter, 'command', scope), { decision: 'ask', reason: 'starter-unknown-action-class' });
});

test('the design brief table decides every level and class cell', () => {
  const expected = {
    //            L1          L2          L3          L4          L5
    read:       ['ask',      'auto',     'auto',     'auto',     'auto'],
    write:      ['ask',      'ask',      'auto',     'auto',     'auto'],
    external:   ['ask',      'ask',      'ask',      'ask',      'standing-rule'],
    spend:      ['ask',      'ask',      'ask',      'ask',      'budget'],
    credential: ['ask',      'ask',      'ask',      'ask',      'ask'],
  };
  const level5 = (over = {}) => levelPolicy(5, over);
  for (const [name, decisions] of Object.entries(expected)) {
    decisions.forEach((decision, index) => {
      const level = index + 1;
      const context = name === 'external'
        ? { action: 'mail.create', scope: 'list-status' }
        : name === 'spend' ? { amount: 1, currency: 'USD' } : {};
      // The level-5 cells need what the person set: a standing rule for external, a budget for spend.
      const policyForCell = name === 'external' && level === 5
        ? level5({ standingRules: [{ id: 'rule-cell', action: 'mail.create', scope: 'list-status' }] })
        : name === 'spend' && level === 5
          ? level5({ spendBudget: { amount: 10, currency: 'USD' } })
          : levelPolicy(level);
      assert.deepEqual(decide(policyForCell, name, context).decision, decision, `${name} at level ${level}`);
    });
  }
  // Level 5 with no matching standing rule and no set budget still asks.
  assert.deepEqual(decide(levelPolicy(5), 'external', { action: 'mail.create', scope: 'list-status' }),
    { decision: 'ask', reason: 'no-standing-rule' });
  assert.deepEqual(decide(levelPolicy(5), 'spend', { amount: 1, currency: 'USD' }),
    { decision: 'ask', reason: 'no-budget-set' });
});

test('a run without a policy is denied every non-read, with its reason', () => {
  assert.deepEqual(decide(null, 'read'), { decision: 'ask', reason: 'autonomy-policy-missing' });
  for (const name of ['write', 'external', 'spend', 'credential']) {
    assert.deepEqual(decide(undefined, name), { decision: 'deny', reason: 'autonomy-policy-missing' }, name);
  }
});

test('an unknown action class classifies upward, to the strictest class', () => {
  assert.deepEqual(decide(levelPolicy(5), 'teleport', {}), { decision: 'ask', reason: 'unknown-action-class' });
  assert.deepEqual(decide(levelPolicy(5), undefined, {}), { decision: 'ask', reason: 'unknown-action-class' });
});

test('a per-class override sets the level for that class only', () => {
  const overridden = levelPolicy(3, { overrides: { write: 1, read: 2 } });
  assert.deepEqual(decide(overridden, 'write').decision, 'ask', 'write uses level 1');
  assert.deepEqual(decide(overridden, 'read').decision, 'auto', 'read uses level 2');
  assert.deepEqual(decide(overridden, 'external').decision, 'ask', 'external keeps level 3');
  // A credential override is recorded but can never lower the ask: credentials ask at every level.
  assert.deepEqual(decide(levelPolicy(1, { overrides: { credential: 5 } }), 'credential'),
    { decision: 'ask', reason: 'level-5-credential' });
});

test('a standing rule covers one exact action and scope, and revocation ends it', () => {
  const withRule = levelPolicy(5, {
    standingRules: [{ id: 'rule-one', action: 'mail.create', scope: 'list-friday', note: 'The Friday summary' }],
  });
  assert.deepEqual(decide(withRule, 'external', { action: 'mail.create', scope: 'list-friday' }),
    { decision: 'standing-rule', reason: 'standing-rule-covers' });
  // The match is exact: another scope, another action, or no context does not covered.
  assert.deepEqual(decide(withRule, 'external', { action: 'mail.create', scope: 'list-monday' }).decision, 'ask');
  assert.deepEqual(decide(withRule, 'external', { action: 'docs.delete', scope: 'list-friday' }).decision, 'ask');
  assert.deepEqual(decide(withRule, 'external', {}).decision, 'ask');
  // The note is display-only: it never matches.
  assert.deepEqual(decide(withRule, 'external', { action: 'The Friday summary', scope: 'note' }).decision, 'ask');
  // Revoking the rule by removing it ends the permission.
  const revoked = autonomyPolicy({ ...withRule, standingRules: [] });
  assert.deepEqual(decide(revoked, 'external', { action: 'mail.create', scope: 'list-friday' }).decision, 'ask');
  // A standing rule never covers the credential class, at any level.
  assert.deepEqual(decide(levelPolicy(5, { overrides: { credential: 5 } }, {}), 'credential',
    { action: 'mail.create', scope: 'list-friday' }).decision, 'ask');
});

test('spending at level 5 runs only within the budget the person set', () => {
  const budgeted = levelPolicy(5, { spendBudget: { amount: 10, currency: 'USD' } });
  assert.deepEqual(decide(budgeted, 'spend', { amount: 3, currency: 'USD' }),
    { decision: 'budget', reason: 'within-budget' });
  assert.deepEqual(decide(budgeted, 'spend', { amount: 10, currency: 'USD' }).decision, 'budget');
  assert.deepEqual(decide(budgeted, 'spend', { amount: 11, currency: 'USD' }),
    { decision: 'ask', reason: 'over-budget' });
  assert.deepEqual(decide(budgeted, 'spend', { amount: 3, currency: 'EUR' }),
    { decision: 'ask', reason: 'currency-mismatch' });
  assert.deepEqual(decide(budgeted, 'spend', { currency: 'USD' }),
    { decision: 'ask', reason: 'amount-unknown' });
  assert.deepEqual(decide(budgeted, 'spend'),
    { decision: 'ask', reason: 'amount-unknown' });
  assert.deepEqual(decide(levelPolicy(5), 'spend', { amount: 3, currency: 'USD' }),
    { decision: 'ask', reason: 'no-budget-set' });
});

test('spend asks when the currency is missing', () => {
  const budgeted = levelPolicy(5, { spendBudget: { amount: 10, currency: 'USD' } });
  assert.deepEqual(decide(budgeted, 'spend', { amount: 3 }),
    { decision: 'ask', reason: 'currency-unknown' });
});

test('spend asks when the currency is not a string', () => {
  const budgeted = levelPolicy(5, { spendBudget: { amount: 10, currency: 'USD' } });
  for (const currency of [42, null]) {
    assert.deepEqual(decide(budgeted, 'spend', { amount: 3, currency }),
      { decision: 'ask', reason: 'currency-unknown' });
  }
});

test('spend asks when the currency is malformed', () => {
  const budgeted = levelPolicy(5, { spendBudget: { amount: 10, currency: 'USD' } });
  for (const currency of ['', 'usd', 'U5D', 'US', 'USD\n', ' USD']) {
    assert.deepEqual(decide(budgeted, 'spend', { amount: 3, currency }),
      { decision: 'ask', reason: 'currency-unknown' }, JSON.stringify(currency));
  }
});

test('the record is closed, and its errors name fields and never repeat values', () => {
  assert.deepEqual(checkAutonomyPolicy(policy()).errors, []);
  assert.equal(checkAutonomyPolicy(null).errors[0], 'An autonomy policy must be an object.');
  assert.deepEqual(checkAutonomyPolicy({ ...policy(), kind: 'agent.definition' }).errors,
    ['kind must be autonomy.policy.']);
  assert.deepEqual(checkAutonomyPolicy({ ...policy(), apiKey: 'nope' }).errors,
    ['apiKey would hold a credential or an endpoint; a policy record holds none.']);
  assert.deepEqual(checkAutonomyPolicy({ ...policy(), level: 0 }).errors,
    ['level must be an integer from 1 to 5.']);
  assert.deepEqual(checkAutonomyPolicy({ ...policy(), level: 6 }).errors,
    ['level must be an integer from 1 to 5.']);
  assert.deepEqual(checkAutonomyPolicy({ ...policy(), overrides: { writes: 2 } }).errors,
    ['overrides.writes is not an autonomy policy field.']);
  assert.deepEqual(checkAutonomyPolicy({ ...policy(), overrides: { write: 9 } }).errors,
    ['overrides.write must be an integer from 1 to 5.']);
  assert.deepEqual(checkAutonomyPolicy({ ...policy(), spendBudget: { amount: -1, currency: 'usd' } }).errors,
    ['spendBudget.amount must be a positive number of at most 1000000000.',
      'spendBudget.currency must be a three-letter code.']);
  // Credential shapes are refused in every free string, and the error names the field only.
  for (const change of [
    { id: 'sk-abcdefghijklmnop' },
    { standingRules: [{ id: 'rule-one', action: 'mail.create', scope: 'Bearer abcdefghijklmnop' }] },
    { standingRules: [{ id: 'rule-one', action: 'mail.create', scope: 'ok', note: 'token abcdefghijklmnopqrstuvwxyz12345678901234567890' }] },
  ]) {
    const errors = checkAutonomyPolicy({ ...policy(), ...change }).errors;
    assert.ok(errors.length >= 1, JSON.stringify(change));
    assert.ok(errors.every((error) => !error.includes('sk-') || error.startsWith('id')), 'the value never repeats');
  }
  assert.throws(() => autonomyPolicy({ ...policy(), level: 9 }), AutonomyPolicyError);
});

test('a standing rule record is exact and repeats are refused', () => {
  const rules = [
    { id: 'rule-one', action: 'mail.create', scope: 'list-friday' },
    { id: 'rule-two', action: 'mail.create', scope: 'list-friday' },
  ];
  assert.ok(checkAutonomyPolicy({ ...policy(), standingRules: rules }).errors.some((error) =>
    error.includes('repeats an earlier rule')));
  assert.ok(checkAutonomyPolicy({ ...policy(), standingRules: [{ id: 'rule-one', action: 'not a tool id', scope: 'x1' }] })
    .errors.some((error) => error.includes('is not a valid tool id')));
  assert.ok(checkAutonomyPolicy({ ...policy(), standingRules: [{ action: 'mail.create', scope: 'list-friday' }] })
    .errors.some((error) => error.includes('standingRules.#0.id is required')));
});

test('the canonical copy is frozen and serialization is deterministic', () => {
  const built = autonomyPolicy({
    ...policy({ level: 5, overrides: { read: 1 } }),
    standingRules: [{ scope: 'list-friday', action: 'mail.create', id: 'rule-one', note: 'Weekly' }],
    spendBudget: { currency: 'USD', amount: 10 },
  });
  assert.ok(Object.isFrozen(built) && Object.isFrozen(built.overrides) && Object.isFrozen(built.standingRules[0]));
  assert.equal(built.standingRules[0].id, 'rule-one');
  const text = serializeAutonomyPolicy(built);
  assert.equal(text, serializeAutonomyPolicy(JSON.parse(text)));
  assert.equal(text, JSON.stringify({
    kind: 'autonomy.policy', schema: 1, id: 'policy-one', level: 5,
    overrides: { read: 1 }, standingRules: [{ id: 'rule-one', action: 'mail.create', scope: 'list-friday', note: 'Weekly' }],
    spendBudget: { amount: 10, currency: 'USD' },
  }));
  // Overrides are written in class order, so key order cannot change the bytes.
  const flipped = autonomyPolicy({
    ...policy({ level: 5, overrides: { read: 1 } }),
    spendBudget: { amount: 10, currency: 'USD' },
    standingRules: [{ scope: 'list-friday', action: 'mail.create', id: 'rule-one', note: 'Weekly' }],
  });
  assert.equal(serializeAutonomyPolicy(flipped), text);
});
