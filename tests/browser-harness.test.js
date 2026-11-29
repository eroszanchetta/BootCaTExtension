import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stat } from 'node:fs/promises';
import { createRequire } from 'node:module';
const { withTemporaryDirectory, withBrowserPages, runScenarios } = createRequire(import.meta.url)('../scripts/browser/harness.cjs');

test('browser harness removes temporary files when a scenario fails', async () => {
  let directory;
  await assert.rejects(withTemporaryDirectory('bootcat-harness-', async path => {
    directory = path;
    assert.equal((await stat(path)).isDirectory(), true);
    throw new Error('Scenario failed');
  }), /Scenario failed/);
  await assert.rejects(stat(directory), { code: 'ENOENT' });
});

test('browser harness closes launched browsers after partial setup or scenario failure', async () => {
  const closed = [];
  const engine = name => ({ launch: async () => ({
    newContext: async () => ({ newPage: async () => ({ goto: async () => {} }) }),
    close: async () => { closed.push(name); }
  }) });
  const broken = { launch: async () => { throw new Error('Launch failed'); } };
  await assert.rejects(withBrowserPages([engine('first'), broken], 'fixture', () => assert.fail('must not run')), /Launch failed/);
  assert.deepEqual(closed, ['first']);
  await assert.rejects(withBrowserPages([engine('second'), engine('third')], 'fixture', () => { throw new Error('Assertion failed'); }), /Assertion failed/);
  assert.deepEqual(closed, ['first', 'second', 'third']);
});

test('scenario names are validated before setup and failures identify the scenario', async () => {
  let runs = 0;
  const scenarios = [{ name: 'portable', run: () => { runs++; throw new Error('Missing file'); } }];
  await assert.rejects(runScenarios(scenarios, ['unknown']), /Unknown scenario: unknown/);
  assert.equal(runs, 0);
  await assert.rejects(runScenarios(scenarios), error => error.message === 'FAIL portable: Missing file' && error.cause.message === 'Missing file');
  assert.equal(runs, 1);
});
