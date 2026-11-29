import { test } from 'node:test';
import assert from 'node:assert/strict';
import { initCorpusExportUI } from '../src/corpus-export-ui.js';

function fixture(options = {}) {
  const elements = new Map(), downloads = [], created = [], revoked = [];
  const el = id => {
    if (!elements.has(id)) elements.set(id, { textContent: '', disabled: false, handlers: {}, classList: { toggle() {} }, addEventListener(type, callback) { this.handlers[type] = callback; } });
    return elements.get(id);
  };
  const root = { getElementById: el, body: { append() {} }, createElement: () => ({ click() { downloads.push({ filename: this.download, href: this.href }); }, remove() {} }) };
  const project = { id: 'p', name: 'Corpus', language: 'none' };
  const workspace = { entries: [], draft: { urls: '', seeds: '', tuples: '' }, batch: { state: 'idle' } };
  let busy = false, resetting = false, controller = null, builds = 0, receipts = 0, pendingNotices = 0, before = 0, ui;
  const controls = () => { el('export').disabled = busy || !!ui?.isSaved(); };
  const store = { loadWorkspace: async id => { assert.equal(id, project.id); return structuredClone(workspace); },
    saveCorpusExport: async (id, receipt) => { assert.equal(id, project.id); receipts++; if (options.failReceipt) throw new Error('Receipt failed'); workspace.corpusExport = receipt; } };
  ui = initCorpusExportUI({ root, store, version: '2.2.0',
    urlAPI: { createObjectURL: blob => { created.push(blob); return `blob:${created.length}`; }, revokeObjectURL: url => revoked.push(url) },
    getProject: () => project, getProjectId: () => project.id,
    readCollections: options.readCollections || (async () => []), listPendingCaptures: async () => options.captures || [],
    run: async task => { busy = true; controls(); try { return await task(); } finally { busy = false; controls(); } },
    flush: async () => {}, beforeExport: () => { before++; }, onPendingCaptures: () => { pendingNotices++; },
    isResetting: () => resetting, onController: value => { controller = value; }, onStateChange: controls, onInvalidate: () => ui.invalidate(),
    build: async (...args) => { builds++; return options.build ? options.build(...args) : new Blob(['archive']); } });
  return { ui, el, project, workspace, downloads, created, revoked, click: () => el('export').handlers.click(),
    controller: () => controller, reset: () => { resetting = true; }, counts: () => ({ builds, receipts, pendingNotices, before }) };
}

test('public export UI owns receipts, repeat-download suppression and object URL cleanup', async () => {
  const f = fixture(); await f.click();
  assert.equal(f.ui.isSaved(), true); assert.equal(f.el('export').disabled, true);
  assert.deepEqual(f.downloads, [{ filename: 'Corpus Corpus.zip', href: 'blob:1' }]);
  assert.equal(f.workspace.corpusExport.filename, 'Corpus Corpus.zip');
  assert.match(f.el('export-status').textContent, /Corpus saved/);
  await f.click(); assert.equal(f.downloads.length, 1);
  f.ui.invalidate(); assert.equal(f.ui.isSaved(), false); assert.deepEqual(f.revoked, ['blob:1']);
  // A stale second window/current snapshot rechecks the durable receipt.
  await f.click(); assert.equal(f.downloads.length, 1); assert.equal(f.ui.isSaved(), true);
  f.ui.invalidate(); f.project.name = 'Renamed'; await f.click();
  assert.equal(f.downloads.at(-1).filename, 'Corpus Renamed.zip'); assert.equal(f.downloads.length, 2);
  f.ui.revoke(); assert.deepEqual(f.revoked, ['blob:1', 'blob:2']);
});

test('queued captures block corpus export before preparation and request recovery', async () => {
  const f = fixture({ captures: [{ id: 'pending' }] }); await f.click();
  assert.deepEqual(f.counts(), { builds: 0, receipts: 0, pendingNotices: 1, before: 1 });
  assert.equal(f.downloads.length, 0); assert.match(f.el('export-status').textContent, /Captured pages are waiting/);
});

test('export failures do not record a successful receipt and retain a retryable control', async () => {
  const f = fixture({ build: async () => { throw new Error('Archive failed'); } });
  await assert.rejects(f.click(), /Archive failed/);
  assert.equal(f.ui.isSaved(), false); assert.equal(f.el('export').disabled, false);
  assert.equal(f.counts().receipts, 0); assert.equal(f.created.length, 0);
  assert.match(f.el('export-status').textContent, /Could not export corpus: Archive failed/);
  assert.equal(f.controller(), null);
  const receiptFailure = fixture({ failReceipt: true });
  await assert.rejects(receiptFailure.click(), /Receipt failed/);
  assert.equal(receiptFailure.downloads.length, 1, 'a browser request preceded the receipt failure');
  assert.equal(receiptFailure.ui.isSaved(), false); assert.equal(receiptFailure.workspace.corpusExport, undefined);
  receiptFailure.ui.invalidate(); assert.deepEqual(receiptFailure.revoked, ['blob:1']);
});

test('a late receipt refresh cannot overwrite invalidation feedback', async () => {
  let gate = null;
  const f = fixture({ readCollections: () => gate || Promise.resolve([]) });
  await f.click();
  let release; gate = new Promise(resolve => { release = resolve; });
  const refresh = f.ui.refresh(f.workspace); f.ui.invalidate();
  release([]); await refresh;
  assert.equal(f.ui.isSaved(), false); assert.match(f.el('export-status').textContent, /Project changed/);
});

test('reset/cancellation after preparation prevents download and receipt creation', async () => {
  let release, started;
  const ready = new Promise(resolve => { started = resolve; });
  const gate = new Promise(resolve => { release = resolve; });
  const f = fixture({ build: async () => { started(); await gate; return new Blob(['archive']); } });
  const pending = f.click(); await ready;
  f.reset(); f.controller().abort(); release(); await pending;
  assert.equal(f.created.length, 0); assert.equal(f.downloads.length, 0); assert.equal(f.counts().receipts, 0);
  assert.equal(f.controller(), null); assert.equal(f.ui.isSaved(), false);
});
