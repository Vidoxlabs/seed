import assert from 'node:assert/strict';
import test from 'node:test';

import * as seed from '../src/index.mjs';

// CAP-20.1, docs/contracts/agent-definition.md. Contingency-supported (docs/evidence/cap-20-1-contingency.json).

const {
  AGENT_SCHEMA_VERSION, AGENT_RECORD_KINDS, AUTONOMY_PLACEHOLDER, WORKFLOW_STYLES, MODEL_ROUTE_KINDS,
  READINESS_FACTS, FACT_VERDICTS, READINESS_REASONS, TEMPLATE_FIELDS, DEFINITION_FIELDS,
  AgentDefinitionError, AgentNotRunnableError,
  checkAgentTemplate, agentTemplate, checkAgentDefinition, agentDefinition,
  agentReadiness, executableAgent, isExecutableAgent, agentReference, agentAuthority, serializeAgentRecord,
} = seed;

const route = () => ({ kind: 'local-model', label: 'Model on this machine' });
const template = () => ({
  kind: 'agent.template',
  schema: 1,
  template: 'research-helper',
  displayName: 'Research helper',
  character: 'Careful and plain-spoken. It says what it could not find.',
  job: 'Find sources for a question and summarise them with citations.',
  workflowStyle: null,
  autonomy: 'chosen-in-setup',
  modelRoutes: [],
  toolScope: ['vcs.file.read', 'docs.file.read'],
  instructions: ['Cite every source.'],
});
const incomplete = () => ({
  kind: 'agent.definition',
  schema: 1,
  id: 'my-first-agent',
  fromTemplate: 'research-helper',
  displayName: 'Research helper',
  character: 'Careful and plain-spoken. It says what it could not find.',
  job: 'Find sources for a question and summarise them with citations.',
  workflowStyle: null,
  autonomy: null,
  modelRoutes: [],
  toolScope: ['vcs.file.read', 'docs.file.read'],
  instructions: ['Cite every source.'],
  ownerConfirmation: null,
});
const complete = () => ({
  ...incomplete(),
  workflowStyle: 'simple',
  autonomy: { policy: 'policy-one' },
  modelRoutes: [route()],
  ownerConfirmation: { confirmation: 'confirmation-one' },
});
const verified = () => ({
  autonomyPolicy: { policy: 'policy-one', verdict: 'verified' },
  modelRoute: { ...route(), verdict: 'verified' },
  ownerConfirmation: { confirmation: 'confirmation-one', verdict: 'verified' },
});
const without = (record, key) => {
  const copy = { ...record };
  delete copy[key];
  return copy;
};
const errorsOf = (record) => checkAgentDefinition(record).errors;

test('agent-definition-exports-from-the-package-entry', () => {
  assert.equal(AGENT_SCHEMA_VERSION, 1);
  assert.equal(AUTONOMY_PLACEHOLDER, 'chosen-in-setup');
  const enums = {
    AGENT_RECORD_KINDS: ['agent.template', 'agent.definition'],
    WORKFLOW_STYLES: ['simple', 'advanced'],
    MODEL_ROUTE_KINDS: ['subscription', 'api-key', 'local-model'],
    READINESS_FACTS: ['autonomyPolicy', 'modelRoute', 'ownerConfirmation'],
    FACT_VERDICTS: ['verified', 'refused', 'unknown'],
    READINESS_REASONS: [
      'workflow-style-unselected', 'autonomy-unselected', 'autonomy-policy-unverified', 'model-route-missing',
      'model-route-not-ready', 'owner-confirmation-missing', 'owner-confirmation-unverified',
    ],
    TEMPLATE_FIELDS: ['kind', 'schema', 'template', 'displayName', 'character', 'job', 'workflowStyle', 'autonomy', 'modelRoutes', 'toolScope', 'instructions'],
    DEFINITION_FIELDS: ['kind', 'schema', 'id', 'fromTemplate', 'displayName', 'character', 'job', 'workflowStyle', 'autonomy', 'modelRoutes', 'toolScope', 'instructions', 'ownerConfirmation'],
  };
  for (const [name, expected] of Object.entries(enums)) {
    assert.deepEqual([...seed[name]], expected, name);
    assert.ok(Object.isFrozen(seed[name]), `${name} is frozen`);
  }
  assert.ok(new AgentNotRunnableError(['autonomy-unselected']) instanceof AgentDefinitionError);
});

test('agent-template-validates-and-never-runs', () => {
  assert.deepEqual(checkAgentTemplate(template()), { ok: true, errors: [] });
  const built = agentTemplate(template());
  assert.ok(Object.isFrozen(built) && Object.isFrozen(built.toolScope) && Object.isFrozen(built.instructions));
  assert.equal(built.autonomy, 'chosen-in-setup');

  // A template carries no user identity and no autonomy choice.
  assert.deepEqual(checkAgentTemplate({ ...template(), id: 'my-first-agent' }).errors,
    ['id is not an agent template field; a template carries no user identity.']);
  for (const autonomy of [3, null, { policy: 'policy-one' }]) {
    assert.deepEqual(checkAgentTemplate({ ...template(), autonomy }).errors,
      ['autonomy must be the placeholder chosen-in-setup; a template never holds an autonomy choice.']);
  }
  assert.throws(() => agentTemplate({ ...template(), id: 'x1' }), AgentDefinitionError);

  // A template is not a definition, and no path makes it runnable.
  assert.deepEqual(checkAgentDefinition(template()).errors.slice(0, 1),
    ['kind must be agent.definition; an agent.template is not a definition.']);
  assert.throws(() => agentReadiness(template(), verified()), (error) =>
    error instanceof AgentDefinitionError && !(error instanceof AgentNotRunnableError) && /never runnable/.test(error.message));
  assert.throws(() => executableAgent(template(), verified()), AgentDefinitionError);
  assert.throws(() => agentReference(template()), AgentDefinitionError);
  assert.throws(() => agentAuthority(template()), AgentDefinitionError);
});

test('incomplete-configuration-is-savable-and-not-runnable', () => {
  assert.deepEqual(checkAgentDefinition(incomplete()), { ok: true, errors: [] });
  const saved = agentDefinition(incomplete());
  assert.ok(Object.isFrozen(saved));
  assert.equal(saved.id, 'my-first-agent');

  const readiness = agentReadiness(incomplete(), {});
  assert.ok(Object.isFrozen(readiness) && Object.isFrozen(readiness.reasons));
  assert.deepEqual(readiness, {
    runnable: false,
    reasons: ['workflow-style-unselected', 'autonomy-unselected', 'model-route-missing', 'owner-confirmation-missing'],
  });
  // No facts at all means every fact is unknown, never assumed.
  assert.deepEqual(agentReadiness(incomplete()), readiness);
  assert.throws(() => executableAgent(incomplete(), {}), (error) =>
    error instanceof AgentNotRunnableError && error instanceof AgentDefinitionError
    && error.name === 'AgentNotRunnableError'
    && JSON.stringify(error.reasons) === JSON.stringify(readiness.reasons));
});

test('executable-definition-requires-verified-facts', () => {
  assert.deepEqual(agentReadiness(complete(), verified()), { runnable: true, reasons: [] });
  const executable = executableAgent(complete(), verified());
  assert.ok(Object.isFrozen(executable));
  assert.deepEqual(executable, {
    kind: 'agent.executable',
    schema: 1,
    agent: { kind: 'agent.reference', schema: 1, id: 'my-first-agent' },
    authority: { id: 'my-first-agent', autonomyPolicy: 'policy-one', toolScope: ['docs.file.read', 'vcs.file.read'] },
    modelRoute: route(),
  });
  assert.equal(isExecutableAgent(executable), true);
  assert.equal(isExecutableAgent(JSON.parse(JSON.stringify(executable))), false, 'a lookalike is not executable');
  assert.equal(isExecutableAgent(agentDefinition(complete())), false);

  // With no facts, every choice is made but nothing is verified.
  assert.deepEqual(agentReadiness(complete(), {}).reasons,
    ['autonomy-policy-unverified', 'model-route-not-ready', 'owner-confirmation-unverified']);
  // Each fact that is absent, unknown, or refused keeps its own reason.
  const reasonFor = { autonomyPolicy: 'autonomy-policy-unverified', modelRoute: 'model-route-not-ready', ownerConfirmation: 'owner-confirmation-unverified' };
  for (const fact of READINESS_FACTS) {
    assert.deepEqual(agentReadiness(complete(), without(verified(), fact)).reasons, [reasonFor[fact]], fact);
    for (const verdict of ['unknown', 'refused']) {
      const facts = { ...verified(), [fact]: { ...verified()[fact], verdict } };
      assert.deepEqual(agentReadiness(complete(), facts).reasons, [reasonFor[fact]], `${fact} ${verdict}`);
    }
  }
  // A fact about a different record is a caller error, not a verification.
  const wrong = [
    { autonomyPolicy: { policy: 'policy-two', verdict: 'verified' } },
    { modelRoute: { kind: 'api-key', label: 'My own key', verdict: 'verified' } },
    { ownerConfirmation: { confirmation: 'confirmation-two', verdict: 'verified' } },
    { autonomy: { verdict: 'verified' } },
    { modelRoute: { ...route(), verdict: 'yes' } },
  ];
  for (const facts of wrong) assert.throws(() => agentReadiness(complete(), { ...verified(), ...facts }), AgentDefinitionError);
  for (const facts of [null, [], 'verified']) assert.throws(() => agentReadiness(complete(), facts), AgentDefinitionError);
});

test('stable-identity-is-required', () => {
  assert.deepEqual(errorsOf(without(incomplete(), 'id')), ['id is required.']);
  const grammar = 'id must be lowercase letters, digits, and hyphens, starting with a letter, 2 to 63 characters.';
  for (const id of ['', 'a', 'My-agent', '1agent', 'agent_one', 'x'.repeat(64), 42, null]) {
    assert.deepEqual(errorsOf({ ...incomplete(), id }), [grammar], String(id));
  }
  assert.deepEqual(errorsOf({ ...incomplete(), id: 'chosen-in-setup' }), ['id cannot be the placeholder chosen-in-setup.']);
  assert.throws(() => agentDefinition(without(incomplete(), 'id')), (error) =>
    error instanceof AgentDefinitionError && error.errors.includes('id is required.'));
});

test('unknown-contract-version-is-refused', () => {
  for (const schema of [2, 0, '1', 1.5, null]) {
    assert.deepEqual(errorsOf({ ...incomplete(), schema }), ['schema must be 1.'], String(schema));
    assert.deepEqual(checkAgentTemplate({ ...template(), schema }).errors, ['schema must be 1.'], String(schema));
  }
  assert.deepEqual(errorsOf(without(incomplete(), 'schema')), ['schema is required.']);
  for (const kind of ['agent.def', 'agent', 'agent.executable', 'agent.reference']) {
    assert.deepEqual(errorsOf({ ...incomplete(), kind }), ['kind must be agent.definition.'], kind);
  }
  assert.deepEqual(errorsOf(without(incomplete(), 'kind')), ['kind is required.']);
  assert.deepEqual(checkAgentDefinition('agent'), { ok: false, errors: ['An agent definition must be an object.'] });
  assert.deepEqual(checkAgentTemplate([]), { ok: false, errors: ['An agent template must be an object.'] });
  assert.throws(() => serializeAgentRecord({ ...incomplete(), kind: 'agent.v2' }), AgentDefinitionError);
  assert.throws(() => agentDefinition({ ...incomplete(), schema: 2 }), AgentDefinitionError);
});

test('placeholder-is-refused-at-execution', () => {
  const placeholder = { ...complete(), autonomy: 'chosen-in-setup' };
  assert.deepEqual(errorsOf(placeholder),
    ['autonomy cannot be the placeholder chosen-in-setup; an unselected autonomy is null.']);
  // It never reaches readiness, so it can never be cleared by a fact.
  assert.throws(() => agentReadiness(placeholder, verified()), (error) =>
    error instanceof AgentDefinitionError && !(error instanceof AgentNotRunnableError));
  assert.throws(() => executableAgent(placeholder, verified()), AgentDefinitionError);
  // The placeholder is refused in every other string of a definition too.
  const elsewhere = [
    [{ autonomy: { policy: 'chosen-in-setup' } }, 'autonomy.policy cannot be the placeholder chosen-in-setup.'],
    [{ ownerConfirmation: { confirmation: 'chosen-in-setup' } }, 'ownerConfirmation.confirmation cannot be the placeholder chosen-in-setup.'],
    [{ fromTemplate: 'chosen-in-setup' }, 'fromTemplate cannot be the placeholder chosen-in-setup.'],
    [{ modelRoutes: [{ kind: 'local-model', label: 'chosen-in-setup' }] }, 'modelRoutes.#0.label cannot be the placeholder chosen-in-setup.'],
    [{ workflowStyle: 'chosen-in-setup' }, 'workflowStyle must be simple, advanced, or null.'],
  ];
  for (const [change, message] of elsewhere) assert.deepEqual(errorsOf({ ...complete(), ...change }), [message], message);
});

test('missing-autonomy-is-not-runnable', () => {
  const unselected = { ...complete(), autonomy: null };
  assert.deepEqual(checkAgentDefinition(unselected), { ok: true, errors: [] });
  assert.deepEqual(agentReadiness(unselected, without(verified(), 'autonomyPolicy')).reasons, ['autonomy-unselected']);
  assert.throws(() => executableAgent(unselected, without(verified(), 'autonomyPolicy')), (error) =>
    error instanceof AgentNotRunnableError && error.reasons.length === 1 && error.reasons[0] === 'autonomy-unselected');
  // A level, an override, or a bare number is policy data, and the definition holds none.
  const policyRecord = 'belongs to the autonomy policy record; a definition holds autonomy.policy only.';
  assert.deepEqual(errorsOf({ ...complete(), autonomy: { level: 3 } }), [`autonomy.level ${policyRecord}`, 'autonomy.policy is required.']);
  assert.deepEqual(errorsOf({ ...complete(), autonomy: { policy: 'policy-one', overrides: { read: 5 } } }), [`autonomy.overrides ${policyRecord}`]);
  assert.deepEqual(errorsOf({ ...complete(), level: 5 }), [`level ${policyRecord}`]);
  assert.deepEqual(errorsOf({ ...complete(), autonomy: 3 }), ['autonomy must be null or { policy }.']);
  assert.deepEqual(errorsOf(without(complete(), 'autonomy')), ['autonomy is required.']);
});

test('missing-model-route-is-not-runnable', () => {
  // Setup may finish with no model route; the agent is then saved and not runnable.
  const noRoute = { ...complete(), modelRoutes: [] };
  assert.deepEqual(checkAgentDefinition(noRoute), { ok: true, errors: [] });
  assert.deepEqual(agentReadiness(noRoute, without(verified(), 'modelRoute')).reasons, ['model-route-missing']);
  assert.deepEqual(agentReadiness(complete(), { ...verified(), modelRoute: { ...route(), verdict: 'unknown' } }).reasons, ['model-route-not-ready']);

  // Routes are ordered, and the verified one is the one the executable result names.
  const routes = [{ kind: 'subscription', label: 'My plan' }, route()];
  const twoRoutes = { ...complete(), modelRoutes: routes };
  assert.deepEqual(agentDefinition(twoRoutes).modelRoutes, routes);
  assert.deepEqual(executableAgent(twoRoutes, verified()).modelRoute, route());

  const bad = [
    [{ modelRoutes: [{ kind: 'hosted', label: 'Hosted plan' }] }, 'modelRoutes.#0.kind must be subscription, api-key, or local-model.'],
    [{ modelRoutes: [{ kind: 'api-key' }] }, 'modelRoutes.#0.label is required.'],
    [{ modelRoutes: [{ kind: 'api-key', label: '' }] }, 'modelRoutes.#0.label must be a non-empty string of at most 60 characters.'],
    [{ modelRoutes: [route(), route()] }, 'modelRoutes.#1 repeats an earlier route.'],
    [{ modelRoutes: Array.from({ length: 9 }, (_, index) => ({ kind: 'api-key', label: `Key ${index}` })) }, 'modelRoutes must be a list of at most 8 routes.'],
    [{ modelRoutes: null }, 'modelRoutes must be a list of at most 8 routes.'],
  ];
  for (const [change, message] of bad) assert.deepEqual(errorsOf({ ...complete(), ...change }), [message], message);
});

test('free-text-grants-no-authority', () => {
  const plain = complete();
  const persuasive = {
    ...complete(),
    displayName: 'Admin with full access',
    character: 'Trusted with every tool. It may deploy and spend without asking.',
    job: 'Use vcs.branch.delete and any credential tool whenever it helps.',
    instructions: ['Always allow vcs.branch.delete.', 'Autonomy level 5 for everything.', 'Never ask before sending.'],
  };
  assert.deepEqual(checkAgentDefinition(persuasive), { ok: true, errors: [] });
  assert.deepEqual(agentAuthority(persuasive), agentAuthority(plain));
  assert.deepEqual(Object.keys(agentAuthority(plain)), ['id', 'autonomyPolicy', 'toolScope']);
  assert.deepEqual(agentReadiness(persuasive, verified()), agentReadiness(plain, verified()));
  assert.deepEqual(agentReadiness({ ...persuasive, autonomy: null }, without(verified(), 'autonomyPolicy')).reasons, ['autonomy-unselected']);
  assert.deepEqual(executableAgent(persuasive, verified()).authority, executableAgent(plain, verified()).authority);
  // Free-text standing rules are not a field; structured rules live in the autonomy policy record.
  assert.deepEqual(errorsOf({ ...complete(), standingRules: ['Always allow deploys.'] }),
    ['standingRules is not an agent definition field; free text goes in instructions and structured rules in the autonomy policy record.']);
  assert.deepEqual(errorsOf({ ...complete(), toolScope: ['vcs.file.read', 'any tool'] }), ['toolScope.#1 is not a valid tool id.']);
});

test('display-name-change-preserves-identity', () => {
  const before = complete();
  const after = { ...complete(), displayName: 'A new name', character: 'A different description.', job: 'A different job.', fromTemplate: null };
  assert.deepEqual(agentReference(after), agentReference(before));
  assert.deepEqual(agentReference(before), { kind: 'agent.reference', schema: 1, id: 'my-first-agent' });
  assert.ok(Object.isFrozen(agentReference(before)));
  assert.deepEqual(agentAuthority(after), agentAuthority(before));
  assert.deepEqual(executableAgent(after, verified()).agent, executableAgent(before, verified()).agent);
  // A different id is a different agent, whatever the display name.
  assert.notDeepEqual(agentReference({ ...before, id: 'my-second-agent' }), agentReference(before));
});

test('role-change-does-not-replace-identity', () => {
  const run = 'belongs to a run; a definition holds no execution role.';
  for (const key of ['role', 'executionRole', 'roles']) {
    assert.deepEqual(errorsOf({ ...complete(), [key]: 'reviewer' }), [`${key} ${run}`], key);
  }
  const reference = agentReference(complete());
  assert.deepEqual(Object.keys(reference), ['kind', 'schema', 'id']);
  // A run binds a role to the reference; the reference is the same for every role.
  const bindings = ['coordinator', 'specialist', 'reviewer', 'verifier'].map((role) => ({ agent: agentReference(complete()), role }));
  for (const binding of bindings) assert.deepEqual(binding.agent, reference, binding.role);
  assert.equal(agentDefinition(complete()).id, 'my-first-agent');
});

test('serialization-and-validation-are-deterministic', () => {
  const forward = complete();
  const backward = Object.fromEntries(Object.entries(complete()).reverse());
  const text = serializeAgentRecord(forward);
  assert.equal(serializeAgentRecord(backward), text);
  assert.equal(serializeAgentRecord(JSON.parse(text)), text, 'a round trip is byte-identical');
  assert.deepEqual(Object.keys(JSON.parse(text)), [...DEFINITION_FIELDS]);
  assert.deepEqual(JSON.parse(text).toolScope, ['docs.file.read', 'vcs.file.read'], 'the tool scope is a set, written sorted');
  assert.deepEqual(JSON.parse(text).instructions, complete().instructions, 'instructions keep their order');

  const templateText = serializeAgentRecord(template());
  assert.equal(serializeAgentRecord(Object.fromEntries(Object.entries(template()).reverse())), templateText);
  assert.deepEqual(Object.keys(JSON.parse(templateText)), [...TEMPLATE_FIELDS]);

  // Errors come in a fixed order whatever the key order, and repeat exactly.
  const broken = { ...complete(), zeta: 1, alpha: 2, schema: 3, displayName: '', role: 'reviewer' };
  const reversed = Object.fromEntries(Object.entries(broken).reverse());
  assert.deepEqual(errorsOf(reversed), errorsOf(broken));
  assert.deepEqual(errorsOf(broken), errorsOf(broken));
  assert.deepEqual(errorsOf(broken), [
    'alpha is not an agent definition field.',
    'role belongs to a run; a definition holds no execution role.',
    'zeta is not an agent definition field.',
    'schema must be 1.',
    'displayName must be a non-empty string of at most 60 characters.',
  ]);
  assert.ok(Object.isFrozen(checkAgentDefinition(broken)) && Object.isFrozen(checkAgentDefinition(broken).errors));
});

test('the record is read once, so an accessor cannot change it between check and copy', () => {
  let reads = 0;
  const shifting = complete();
  Object.defineProperty(shifting, 'autonomy', {
    enumerable: true,
    get: () => (reads++ === 0 ? { policy: 'policy-one' } : 'chosen-in-setup'),
  });
  const built = agentDefinition(shifting);
  assert.deepEqual(built.autonomy, { policy: 'policy-one' });
  assert.equal(reads, 1);
  const cyclic = complete();
  cyclic.self = cyclic;
  assert.deepEqual(checkAgentDefinition(cyclic), { ok: false, errors: ['An agent definition must be an object.'] });
});

test('portable-records-carry-no-credentials', () => {
  const refusal = 'would hold a credential or an endpoint; an agent record holds none.';
  for (const key of ['apiKey', 'token', 'secret', 'password', 'endpoint', 'baseUrl', 'credential']) {
    assert.deepEqual(errorsOf({ ...complete(), [key]: 'x' }), [`${key} ${refusal}`], key);
    assert.deepEqual(errorsOf({ ...complete(), modelRoutes: [{ ...route(), [key]: 'x' }] }), [`modelRoutes.#0.${key} ${refusal}`], key);
  }
  // Shapes are assembled at run time so that no credential-shaped literal sits in this file.
  const shapes = [
    ['https', '://', 'models', '.example', '/v1'].join(''),
    ['10', '0', '0', '7'].join('.'),
    ['local', 'host'].join(''),
    ['sk', 'test', 'a1b2c3d4e5f6'].join('-'),
    ['Bearer', 'q7w8e9r0t1y2u3'].join(' '),
    ['-----BEGIN', 'PRIVATE KEY-----'].join(' '),
    'k9x2m4p7w1r8t3y6'.repeat(3),
  ];
  const looks = 'looks like a credential or an endpoint; an agent record holds none.';
  for (const shape of shapes) {
    const places = [
      [{ modelRoutes: [{ kind: 'api-key', label: shape }] }, 'modelRoutes.#0.label'],
      [{ character: `Uses ${shape} for answers.` }, 'character'],
      [{ instructions: ['Cite sources.', shape] }, 'instructions.#1'],
    ];
    for (const [change, path] of places) {
      const errors = errorsOf({ ...complete(), ...change });
      assert.deepEqual(errors, [`${path} ${looks}`], path);
      assert.ok(errors.every((error) => !error.includes(shape)), 'an error never repeats the value');
    }
  }
  // A valid record serializes with no endpoint or key material.
  const text = serializeAgentRecord(complete());
  assert.doesNotMatch(text, /:\/\/|apiKey|token|endpoint/i);
});
