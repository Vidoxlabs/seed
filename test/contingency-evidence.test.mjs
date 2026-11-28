import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

// Contingency evidence for CAP-20.1 (docs/adr/0001-contingency-evidence-for-the-first-agent-definition-slice.md).
const root = resolve(import.meta.dirname, '..');
const evidence = JSON.parse(readFileSync(resolve(root, 'docs/evidence/cap-20-1-contingency.json'), 'utf8'));
const KINDS = ['primary-source', 'accepted-decision', 'repository-contract', 'synthetic-experiment', 'decision-axis'];
const DISPOSITIONS = ['pending', 'accepted', 'revised', 'rejected'];
const REQUIRED = ['id', 'kind', 'claim', 'source', 'applies', 'integrity', 'alternatives', 'falsification', 'challenger', 'disposition', 'uncertainty'];
const text = (value) => typeof value === 'string' && value.trim().length > 0;
const list = (value) => Array.isArray(value) && value.length > 0 && value.every(text);

test('contingency-evidence-is-labelled-and-bounded', () => {
  assert.equal(evidence.version, 1);
  assert.equal(evidence.capability, 'CAP-20.1');
  assert.equal(evidence.label, 'contingency-supported');
  assert.ok(existsSync(resolve(root, evidence.procedure)), 'the procedure ADR exists');
  assert.match(evidence.expires, /2026-12-27/);
  assert.ok(evidence.researchAttempt.runs.length > 0, 'the normal research route was attempted first');
  for (const run of evidence.researchAttempt.runs) assert.ok(text(run.command) && list(run.output), run.command);
});

test('contingency-records-are-complete', () => {
  const ids = evidence.records.map((record) => record.id);
  assert.deepEqual(ids, [...ids].sort(), 'records are in id order');
  assert.equal(new Set(ids).size, ids.length, 'ids are unique');
  for (const record of evidence.records) {
    for (const key of REQUIRED) assert.ok(Object.hasOwn(record, key), `${record.id} has ${key}`);
    assert.match(record.id, /^CE-\d{4}$/);
    assert.ok(KINDS.includes(record.kind), record.id);
    assert.ok(text(record.claim) && text(record.uncertainty), record.id);
    assert.ok(text(record.source.title) && text(record.source.locator), record.id);
    assert.match(record.source.inspected, /^\d{4}-\d{2}-\d{2}$/, record.id);
    assert.ok(list(record.applies) && list(record.alternatives) && list(record.falsification), record.id);
    assert.ok(text(record.challenger) && DISPOSITIONS.includes(record.disposition), record.id);
    const { integrity } = record;
    if (integrity.sha256 !== undefined) {
      assert.match(integrity.sha256, /^[a-f0-9]{32} [a-f0-9]{32}$/, `${record.id} content hash`);
    } else {
      assert.match(integrity.commit, /^[a-f0-9]{40}$/, `${record.id} commit`);
      assert.match(integrity.blob, /^[a-f0-9]{40}$/, `${record.id} blob`);
      assert.ok(text(integrity.path), record.id);
    }
    if (record.kind === 'decision-axis') assert.ok(text(record.accepted) && text(record.acceptanceCondition), record.id);
    if (record.kind === 'synthetic-experiment' || record.experiment) {
      assert.ok(list(record.experiment.inputs) && text(record.experiment.command) && list(record.experiment.result), record.id);
    }
  }
});

test('contingency-records-never-take-a-corpus-id', () => {
  const raw = readFileSync(resolve(root, 'docs/evidence/cap-20-1-contingency.json'), 'utf8');
  assert.doesNotMatch(raw, /\b(?:RS|AX|RQ)-\d+/);
});

test('contingency-falsification-tests-exist', () => {
  const names = new Set();
  for (const file of readdirSync(resolve(root, 'test')).filter((name) => name.endsWith('.test.mjs'))) {
    const source = readFileSync(resolve(root, 'test', file), 'utf8');
    for (const match of source.matchAll(/^test\('([^']+)'/gm)) names.add(match[1]);
  }
  for (const record of evidence.records) {
    const named = [...record.falsification, ...(record.holdingTests ?? [])].filter((name) => /^[a-z][a-z0-9 -]*$/.test(name));
    for (const name of named) assert.ok(names.has(name), `${record.id} names a test that exists: ${name}`);
  }
});
