import { test } from 'node:test';
import assert from 'node:assert/strict';
import { IDBFactory } from 'fake-indexeddb';
import { checkLanguage, hasLanguageWarning, languageMessage, validateLanguage, supportedLanguages } from '../src/language-detection.js';
import { francDetector } from '../src/language-detectors/franc.js';
import { data } from '../src/vendor/franc/data.js';
import { expressions } from '../src/vendor/franc/expressions.js';
import { workspace, extracted, waitFor } from './helpers/workspace.js';
import * as storage from '../src/project-store.js';
import { savePage } from '../src/page-store.js';

export const english = 'Renewable energy requires careful planning and reliable electricity networks. Technical terminology describes generation capacity, storage systems and distribution. Translators need clear examples of these expressions in context. These paragraphs provide a realistic corpus extraction fixture without involving a remote website.';
const italian = 'Questo documento è scritto in lingua italiana e contiene informazioni sulla ricerca linguistica e sulla creazione di corpora dal web. Gli studenti raccolgono documenti e analizzano il lessico per comprendere meglio il significato delle parole e delle espressioni nei diversi contesti.';
const french = 'Ce document est rédigé en français et présente des informations sur la recherche linguistique et la création de corpus. Les étudiants peuvent utiliser ces textes pour mieux comprendre le sens des mots et des expressions dans différents contextes.';

test('franc is packaged offline and detects representative prose; short, numeric and mixed samples remain uncertain', async () => {
  for (const [text, code] of [[english, 'eng'], [italian, 'ita'], [french, 'fra']]) {
    const result = francDetector.detect(text); assert.equal(result.detected, code); assert.equal(result.uncertain, false);
  }
  assert.equal(francDetector.detect('Short text.').uncertain, true);
  assert.equal(francDetector.detect('12345 '.repeat(1000)).uncertain, true);
  const mixed = francDetector.detect(english.repeat(15) + italian.repeat(15));
  assert.equal(mixed.uncertain, true); assert.match(mixed.reason, /different languages/);
  const large = francDetector.detect(english.repeat(10000)); assert.ok(large.samples.length <= 3); assert.ok(large.samples.every(sample => sample.letters <= 2048));
  const codes = new Set([...Object.values(data).flatMap(Object.keys), ...Object.keys(expressions).filter(key => !data[key])]);
  assert.deepEqual(new Set(supportedLanguages.map(item => item.code)), codes);
  assert.throws(() => validateLanguage(''), /Select a language/); assert.throws(() => validateLanguage('invalid'), /Select a language/);
  assert.equal(validateLanguage('none'), 'none');
});
test('common adapter results preserve successful extraction without treating scores as probabilities', async () => {
  const mismatch = await checkLanguage(extracted(italian), 'eng');
  assert.equal(mismatch.status, 'ok'); assert.equal(mismatch.languageCheck.outcome, 'mismatch'); assert.equal(mismatch.languageCheck.detector.version, '6.2.0');
  assert.equal(hasLanguageWarning(mismatch), true); assert.match(languageMessage(mismatch), /Italian.*English/);
  const same = await checkLanguage(mismatch, 'ita'); assert.equal(hasLanguageWarning(same), false);
  const uncertain = await checkLanguage(extracted('Short'), 'eng'); assert.equal(uncertain.languageCheck.outcome, 'uncertain');
  const off = await checkLanguage(mismatch, 'none', { detector: { detect() { assert.fail('off must not call detector'); } } }); assert.equal(off.languageCheck.outcome, 'disabled');
  const failure = await checkLanguage(extracted(english), 'eng', { detector: { id: 'other', version: '1', detect() { throw new Error('Unavailable'); } } });
  assert.equal(failure.status, 'ok'); assert.equal(failure.languageCheck.outcome, 'uncertain');
});
test('language warnings persist, allow preview and export, and recheck without redownloading or replacing blobs', async () => {
  globalThis.indexedDB = new IDBFactory();
  const app = await workspace('language', { language: 'ita', extractor: async () => ({ ...extracted(english), rawText: 'Baseline text' }) });
  await app.input('urls', 'https://example.org/article'); await app.click('start');
  const entry = app.state().entries[0];
  assert.equal(entry.doc.extraction.status, 'ok');
  assert.equal(app.itemStatus(app.itemRow()), 'review');
  await app.openItem();
  assert.equal(app.get('preview-text').value, english);
  assert.match(app.get('preview-meta').textContent, /Detected English/);
  await app.click('text-review-close');
  await app.click('recheck-language');
  assert.equal(app.fetched.length, 1);
  assert.equal(await (await storage.readText('language', entry.url)).text(), english);
  await app.click('export');
  assert.ok((await app.archive().text()).includes(english));
  const reopened = await workspace('language', { language: 'none' });
  assert.equal(reopened.itemStatus(reopened.itemRow()), 'review');
  await reopened.click('recheck-language');
  assert.equal(reopened.itemStatus(reopened.itemRow()), 'ready');
  assert.equal((await storage.loadWorkspace('language')).entries[0].doc.extraction.languageCheck.outcome, 'disabled');

});
test('tab captures use the same language check while extraction failures stay extraction failures', async () => {
  globalThis.indexedDB = new IDBFactory();
  const app = await workspace('capture-language', { language: 'ita' });
  await savePage({ id: 'capture', url: 'https://example.org/captured', html: '<p>Snapshot</p>' }); await app.notify({ captureRevision: { newValue: 'new' } });
  assert.equal(app.state().entries[0].doc.extraction.languageCheck.outcome, 'uncertain'); assert.equal(app.itemStatus(app.itemRow()), 'review');
  const failure = { ...extracted(''), status: 'failed', included: false }; assert.deepEqual(await checkLanguage(failure, 'eng'), failure);
});

test('confirming corpus language clears only the language warning and survives recheck', async () => {
  globalThis.indexedDB = new IDBFactory();
  try {
    const app = await workspace('correct-language', { language: 'ita', extractor: async () => extracted(english) });
    await app.input('urls', 'https://example.org/');
    await app.click('start');
    await app.openItem();
    assert.equal(app.get('preview-assessment-status').textContent, 'Needs review');
    assert.equal(app.get('confirm-preview-language').hidden, false);
    await app.click('confirm-preview-language');
    assert.equal(app.get('confirm-preview-language').hidden, true);
    assert.equal(app.get('preview-assessment-status').textContent, 'Ready');
    assert.equal(app.get('preview-meta').textContent, '');
    await app.click('text-review-close');
    await app.click('recheck-language');
    const [item] = (await storage.loadWorkspace('correct-language')).items;
    assert.equal(item.doc.extraction.languageCheck.confirmedLanguage, 'ita');
    assert.equal(item.doc.manualInterventions?.length ?? 0, 0);
    await app.openItem();
    assert.equal(app.get('confirm-preview-language').hidden, true);
  } finally { delete globalThis.indexedDB; }
});

test('changing the project language offers to recheck only when usable texts are saved', async () => {
  globalThis.indexedDB = new IDBFactory();
  try {
    const prompts = [];
    let accept = false;
    let pendingInbox;
    const app = await workspace('language-prompt', {
      listSavedPages: async () => pendingInbox || [],
      extractor: async () => extracted(english),
      confirmLanguageRecheck: request => { prompts.push(request); return accept; },
    });
    const change = async value => {
      await app.input('project-language', value);
      await app.get('project-language').handlers.change();
    };
    assert.equal(app.get('recheck-language').disabled, true);
    await change('eng');
    assert.equal(prompts.length, 0);
    await app.input('urls', 'https://example.org/');
    await app.click('start');
    let finishInbox;
    pendingInbox = new Promise(resolve => { finishInbox = resolve; });
    const refresh = app.focus();
    try {
      await waitFor(() => app.state().importing);
      assert.equal(app.get('project-language').disabled, true);
      assert.equal(app.get('recheck-language').disabled, true);
    } finally {
      finishInbox([]);
      await refresh;
    }
    assert.equal(app.get('recheck-language').disabled, false);
    await change('ita');
    assert.match(prompts[0].message, /Italian/);
    const readCheck = async () => (await storage.loadWorkspace('language-prompt')).entries[0].doc.extraction.languageCheck;
    assert.equal((await readCheck()).target, 'eng');
    assert.equal(app.get('language-status').textContent, '');
    accept = true;
    await change('fra');
    assert.match(prompts[1].message, /French/);
    assert.equal((await readCheck()).target, 'fra');
    assert.equal(app.fetched.length, 1);
  } finally { delete globalThis.indexedDB; }
});
