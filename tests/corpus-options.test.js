import { test } from 'node:test';
import assert from 'node:assert/strict';
import { IDBFactory } from 'fake-indexeddb';
import { validateCorpusOptions, applyLengthFilter, hasLengthWarning, lengthMessage, corpusDefaults } from '../src/corpus-options.js';
import { DEFAULT_SETTINGS, validateSettings } from '../src/settings.js';
import * as store from '../src/project-store.js';
import { checkEditedText } from '../src/text-review.js';
import { makeProjectArchive, openProjectArchive, restoredProjectSnapshot } from '../src/portable-project.js';
import { workspace, extracted, waitFor } from './helpers/workspace.js';

test('optional inclusive character ranges validate independently of processing limits', () => {
  assert.deepEqual(validateCorpusOptions({}), { extractor: 'readability', languageDetector: 'franc', minimumCharacters: null, maximumCharacters: null });
  for (const value of [0, -1, 1.5, NaN, Infinity, 100000001, '10']) assert.throws(() => validateCorpusOptions({ minimumCharacters: value }));
  assert.throws(() => validateCorpusOptions({ minimumCharacters: 20, maximumCharacters: 10 }), /Minimum/);
  assert.throws(() => validateCorpusOptions({ extractor: 'unknown' }));
  assert.throws(() => validateSettings({ defaultMinimumCharacters: 20, defaultMaximumCharacters: 10 }));
  assert.deepEqual(corpusDefaults(DEFAULT_SETTINGS), validateCorpusOptions({languageDetector:'native-franc'}));
  for (const characters of [10, 20]) assert.equal(hasLengthWarning(applyLengthFilter(extracted('a'.repeat(characters)), { minimumCharacters: 10, maximumCharacters: 20 })), false);
  const short = applyLengthFilter(extracted('a'.repeat(9)), { minimumCharacters: 10 });
  assert.match(lengthMessage(short), /Too short: 9 characters/);
  assert.equal(hasLengthWarning(applyLengthFilter(short, {})), false);
});

test('project filters recheck persisted text, reassess Unicode edits and survive portable transfer', async () => {
  globalThis.indexedDB = new IDBFactory();
  try {
    const project = { id: 'length', name: 'Length', language: 'none', nameConfirmed: true };
    await store.resetStoredProject(project.id, {}, project);
    const url = 'https://example.org/text', filename = 'pages/text.html';
    await store.saveDocument(project.id, { url, filename, outcome: 'downloaded' }, { url, filename, textFilename: 'corpus/text.txt', extraction: extracted('abc') }, new Blob(['original']));
    await store.saveCorpusOptions(project.id, { minimumCharacters: 5, extractor: 'defuddle' }, 0);
    let entry = (await store.loadWorkspace(project.id)).entries[0];
    assert.equal(hasLengthWarning(entry.doc.extraction), true); assert.equal(entry.doc.extraction.status, 'ok');
    const text = 'a😀\nbc'; // Five Unicode code points, including the line break.
    const e = await checkEditedText(entry.doc.extraction, text, 'none');
    entry = await store.saveEditedText(project.id, url, { filename, revision: 0 }, text, e);
    assert.equal(entry.doc.extraction.characters, 5); assert.equal(hasLengthWarning(entry.doc.extraction), false);
    await store.saveCorpusOptions(project.id, { maximumCharacters: 1 }, 1);
    await assert.rejects(store.saveCorpusOptions(project.id, {}, 0), /another window/);
    const snapshot = await store.snapshotStoredProject(project);
    const restored = restoredProjectSnapshot(await openProjectArchive(await makeProjectArchive(snapshot)));
    await store.replaceStoredProject(project.id, restored, restored.project);
    const reopened = await store.loadWorkspace(restored.project.id);
    assert.equal(reopened.draft.maximumCharacters, 1);
    assert.equal(hasLengthWarning(reopened.entries[0].doc.extraction), true);
    assert.equal(await (await store.readText(restored.project.id, url)).text(), text);
    assert.equal(await (await store.readOriginal(restored.project.id, filename)).text(), 'original');
  } finally { delete globalThis.indexedDB; }
});

test('length issues update status with concise feedback and preserved order', async () => {
  globalThis.indexedDB = new IDBFactory();
  try {
    const events = [], app = await workspace('length-ui', { onRecoveryFeedback: value => events.push(value) });
    await app.input('urls', 'https://example.org/z\nhttps://example.org/a'); await app.click('start');
    await store.saveCorpusOptions('length-ui', { minimumCharacters: 1000 }, 0);
    await app.notify({ workspaceRevision: { newValue: { projectId: 'length-ui', reason: 'corpus-options' } } });
    await waitFor(() => app.itemRows().every(row => app.itemStatus(row) === 'review'));
    await app.openItem('https://example.org/a');
    assert.match(app.get('preview-meta').textContent, /Too short:/);
    await app.click('text-review-close');
    await store.saveCorpusOptions('length-ui', {}, 1);
    await app.notify({ workspaceRevision: { newValue: { projectId: 'length-ui', reason: 'corpus-options' } } });
    await waitFor(() => app.itemRows().every(row => app.itemStatus(row) === 'ready'));
    assert.deepEqual(app.itemRows().map(app.itemURL), ['https://example.org/z', 'https://example.org/a']);
    const count = events.length; await app.focus(); assert.equal(events.length, count);
  } finally { delete globalThis.indexedDB; }
});
