import { test } from 'node:test';
import assert from 'node:assert/strict';
import { IDBFactory } from 'fake-indexeddb';
import { workspace, waitFor } from './helpers/workspace.js';
import { planDownloads } from '../src/download-plan.js';
import * as storage from '../src/project-store.js';

const response = (url) => ({
  bytes: new Uint8Array([1]),
  contentType: 'text/html',
  finalURL: url,
  status: 200,
});

test('a completed run with six failed requests offers explicit retries and keeps saved extraction issues complete', async () => {
  globalThis.indexedDB = new IDBFactory();
  try {
    const app = await workspace('failed-retries', {
      fetch: async (url) => {
        if (url.includes('/failed'))
          throw new Error(url.endsWith('5') ? 'Timed out after 30 seconds' : 'HTTP 403');
        return response(url);
      },
      extractor: async () => ({
        status: 'failed',
        included: false,
        text: '',
        characters: 0,
        warnings: ['No usable text'],
      }),
    });
    const good = 'https://example.org/saved',
      failed = Array.from({ length: 6 }, (_, i) => `https://example.org/failed${i}`);
    await app.input('urls', [good, ...failed].join('\n'));
    await app.click('start');
    assert.equal(app.get('download-list-count').textContent, '1/7 downloaded · 6 failed');
    assert.equal(app.get('download-start-label').textContent, 'Retry failed downloads');
    assert.equal(app.get('start').disabled, false);
    const original = (await storage.loadWorkspace('failed-retries')).entries.find(
      (entry) => entry.url === good,
    ).doc.filename;
    for (let attempt = 0; attempt < 2; attempt++) {
      const before = app.fetched.length;
      await app.click('start');
      assert.deepEqual(app.fetched.slice(before), failed);
      assert.equal(app.get('download-start-label').textContent, 'Retry failed downloads');
      assert.equal((await storage.loadWorkspace('failed-retries')).batch.state, 'idle');
      assert.equal(app.get('download-list-count').textContent, '1/7 downloaded · 6 failed');
      assert.equal(
        (await storage.loadWorkspace('failed-retries')).entries.find((entry) => entry.url === good)
          .doc.filename,
        original,
      );
    }
    const reopened = await workspace('failed-retries');
    assert.equal(reopened.get('download-start-label').textContent, 'Retry failed downloads');
    assert.equal(reopened.get('download-list-count').textContent, '1/7 downloaded · 6 failed');
    await reopened.input('urls', [good, ...failed, 'https://example.org/new'].join('\n'));
    assert.equal(reopened.get('download-start-label').textContent, 'Download URLs');
  } finally {
    delete globalThis.indexedDB;
  }
});

test('Pause suppresses ready-to-export guidance until unfinished URLs resume; partial export remains available', async () => {
  globalThis.indexedDB = new IDBFactory();
  let active;
  try {
    const app = await workspace('stop-guidance', {
      fetch: async (url, signal) => {
        if (url.endsWith('/blocked'))
          return new Promise((resolve, reject) =>
            signal.addEventListener('abort', () => reject(signal.reason), { once: true }),
          );
        return response(url);
      },
    });
    const urls = [
      'https://example.org/saved',
      'https://example.org/blocked',
      'https://example.org/not-attempted',
    ];
    await app.input('urls', urls.join('\n'));
    active = app.click('start');
    await waitFor(() => app.fetched.length === 2);
    assert.equal(app.get('download-list-count').textContent, '1/3 downloaded');
    assert.equal(app.get('download-current-url').textContent, urls[1]);
    await app.click('stop');
    await active;
    assert.equal(app.get('download-start-label').textContent, 'Resume downloads');
    assert.equal(app.get('export-guidance').hidden, true);
    assert.equal(app.get('export').disabled, false, 'a deliberate partial export stays possible');
    const resumed = await workspace('stop-guidance');
    assert.equal(resumed.get('download-start-label').textContent, 'Resume downloads');
    assert.equal(resumed.get('export-guidance').hidden, true);
    await resumed.click('start');
    assert.deepEqual(resumed.fetched, urls.slice(1));
    assert.equal(resumed.get('start').disabled, true);
    assert.equal(resumed.get('export-guidance').hidden, false);
    assert.equal(
      resumed.get('export-guidance-title').textContent,
      'Your corpus is ready to export.',
    );
  } finally {
    delete globalThis.indexedDB;
  }
});

test('pause during extraction keeps the original uncounted and resume fetches the interrupted URL again', async () => {
  globalThis.indexedDB = new IDBFactory();
  let active;
  try {
    let attempts = 0,
      signal;
    const url = 'https://example.org/extract';
    const app = await workspace('pause-extraction', {
      extractor: async (bytes, type, options) => {
        signal = options.signal;
        if (++attempts === 1)
          await new Promise((resolve, reject) =>
            signal.addEventListener('abort', () => reject(signal.reason), { once: true }),
          );
        return {
          status: 'ok',
          text: 'Complete text',
          characters: 13,
          included: true,
          warnings: [],
        };
      },
    });
    await app.input('urls', url);
    active = app.click('start');
    await waitFor(() => attempts === 1);
    await app.click('stop');
    assert.equal(signal.aborted, true);
    await active;
    const paused = (await storage.readDownloadTarget('pause-extraction', url)).entry;
    assert.equal(paused.record.processingIncomplete, true);
    assert.ok(await storage.readOriginal('pause-extraction', paused.doc.filename));
    assert.equal(app.get('download-list-count').textContent, '0/1 downloaded');
    await app.click('start');
    assert.deepEqual(app.fetched, [url, url]);
    assert.equal(app.get('download-list-count').textContent, '1/1 downloaded');
  } finally {
    await active;
    delete globalThis.indexedDB;
  }
});

test('deleting the last failed request updates the list counter and disables Retry', async () => {
  globalThis.indexedDB = new IDBFactory();
  try {
    const url = 'https://example.org/failure';
    const app = await workspace('delete-last-retry', {
      fetch: async () => {
        throw new Error('HTTP 403');
      },
    });
    await app.input('urls', url);
    await app.click('start');
    assert.equal(app.get('download-list-count').textContent, '0/1 downloaded · 1 failed');
    await app.get('problem-results').children[0].children[3].children[0].handlers.click();
    assert.equal(app.get('start').disabled, true);
    assert.equal(app.get('download-list-count').textContent, '0/0 downloaded');
    assert.equal((await storage.loadWorkspace('delete-last-retry')).draft.urls, '');
  } finally {
    delete globalThis.indexedDB;
  }
});

test('download planning separates saved issues, request failures, stopped work and manual recovery', () => {
  const entry = (url, record, doc = null) => ({
    url,
    record: { url, ...record },
    doc,
    fileNames: [],
  });
  const failedDoc = {
    url: 'saved',
    filename: 'pages/a.pdf',
    textFilename: 'corpus/a.txt',
    extraction: { status: 'failed', included: false, characters: 0, warnings: [] },
  };
  const entries = [
    entry('saved', { outcome: 'downloaded' }, failedDoc),
    entry('error', { outcome: 'error' }),
    entry('cancelled', { outcome: 'cancelled' }),
    entry('interrupted', { outcome: 'downloaded', processingIncomplete: true }, failedDoc),
    entry(
      'edited',
      { outcome: 'downloaded', processingIncomplete: true },
      { ...failedDoc, editRevision: 1 },
    ),
  ];
  assert.deepEqual(
    planDownloads(['saved', 'error', 'cancelled', 'interrupted', 'edited', 'new'], entries),
    {
      pending: ['error', 'cancelled', 'interrupted', 'new'],
      failed: ['error'],
      unfinished: ['cancelled', 'interrupted', 'new'],
      retryOnly: false,
    },
  );
});
