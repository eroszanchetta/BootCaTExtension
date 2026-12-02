import { test } from 'node:test';
import assert from 'node:assert/strict';
import { IDBFactory } from 'fake-indexeddb';
import * as store from '../src/project-store.js';
import { savePage, listSavedPages } from '../src/page-store.js';
import { planDownloads } from '../src/download-plan.js';

const a = 'https://example.test/a',
  b = 'https://example.test/b',
  redirect = 'https://example.test/final';
const project = 'url-list';
const extraction = { status: 'failed', included: false, text: '', characters: 0, warnings: [] };
async function capture(url, filename, addToURLList = true) {
  return store.saveDocument(
    project,
    { url, finalURL: redirect, filename, outcome: 'captured' },
    { url, filename, textFilename: 'corpus/page.txt', extraction },
    new Blob(['original']),
    { addToURLList },
  );
}

test('URL replacement is atomic, requires current document confirmation, and fences stale work', async () => {
  globalThis.indexedDB = new IDBFactory();
  try {
    await store.ensureStoredProject(project);
    await store.saveDraft(project, { urls: [a, b].join('\n') });
    await capture(a, 'pages/one.html');
    const version = await store.getDeletionVersion(project, redirect);
    await savePage({ id: 'queued', url: redirect, html: '<p>Queued</p>' }, project, {
      url: redirect,
      version,
    });
    const before = (await store.loadWorkspace(project)).draft.urls;
    await assert.rejects(store.replaceProjectURLs(project, before, b), /saved document changed/);
    await assert.rejects(
      store.replaceProjectURLs(project, 'stale draft', b, new Map([[a, 'pages/one.html']])),
      /URL list changed/,
    );
    assert.ok(await store.readOriginal(project, 'pages/one.html'));
    await store.replaceProjectURLs(project, before, b, new Map([[a, 'pages/one.html']]));
    assert.equal((await store.loadWorkspace(project)).draft.urls, b);
    assert.equal(await store.readOriginal(project, 'pages/one.html'), null);
    assert.equal((await listSavedPages()).length, 0);
    assert.ok((await store.readDownloadTarget(project, a)).deletedVersion > version);
    await assert.rejects(
      savePage({ id: 'stale', url: redirect, html: '<p>Old</p>' }, project, {
        url: redirect,
        version,
      }),
      /deleted while/,
    );
    await store.replaceProjectURLs(project, b, [a, b].join('\n'));
    assert.deepEqual(planDownloads([a, b], (await store.loadWorkspace(project)).entries).pending, [
      a,
      b,
    ]);
    await capture(a, 'pages/two.html');
    assert.deepEqual(planDownloads([a, b], (await store.loadWorkspace(project)).entries).pending, [
      b,
    ]);
  } finally {
    delete globalThis.indexedDB;
  }
});

test('old and new manual captures join the list once and stay associated after reordering', async () => {
  globalThis.indexedDB = new IDBFactory();
  try {
    await store.ensureStoredProject(project);
    await capture(a, 'pages/one.html', false);
    await store.includeSavedCapturesInURLList(project);
    await store.includeSavedCapturesInURLList(project);
    await capture(b, 'pages/two.html');
    const expected = [a, b].join('\n');
    assert.equal((await store.loadWorkspace(project)).draft.urls, expected);
    await store.replaceProjectURLs(project, expected, [b, a].join('\n'));
    const saved = await store.loadWorkspace(project);
    assert.deepEqual(planDownloads([b, a], saved.entries).pending, []);
    assert.deepEqual(
      saved.items.map((item) => item.url),
      [b, a],
    );
    assert.equal(saved.entries.find((entry) => entry.url === a).doc.filename, 'pages/one.html');
  } finally {
    delete globalThis.indexedDB;
  }
});
