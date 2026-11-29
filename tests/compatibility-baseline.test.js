// Characterize public storage transitions before reorganizing their ownership.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { IDBFactory } from 'fake-indexeddb';
import * as store from '../src/project-store.js';
import { hasDocumentWarning } from '../src/corpus-options.js';
import { checkEditedText } from '../src/text-review.js';
import { makeProjectArchive, openProjectArchive, restoredProjectSnapshot } from '../src/portable-project.js';
import { readPortableZIP } from '../src/portable-zip.js';
import { workspace } from './helpers/workspace.js';

const urls = ['zeta', 'alpha', 'beta', 'gamma', 'delta'].map(name => `https://example.test/${name}`);
const project = { id: 'compatibility', name: 'Compatibility', language: 'none', nameConfirmed: true };
const original = name => new Blob([`<p>Original ${name} è 中文</p>`]);
async function seedProject() {
  await store.resetStoredProject(project.id, {}, project);
  await store.saveDraft(project.id, { urls: urls.join('\n'), seeds: 'one\ntwo', tuples: 'one two' });
  await store.saveCorpusOptions(project.id, { minimumCharacters: 10, maximumCharacters: 40, languageDetector: 'franc' }, 0);
  // Completion order deliberately differs from the original URL-list order.
  for (const index of [4, 3, 2, 1, 0]) {
    const url = urls[index], name = ['zeta', 'alpha', 'beta', 'gamma', 'delta'][index];
    if (index === 4) { await store.saveFailure(project.id, { url, outcome: 'error', error: 'HTTP 403' }); continue; }
    const filename = `pages/${index + 1}-${name}.html`;
    const text = index === 3 ? '' : index === 1 ? 'tiny' : 'Good corpus text';
    const extraction = { status: index === 3 ? 'failed' : 'ok', included: index !== 3, text, characters: text.length, warnings: [] };
    if (index === 1) extraction.languageCheck = { outcome: 'mismatch', target: 'ita', detected: 'eng', accepted: false, inclusionBeforeCheck: true };
    if (index === 0) extraction.rawText = 'Raw source layout';
    await store.saveDocument(project.id, { url, filename, outcome: 'downloaded', contentType: 'text/html' },
      { url, filename, textFilename: `corpus/${index + 1}-${name}.txt`, extraction }, original(name));
  }
  await store.setIncluded(project.id, urls[2], false);
}
async function state(id) {
  return (await store.loadWorkspace(id)).entries.map(entry => ({
    url: entry.url, included: entry.doc?.extraction.included ?? false,
    issue: !entry.doc || entry.doc.extraction.status !== 'ok' || hasDocumentWarning(entry.doc.extraction)
  }));
}

test('2.2 baseline: combined issues, manual choices and recovered edits survive reopening and portable transfer', async () => {
  globalThis.indexedDB = new IDBFactory();
  try {
    await seedProject();
    assert.deepEqual(await state(project.id), urls.map((url, index) => ({ url, included: index === 0, issue: [1, 3, 4].includes(index) })));
    await store.acceptDocumentIssues(project.id, urls[1]);
    const accepted = (await store.loadWorkspace(project.id)).entries[1].doc;
    assert.equal(accepted.extraction.languageCheck.accepted, true);
    assert.equal(accepted.extraction.lengthCheck.accepted, true);
    assert.deepEqual(accepted.manualInterventions, ['language-override', 'length-override']);
    // A settings change cannot reinstate an explicitly unchecked document.
    await store.saveCorpusOptions(project.id, { languageDetector: 'franc' }, 1);
    const failed = (await store.loadWorkspace(project.id)).entries[3].doc;
    const text = 'Recovered è 中文';
    const checked = await checkEditedText(failed.extraction, text, 'none');
    await store.saveEditedText(project.id, urls[3], { filename: failed.filename, revision: 0 }, text, checked);
    await assert.rejects(store.saveDocument(project.id, { url: urls[3], filename: 'pages/retry.html' },
      { ...failed, extraction: { ...checked, text: 'Replacement' } }, original('retry')), /manual text edits/);
    const expected = urls.map((url, index) => ({ url, included: [0, 1, 3].includes(index), issue: index === 4 }));
    assert.deepEqual(await state(project.id), expected);
    const snapshot = await store.snapshotStoredProject(project);
    const decoded = await openProjectArchive(await makeProjectArchive(snapshot));
    // All document metadata is preserved, rather than merely comparing counts.
    assert.deepEqual(decoded.stores.documents, snapshot.stores.documents);
    const restored = restoredProjectSnapshot(decoded);
    await store.replaceStoredProject(project.id, restored, restored.project);
    assert.deepEqual(await state(restored.project.id), expected);
    assert.equal(await (await store.readText(restored.project.id, urls[3])).text(), text);
    assert.equal(await (await store.readOriginal(restored.project.id, failed.filename)).text(), await original('gamma').text());
    assert.equal(await (await store.readOriginalText(restored.project.id, urls[0])).text(), 'Good corpus text');
    assert.equal(await (await store.readRawText(restored.project.id, urls[0])).text(), 'Raw source layout');
    const reopened = await store.loadWorkspace(restored.project.id);
    assert.equal(reopened.draft.languageDetector, 'franc');
    assert.equal(reopened.draft.minimumCharacters, null);
    assert.equal(reopened.entries[3].doc.editRevision, 1);
  } finally { delete globalThis.indexedDB; }
});

test('2.2 corpus export baseline: exact paths, selected texts, retained sources and report structure', async () => {
  globalThis.indexedDB = new IDBFactory();
  try {
    await seedProject();
    const app = await workspace(project.id);
    await app.click('export');
    assert.equal(app.downloads(), 1);
    const files = await readPortableZIP(app.archive());
    assert.deepEqual([...files.keys()].sort(), [
      'Report.xlsx', 'corpus/1-zeta.txt', 'extraction.json',
      'pages/1-zeta.html', 'pages/2-alpha.html', 'pages/3-beta.html', 'pages/4-gamma.html',
      'project.json', 'raw-pdf/1-zeta.txt', 'raw-text/1-zeta.txt', 'raw-text/2-alpha.txt', 'raw-text/3-beta.txt',
      'results.json', 'searches.json', 'seeds.txt', 'tuples.txt', 'url_list.txt', 'url_list_excluded.txt'
    ].sort());
    assert.equal(await files.get('corpus/1-zeta.txt').text(), 'Good corpus text\n');
    assert.equal(await files.get('raw-text/1-zeta.txt').text(), 'Good corpus text');
    assert.equal(await files.get('raw-pdf/1-zeta.txt').text(), 'Raw source layout\n');
    assert.equal(await files.get('pages/4-gamma.html').text(), await original('gamma').text());
    assert.equal(await files.get('url_list.txt').text(), urls[0] + '\n');
    assert.equal(await files.get('url_list_excluded.txt').text(), urls.slice(1).join('\n') + '\n');
    assert.equal(await files.get('seeds.txt').text(), 'one\ntwo');
    assert.equal(await files.get('tuples.txt').text(), 'one two');
    const extraction = JSON.parse(await files.get('extraction.json').text()).documents;
    assert.deepEqual(extraction.map(doc => doc.textFilename), ['corpus/1-zeta.txt', null, null, null]);
    assert.ok(extraction.every(doc => !Object.hasOwn(doc, 'text') && !Object.hasOwn(doc, 'rawText')));
    const report = await readPortableZIP(files.get('Report.xlsx'));
    assert.match(await report.get('xl/workbook.xml').text(), /name="Corpus metadata".*name="Language detection"/);
    const corpusSheet = await report.get('xl/worksheets/sheet1.xml').text();
    for (const column of ['Text file name', 'Source URL', 'Characters', 'Detected language']) assert.ok(corpusSheet.includes(column));
    assert.match(corpusSheet, /ref="A1:D2"/);
    assert.match(await report.get('xl/worksheets/sheet2.xml').text(), /ref="A1:AB6"/);
  } finally { delete globalThis.indexedDB; }
});
