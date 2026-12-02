import { test } from 'node:test';
import assert from 'node:assert/strict';
import { prepareCorpusExportView } from '../src/corpus-export/view.js';
import { corpusStorageReaders } from '../src/corpus-export/storage.js';
import { makeCorpusZIP } from '../src/corpus-export/zip.js';
import { exportCorpus, CORPUS_EXPORTERS, corpusExportFilename } from '../src/corpus-export/registry.js';
import { makeMetadataWorkbook, makeReportWorkbook } from '../src/metadata-xlsx.js';
import { readPortableZIP } from '../src/portable-zip.js';

const exportedAt = '2026-11-29T12:34:56.000Z';
function fixture(overrides = {}) {
  const project = { id: 'export', name: 'Corpus: fiore/中文?', language: 'none' };
  const e = (filename, included) => ({ filename, textFilename: filename.replace(/^pages\//, 'corpus/').replace(/\.html$/, '.txt'),
    extraction: { status: 'ok', included, characters: 12, warnings: [], extractor: 'fixture' } });
  const entries = [
    { url: 'https://example.test/z', record: { filename: 'pages/captured/2.html' }, fileNames: ['pages/captured/2.html'], doc: { ...e('pages/captured/2.html', true), rawTextFilename: 'raw-pdf/captured/2.txt' } },
    { url: 'https://example.test/a', record: { filename: 'pages/2.html' }, fileNames: ['pages/2.html'], doc: e('pages/2.html', false) },
    { url: 'https://example.test/fail', record: { filename: 'pages/fail.bin' }, fileNames: ['pages/fail.bin'], doc: { filename: 'pages/fail.bin', extraction: { status: 'failed', included: false, characters: 0, warnings: [] } } },
    { url: 'https://example.test/error', record: { outcome: 'error', previousAttempt: { filename: 'pages/previous.html' } }, fileNames: ['pages/previous.html'], doc: null }
  ];
  const workspace = { draft: { urls: [...entries.map(e => e.url), 'https://example.test/pending'].join('\n'), seeds: 'fiore\n花', tuples: 'fiore 花' }, batch: { startedAt: '2026-11-29T10:00:00.000Z' }, entries };
  const originals = new Map(entries.flatMap(entry => entry.fileNames.map(name => [name, new Blob([new Uint8Array([0, 255]), name])])));
  const calls = [];
  const readers = {
    readOriginal: async name => { calls.push(['original', name]); return originals.get(name); },
    readText: async url => { calls.push(['text', url]); return new Blob(['Caffè 中文 😀']); },
    readOriginalText: async url => { calls.push(['baseline', url]); return new Blob(['Original extraction']); },
    readRawText: async url => { calls.push(['raw', url]); return new Blob(['Raw\nPDF']); }, ...overrides
  };
  const view = prepareCorpusExportView({ workspace, project, collections: [{ engine: 'google', query: 'flowers', results: [] }], version: '2.2.0', exportedAt }, readers);
  return { workspace, project, readers, originals, calls, view };
}

test('export view snapshots metadata and paths while keeping file bodies lazy and format-neutral', async () => {
  const f = fixture();
  assert.deepEqual(f.calls, []);
  assert.deepEqual(f.view.documents.filter(doc => doc.text).map(doc => doc.url), ['https://example.test/z', 'https://example.test/a']);
  assert.equal(f.view.documents.filter(doc => doc.text)[0].text.name, 'corpus/2-2.txt');
  f.workspace.entries[0].doc.extraction.status = 'failed'; f.project.name = 'Changed';
  assert.equal(f.view.project.name, 'Corpus: fiore/中文?');
  assert.equal(f.view.entries[0].doc.extraction.status, 'ok');
  const original = f.view.documents[0].originals[0];
  assert.equal(original.name, 'pages/2-2.html');
  assert.equal(await original.read(), f.originals.get('pages/captured/2.html'), 'reuse the native Blob, without copying its body');
  assert.deepEqual(f.calls, [['original', 'pages/captured/2.html']]);
});

test('a consumer can read all usable corpus texts without knowing storage keys or ZIP layout rules', async () => {
  const f = fixture(), selected = [];
  for (const doc of f.view.documents.filter(doc => doc.text)) selected.push({ url: doc.url, text: await (await doc.text.read()).text() });
  assert.deepEqual(selected, [{ url: 'https://example.test/z', text: 'Caffè 中文 😀' }, { url: 'https://example.test/a', text: 'Caffè 中文 😀' }]);
  assert.deepEqual(f.calls, [['text', 'https://example.test/z'], ['text', 'https://example.test/a']]);
});

test('ZIP exporter retains collision-safe paths, originals, text newlines, provenance and report data', async () => {
  const f = fixture(), files = await readPortableZIP(await exportCorpus(f.view));
  assert.deepEqual([...files.keys()], [
    'Report.xlsx', 'url_list.txt', 'url_list_excluded.txt', 'seeds.txt', 'tuples.txt',
    'pages/2-2.html', 'corpus/2-2.txt', 'raw-text/2-2.txt', 'raw-pdf/2.txt',
    'pages/2.html', 'corpus/2.txt', 'raw-text/2.txt', 'pages/fail.bin', 'pages/previous.html',
    'project.json', 'results.json', 'extraction.json', 'searches.json'
  ]);
  assert.deepEqual(new Uint8Array(await files.get('pages/2-2.html').arrayBuffer()), new Uint8Array(await f.originals.get('pages/captured/2.html').arrayBuffer()));
  assert.equal(await files.get('corpus/2-2.txt').text(), 'Caffè 中文 😀\n');
  assert.equal(await files.get('raw-text/2-2.txt').text(), 'Original extraction');
  assert.equal(await files.get('raw-pdf/2.txt').text(), 'Raw\nPDF\n');
  assert.equal(await files.get('url_list.txt').text(), 'https://example.test/z\nhttps://example.test/a\n');
  assert.equal(await files.get('url_list_excluded.txt').text(), 'https://example.test/fail\nhttps://example.test/error\nhttps://example.test/pending\n');
  assert.equal(await files.get('seeds.txt').text(), 'fiore\n花');
  const results = JSON.parse(await files.get('results.json').text());
  assert.equal(results.exportedAt, exportedAt); assert.equal(results.results[0].filename, 'pages/2-2.html');
  assert.equal(results.results[3].previousAttempt.filename, 'pages/previous.html');
  assert.equal(f.calls.some(([method, url]) => method === 'text' && url === 'https://example.test/a'), true);
  const baselineReport = await makeMetadataWorkbook(f.workspace.entries, { timestamp: new Date(exportedAt) });
  assert.deepEqual(await files.get('Report.xlsx').arrayBuffer(), await baselineReport.arrayBuffer());
});

test('prepared report serialization and compatibility entry point produce identical workbooks', async () => {
  const f = fixture(), options = { timestamp: new Date(exportedAt) };
  assert.deepEqual(await (await makeReportWorkbook(f.view.report, options)).arrayBuffer(), await (await makeMetadataWorkbook(f.workspace.entries, options)).arrayBuffer());
  assert.equal(f.view.report.corpusRows[0].filename, '2-2.txt');
  assert.equal(f.view.report.languageRows.length, 4, 'failed and excluded records stay in the language report');
});

test('legacy capture paths are projected once, including nested captured directory names', async () => {
  const f = fixture();
  const entry = f.workspace.entries[0];
  entry.fileNames = ['pages/captured/captured/a.html']; entry.record.filename = entry.fileNames[0];
  entry.doc.filename = entry.fileNames[0]; entry.doc.textFilename = 'corpus/captured/captured/a.txt';
  const view = prepareCorpusExportView({ workspace: f.workspace, project: f.project, collections: [], version: '2.2.0', exportedAt }, f.readers);
  assert.equal(view.documents[0].text.name, 'corpus/captured/a.txt');
  assert.equal(view.report.corpusRows[1].filename, 'captured/a.txt');
  const report = await readPortableZIP(await makeReportWorkbook(view.report));
  assert.match(await report.get('xl/worksheets/sheet1.xml').text(), /captured\/a\.txt/);
});

test('missing originals, selected texts, baselines and raw text fail rather than silently omit files', async () => {
  for (const [method, message] of [
    ['readOriginal', 'An original file is missing'], ['readText', 'An extracted text is missing'],
    ['readOriginalText', 'An original extracted text is missing'], ['readRawText', 'A raw PDF extraction is missing']
  ]) {
    const f = fixture({ [method]: async () => null });
    await assert.rejects(makeCorpusZIP(f.view), new RegExp(message));
  }
});

test('cancellation during a lazy read rejects the archive without materializing other files', async () => {
  let release, started;
  const ready = new Promise(resolve => { started = resolve; });
  const gate = new Promise(resolve => { release = resolve; });
  const f = fixture({ readOriginal: async () => { started(); await gate; return new Blob(['original']); } });
  const controller = new AbortController(), pending = makeCorpusZIP(f.view, { signal: controller.signal });
  await ready; controller.abort(); release();
  await assert.rejects(pending, { name: 'AbortError' });
  assert.deepEqual(f.calls, []);
});

test('storage readers bind the original project identity and exporters expose only the existing format', async () => {
  const calls = [], store = Object.fromEntries(['readOriginal', 'readText', 'readOriginalText', 'readRawText'].map(method => [method, async (...args) => { calls.push([method, ...args]); return new Blob(); }]));
  let currentId = 'first'; const readers = corpusStorageReaders(store, currentId); currentId = 'replacement';
  await readers.readText('https://example.test/text');
  assert.deepEqual(calls, [['readText', 'first', 'https://example.test/text']]);
  assert.deepEqual(CORPUS_EXPORTERS.map(format => format.id), ['corpus-zip']);
  assert.equal(corpusExportFilename({ name: 'Corpus: fiore/中文?' }), 'Corpus Corpus- fiore-中文-.zip');
  assert.throws(() => exportCorpus(fixture().view, { format: 'pseudo-xml' }), /Unknown corpus export format/);
});
