/**
 * User-created agent templates and definitions. Specified in docs/contracts/agent-definition.md
 * (CAP-20.1). Nothing here reads a file, stores a record, generates an id, or grants a tool:
 * the caller parses and stores, and seed validates.
 */

import { parseToolId } from './tool-id.mjs';

export class AgentDefinitionError extends Error {
  constructor(message, errors = []) {
    super(message);
    this.name = 'AgentDefinitionError';
    this.errors = Object.freeze([...errors]);
  }
}

/** A valid definition that is not runnable. `reasons` are READINESS_REASONS codes. */
export class AgentNotRunnableError extends AgentDefinitionError {
  constructor(reasons) {
    super(`The agent is not runnable: ${reasons.join(', ')}.`);
    this.name = 'AgentNotRunnableError';
    this.reasons = Object.freeze([...reasons]);
  }
}

export const AGENT_SCHEMA_VERSION = 1;
export const AGENT_RECORD_KINDS = Object.freeze(['agent.template', 'agent.definition']);
/** The placeholder a template carries until a person chooses. Never valid in a definition. */
export const AUTONOMY_PLACEHOLDER = 'chosen-in-setup';
export const WORKFLOW_STYLES = Object.freeze(['simple', 'advanced']);
export const MODEL_ROUTE_KINDS = Object.freeze(['subscription', 'api-key', 'local-model']);
export const READINESS_FACTS = Object.freeze(['autonomyPolicy', 'modelRoute', 'ownerConfirmation']);
export const FACT_VERDICTS = Object.freeze(['verified', 'refused', 'unknown']);
/** Every reason a valid definition is not runnable, in the order readiness reports them. */
export const READINESS_REASONS = Object.freeze([
  'workflow-style-unselected',
  'autonomy-unselected',
  'autonomy-policy-unverified',
  'model-route-missing',
  'model-route-not-ready',
  'owner-confirmation-missing',
  'owner-confirmation-unverified',
]);
/** Record fields, in the order the constructors and the serializer write them. */
export const TEMPLATE_FIELDS = Object.freeze([
  'kind', 'schema', 'template', 'displayName', 'character', 'job', 'workflowStyle', 'autonomy',
  'modelRoutes', 'toolScope', 'instructions',
]);
export const DEFINITION_FIELDS = Object.freeze([
  'kind', 'schema', 'id', 'fromTemplate', 'displayName', 'character', 'job', 'workflowStyle', 'autonomy',
  'modelRoutes', 'toolScope', 'instructions', 'ownerConfirmation',
]);

const ID = /^[a-z][a-z0-9-]{1,62}$/;
const ID_RULE = 'must be lowercase letters, digits, and hyphens, starting with a letter, 2 to 63 characters.';
const LIMITS = { displayName: 60, character: 400, job: 400, label: 60, instruction: 200, routes: 8, tools: 64, instructions: 32 };

// Shapes that mean a key, a token, or an endpoint. The value is never repeated in an error.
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
const CREDENTIAL_NAMES = /^(?:api-?key|key|token|secret|password|passphrase|credential|credentials|auth|authorization|bearer|endpoint|base-?url|url|uri|host|hostname|port|address)$/i;
const POLICY_NAMES = new Set(['level', 'overrides', 'standingRule']);
const ROLE_NAMES = new Set(['role', 'roles', 'executionRole', 'executionRoles']);

const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

// One read of the caller's value, as plain data, so the check and the copy see the same record
// even when a property is an accessor. A value that is not plain data has no snapshot.
function snapshot(value) {
  try {
    const text = JSON.stringify(value);
    return text === undefined ? undefined : JSON.parse(text);
  } catch {
    return undefined;
  }
}
const isText = (value, max) => typeof value === 'string' && value.trim().length > 0 && value.length <= max;
const looksLikeCredential = (value) => CREDENTIAL_SHAPES.some((shape) => shape.test(value));

function unknownField(path, key, noun) {
  const name = path ? `${path}.${key}` : key;
  if (CREDENTIAL_NAMES.test(key)) return `${name} would hold a credential or an endpoint; an agent record holds none.`;
  if (POLICY_NAMES.has(key)) return `${name} belongs to the autonomy policy record; a definition holds autonomy.policy only.`;
  if (ROLE_NAMES.has(key)) return `${name} belongs to a run; a definition holds no execution role.`;
  if (!path && key === 'standingRules') {
    return `standingRules is not ${noun} field; free text goes in instructions and structured rules in the autonomy policy record.`;
  }
  if (!path && key === 'id' && noun === 'an agent template') return 'id is not an agent template field; a template carries no user identity.';
  return `${name} is not ${noun} field.`;
}

function closedKeys(record, allowed, path, noun, errors) {
  for (const key of Object.keys(record).sort()) {
    if (!allowed.includes(key)) errors.push(unknownField(path, key, noun));
  }
}

// A free-form string: shape checks after the type check, one message per string.
function checkString(errors, path, value) {
  if (value === AUTONOMY_PLACEHOLDER) errors.push(`${path} cannot be the placeholder ${AUTONOMY_PLACEHOLDER}.`);
  else if (looksLikeCredential(value)) errors.push(`${path} looks like a credential or an endpoint; an agent record holds none.`);
}

function checkId(errors, path, value) {
  if (typeof value !== 'string' || !ID.test(value)) errors.push(`${path} ${ID_RULE}`);
  else checkString(errors, path, value);
}

function checkText(errors, path, value, max) {
  if (!isText(value, max)) errors.push(`${path} must be a non-empty string of at most ${max} characters.`);
  else checkString(errors, path, value);
}

function checkRef(errors, path, value, field) {
  if (value === null) return;
  if (!isRecord(value)) {
    errors.push(`${path} must be null or { ${field} }.`);
    return;
  }
  closedKeys(value, [field], path, `an ${path} reference`, errors);
  if (!Object.hasOwn(value, field)) errors.push(`${path}.${field} is required.`);
  else if (typeof value[field] !== 'string' || !ID.test(value[field])) errors.push(`${path}.${field} must be an id.`);
  else checkString(errors, `${path}.${field}`, value[field]);
}

function checkRoutes(errors, routes) {
  if (!Array.isArray(routes) || routes.length > LIMITS.routes) {
    errors.push(`modelRoutes must be a list of at most ${LIMITS.routes} routes.`);
    return;
  }
  const seen = new Set();
  routes.forEach((route, index) => {
    const path = `modelRoutes.#${index}`;
    if (!isRecord(route)) {
      errors.push(`${path} must be an object with kind and label.`);
      return;
    }
    closedKeys(route, ['kind', 'label'], path, 'a route', errors);
    if (!MODEL_ROUTE_KINDS.includes(route.kind)) errors.push(`${path}.kind must be subscription, api-key, or local-model.`);
    if (!Object.hasOwn(route, 'label')) errors.push(`${path}.label is required.`);
    else checkText(errors, `${path}.label`, route.label, LIMITS.label);
    const key = JSON.stringify([route.kind, route.label]);
    if (seen.has(key)) errors.push(`${path} repeats an earlier route.`);
    seen.add(key);
  });
}

function checkToolScope(errors, tools) {
  if (!Array.isArray(tools) || tools.length > LIMITS.tools) {
    errors.push(`toolScope must be a list of at most ${LIMITS.tools} tool ids.`);
    return;
  }
  const seen = new Set();
  tools.forEach((tool, index) => {
    try {
      parseToolId(tool);
    } catch {
      errors.push(`toolScope.#${index} is not a valid tool id.`);
      return;
    }
    if (seen.has(tool)) errors.push(`toolScope.#${index} repeats an earlier tool id.`);
    seen.add(tool);
  });
}

function checkInstructions(errors, instructions) {
  if (!Array.isArray(instructions) || instructions.length > LIMITS.instructions) {
    errors.push(`instructions must be a list of at most ${LIMITS.instructions} strings.`);
    return;
  }
  instructions.forEach((line, index) => checkText(errors, `instructions.#${index}`, line, LIMITS.instruction));
}

const sharedChecks = {
  schema: (errors, value) => { if (value !== AGENT_SCHEMA_VERSION) errors.push('schema must be 1.'); },
  displayName: (errors, value) => checkText(errors, 'displayName', value, LIMITS.displayName),
  character: (errors, value) => checkText(errors, 'character', value, LIMITS.character),
  job: (errors, value) => checkText(errors, 'job', value, LIMITS.job),
  workflowStyle: (errors, value) => {
    if (value !== null && !WORKFLOW_STYLES.includes(value)) errors.push('workflowStyle must be simple, advanced, or null.');
  },
  modelRoutes: checkRoutes,
  toolScope: checkToolScope,
  instructions: checkInstructions,
};

const templateChecks = {
  ...sharedChecks,
  template: (errors, value) => checkId(errors, 'template', value),
  autonomy: (errors, value) => {
    if (value !== AUTONOMY_PLACEHOLDER) {
      errors.push(`autonomy must be the placeholder ${AUTONOMY_PLACEHOLDER}; a template never holds an autonomy choice.`);
    }
  },
};

const definitionChecks = {
  ...sharedChecks,
  id: (errors, value) => checkId(errors, 'id', value),
  fromTemplate: (errors, value) => {
    if (value === null) return;
    if (typeof value !== 'string' || !ID.test(value)) errors.push('fromTemplate must be null or a template id.');
    else checkString(errors, 'fromTemplate', value);
  },
  autonomy: (errors, value) => {
    if (value === AUTONOMY_PLACEHOLDER) {
      errors.push(`autonomy cannot be the placeholder ${AUTONOMY_PLACEHOLDER}; an unselected autonomy is null.`);
    } else {
      checkRef(errors, 'autonomy', value, 'policy');
    }
  },
  ownerConfirmation: (errors, value) => checkRef(errors, 'ownerConfirmation', value, 'confirmation'),
};

function checkRecord(record, kind, fields, checks, noun) {
  const label = noun.replace(/^an /, 'An ');
  if (!isRecord(record)) return Object.freeze({ ok: false, errors: Object.freeze([`${label} must be an object.`]) });
  const errors = [];
  if (!Object.hasOwn(record, 'kind')) errors.push('kind is required.');
  else if (record.kind !== kind) {
    const other = AGENT_RECORD_KINDS.find((candidate) => candidate !== kind);
    errors.push(record.kind === other ? `kind must be ${kind}; an ${other} is not a ${kind.split('.')[1]}.` : `kind must be ${kind}.`);
  }
  // A record of another kind answers to another contract, so the check stops at its kind.
  if (errors.length) return Object.freeze({ ok: false, errors: Object.freeze(errors) });
  closedKeys(record, fields, '', noun, errors);
  for (const field of fields.slice(1)) {
    if (!Object.hasOwn(record, field)) errors.push(`${field} is required.`);
    else checks[field](errors, record[field]);
  }
  return Object.freeze({ ok: errors.length === 0, errors: Object.freeze(errors) });
}

/** Check an agent template. Returns frozen { ok, errors }; errors name fields, never values. */
export function checkAgentTemplate(record) {
  return checkRecord(snapshot(record), 'agent.template', TEMPLATE_FIELDS, templateChecks, 'an agent template');
}

/** Check an agent definition (savable, whether or not it is runnable). Returns frozen { ok, errors }. */
export function checkAgentDefinition(record) {
  return checkRecord(snapshot(record), 'agent.definition', DEFINITION_FIELDS, definitionChecks, 'an agent definition');
}

const copyRoute = (route) => Object.freeze({ kind: route.kind, label: route.label });
const copyRef = (value, field) => (value === null ? null : Object.freeze({ [field]: value[field] }));

function canonical(record, fields) {
  const copy = {};
  for (const field of fields) {
    const value = record[field];
    if (field === 'modelRoutes') copy[field] = Object.freeze(value.map(copyRoute));
    else if (field === 'toolScope') copy[field] = Object.freeze([...value].sort());
    else if (field === 'instructions') copy[field] = Object.freeze([...value]);
    else if (field === 'autonomy' && value !== AUTONOMY_PLACEHOLDER) copy[field] = copyRef(value, 'policy');
    else if (field === 'ownerConfirmation') copy[field] = copyRef(value, 'confirmation');
    else copy[field] = value;
  }
  return Object.freeze(copy);
}

/** Build a frozen canonical copy of a valid template, or throw AgentDefinitionError. */
export function agentTemplate(record) {
  const data = snapshot(record);
  const { ok, errors } = checkRecord(data, 'agent.template', TEMPLATE_FIELDS, templateChecks, 'an agent template');
  if (!ok) throw new AgentDefinitionError(errors.join(' '), errors);
  return canonical(data, TEMPLATE_FIELDS);
}

/** Build a frozen canonical copy of a valid definition, or throw AgentDefinitionError. */
export function agentDefinition(record) {
  const data = snapshot(record);
  if (isRecord(data) && data.kind === 'agent.template') {
    throw new AgentDefinitionError('An agent.template is never runnable; setup turns it into an agent.definition.',
      ['kind must be agent.definition; an agent.template is not a definition.']);
  }
  const { ok, errors } = checkRecord(data, 'agent.definition', DEFINITION_FIELDS, definitionChecks, 'an agent definition');
  if (!ok) throw new AgentDefinitionError(errors.join(' '), errors);
  return canonical(data, DEFINITION_FIELDS);
}

const FACT_FIELDS = {
  autonomyPolicy: ['policy', 'verdict'],
  modelRoute: ['kind', 'label', 'verdict'],
  ownerConfirmation: ['confirmation', 'verdict'],
};

// Each fact must be about this definition's own record; a fact about another is a caller error.
function factAbout(definition, name, fact) {
  if (!isRecord(fact)) throw new AgentDefinitionError(`the ${name} fact must be an object.`);
  for (const key of Object.keys(fact)) {
    if (!FACT_FIELDS[name].includes(key)) throw new AgentDefinitionError(`${key} is not a field of the ${name} fact.`);
  }
  if (!FACT_VERDICTS.includes(fact.verdict)) throw new AgentDefinitionError(`the ${name} fact verdict must be verified, refused, or unknown.`);
  const matches = {
    autonomyPolicy: () => definition.autonomy !== null && fact.policy === definition.autonomy.policy,
    modelRoute: () => definition.modelRoutes.some((route) => route.kind === fact.kind && route.label === fact.label),
    ownerConfirmation: () => definition.ownerConfirmation !== null && fact.confirmation === definition.ownerConfirmation.confirmation,
  };
  if (!matches[name]()) throw new AgentDefinitionError(`the ${name} fact is about a record this definition does not reference.`);
  return fact.verdict === 'verified';
}

function assess(record, supplied) {
  const definition = agentDefinition(record);
  const facts = snapshot(supplied);
  if (!isRecord(facts)) throw new AgentDefinitionError('readiness facts must be an object.');
  for (const key of Object.keys(facts)) {
    if (!READINESS_FACTS.includes(key)) throw new AgentDefinitionError(`${key} is not a readiness fact.`);
  }
  const verified = {};
  for (const name of READINESS_FACTS) {
    verified[name] = facts[name] === undefined ? false : factAbout(definition, name, facts[name]);
  }
  const reasons = [];
  if (definition.workflowStyle === null) reasons.push('workflow-style-unselected');
  if (definition.autonomy === null) reasons.push('autonomy-unselected');
  else if (!verified.autonomyPolicy) reasons.push('autonomy-policy-unverified');
  if (definition.modelRoutes.length === 0) reasons.push('model-route-missing');
  else if (!verified.modelRoute) reasons.push('model-route-not-ready');
  if (definition.ownerConfirmation === null) reasons.push('owner-confirmation-missing');
  else if (!verified.ownerConfirmation) reasons.push('owner-confirmation-unverified');
  const route = verified.modelRoute
    ? definition.modelRoutes.find((candidate) => candidate.kind === facts.modelRoute.kind && candidate.label === facts.modelRoute.label)
    : null;
  return { definition, reasons, route };
}

/**
 * Readiness of a valid definition. `facts` come from the records that own them (the autonomy
 * policy, model route readiness, and the owner's confirmation); an absent fact is unknown.
 * Returns frozen { runnable, reasons }. Throws AgentDefinitionError for an invalid record, a
 * template, or a malformed fact.
 */
export function agentReadiness(record, facts = {}) {
  const { reasons } = assess(record, facts);
  return Object.freeze({ runnable: reasons.length === 0, reasons: Object.freeze(reasons) });
}

const executables = new WeakSet();

/** The narrow reference other records use to name an agent: its identity and nothing else. */
export function agentReference(record) {
  const { id } = agentDefinition(record);
  return Object.freeze({ kind: 'agent.reference', schema: AGENT_SCHEMA_VERSION, id });
}

/** The only fields a run may read for authority. Free text is never among them. */
export function agentAuthority(record) {
  const definition = agentDefinition(record);
  return Object.freeze({
    id: definition.id,
    autonomyPolicy: definition.autonomy === null ? null : definition.autonomy.policy,
    toolScope: definition.toolScope,
  });
}

/**
 * The executable state of a definition, computed for a run and never stored. Throws
 * AgentNotRunnableError naming every reason when the definition is not runnable.
 */
export function executableAgent(record, facts = {}) {
  const { definition, reasons, route } = assess(record, facts);
  if (reasons.length) throw new AgentNotRunnableError(reasons);
  const executable = Object.freeze({
    kind: 'agent.executable',
    schema: AGENT_SCHEMA_VERSION,
    agent: agentReference(definition),
    authority: agentAuthority(definition),
    modelRoute: route,
  });
  executables.add(executable);
  return executable;
}

/** True only for a result of executableAgent in this process; a copy or a lookalike is not. */
export function isExecutableAgent(value) {
  return isRecord(value) && executables.has(value);
}

/** Canonical JSON for a valid template or definition: fixed field order, tool scope sorted. */
export function serializeAgentRecord(record) {
  if (isRecord(record) && record.kind === 'agent.template') return JSON.stringify(agentTemplate(record));
  if (isRecord(record) && record.kind === 'agent.definition') return JSON.stringify(agentDefinition(record));
  throw new AgentDefinitionError('Only an agent.template or an agent.definition serializes.');
}
