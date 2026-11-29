import { test } from 'node:test';
import assert from 'node:assert/strict';
import { IDBFactory } from 'fake-indexeddb';
import { workspace } from './helpers/workspace.js';
import * as storage from '../src/project-store.js';

test('the public workspace snapshot is detached from controller and stored document state', async () => {
  globalThis.indexedDB = new IDBFactory();
  try {
    const app = await workspace('snapshot');
    await app.input('urls', 'https://example.org/one');
    await app.click('start');
    const snapshot = app.state();
    snapshot.entries[0].doc.extraction.included = false;
    snapshot.entries.splice(0);
    snapshot.state.draft.urls = '';
    snapshot.ready = false;
    const next = app.state();
    assert.equal(next.ready, true);
    assert.equal(next.entries.length, 1);
    assert.equal(next.entries[0].doc.extraction.included, true);
    assert.equal(next.state.draft.urls, 'https://example.org/one');
    assert.equal(
      (await storage.loadWorkspace('snapshot')).entries[0].doc.extraction.included,
      true,
    );
  } finally {
    delete globalThis.indexedDB;
  }
});
