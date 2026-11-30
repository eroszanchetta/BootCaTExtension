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
    assert.equal(app.get('start').textContent, 'Retry failed downloads');
    assert.equal(app.get('start').disabled, false);
    const original = (await storage.loadWorkspace('failed-retries')).entries.find(
      (entry) => entry.url === good,
    ).doc.filename;
    for (let attempt = 0; attempt < 2; attempt++) {
      const before = app.fetched.length;
      await app.click('start');
      assert.deepEqual(app.fetched.slice(before), failed);
      assert.equal(app.get('start').textContent, 'Retry failed downloads');
      assert.equal((await storage.loadWorkspace('failed-retries')).batch.state, 'idle');
      assert.equal(
        (await storage.loadWorkspace('failed-retries')).entries.find((entry) => entry.url === good)
          .doc.filename,
        original,
      );
    }
    const reopened = await workspace('failed-retries');
    assert.equal(reopened.get('start').textContent, 'Retry failed downloads');
    await reopened.input('urls', [good, ...failed, 'https://example.org/new'].join('\n'));
    assert.equal(reopened.get('start').textContent, 'Download URLs');
  } finally {
    delete globalThis.indexedDB;
  }
});

test('Stop suppresses ready-to-export guidance until unfinished URLs resume; partial export remains available', async () => {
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
    await app.click('stop');
    await active;
    assert.equal(app.get('start').textContent, 'Resume downloads');
    assert.equal(app.get('export-guidance').hidden, true);
    assert.equal(app.get('export').disabled, false, 'a deliberate partial export stays possible');
    const resumed = await workspace('stop-guidance');
    assert.equal(resumed.get('start').textContent, 'Resume downloads');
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
