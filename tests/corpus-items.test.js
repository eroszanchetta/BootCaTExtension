import { test } from 'node:test';
import assert from 'node:assert/strict';
import { IDBFactory } from 'fake-indexeddb';
import * as store from '../src/project-store.js';
import { makeProjectArchive, openProjectArchive } from '../src/portable-project.js';
import { readPortableZIP } from '../src/portable-zip.js';
import { makeStoredZIP } from '../src/zip-blob.js';
import { STORES } from '../src/storage-db.js';

const project = { id: 'legacy', name: 'Legacy', language: 'none' };
const pending = 'https://example.test/first';
const captured = 'https://example.test/capture';
const failed = 'https://example.test/failed';

async function legacySnapshot() {
  await store.resetStoredProject(project.id, {}, project);
  await store.saveDraft(project.id, { urls: [pending, failed].join('\n') });
  await store.saveFailure(project.id, { url: failed, outcome: 'error' });
  const filename = 'pages/capture.html';
  await store.saveDocument(project.id, { url: captured, filename, outcome: 'captured' }, {
    url: captured, filename, textFilename: 'corpus/capture.txt',
    extraction: { status: 'ok', warnings: [], characters: 8, included: false, text: 'original' },
  }, new Blob(['source']));
  await store.saveEditedText(project.id, captured, { filename, revision: 0 }, 'edited', {
    status: 'ok', warnings: [], characters: 6, included: false,
  });
  const snapshot = await store.snapshotStoredProject(project);
  snapshot.stores.documents = snapshot.stores.documents.filter(item => item.url !== pending);
  const oldText = snapshot.stores.documents.find(item => item.url === captured).doc.extraction;
  Object.assign(oldText, {
    included: false, inclusionOverride: false,
    languageCheck: { outcome: 'mismatch', accepted: true, inclusionBeforeCheck: false },
  });
  snapshot.stores.meta = snapshot.stores.meta.filter(record => record.key !== 'documentOrder');
  return snapshot;
}

test('the IndexedDB upgrade materializes pending items and preserves excluded edits and unlisted captures', async () => {
  globalThis.indexedDB = new IDBFactory();
  try {
    const { stores } = await legacySnapshot();
    // Model an old capture whose stored key still includes a fragment.
    const capture = stores.documents.find(item => item.url === captured);
    capture.url = capture.record.url = capture.doc.url = captured + '#old';
    stores.texts.find(text => text.url === captured).url = capture.url;
    globalThis.indexedDB = new IDBFactory();
    await new Promise((resolve, reject) => {
      const request = indexedDB.open('bootcat-saved-pages', 2);
      request.onupgradeneeded = () => {
        for (const name of STORES) {
          const keyPath = name === 'meta' ? 'key' : name === 'files' ? 'name' : 'url';
          const objectStore = request.result.createObjectStore(name, { keyPath });
          for (const record of stores[name]) objectStore.add(record);
        }
      };
      request.onsuccess = () => { request.result.close(); resolve(); };
      request.onerror = () => reject(request.error);
    });
    const first = await store.loadWorkspace(project.id);
    assert.deepEqual(first.items.map(item => [item.url, item.record.outcome]), [
      [pending, 'pending'], [failed, 'error'], [captured, 'captured'],
    ]);
    const extraction = first.items[2].doc.extraction;
    assert.equal(extraction.included, undefined);
    assert.deepEqual(extraction.languageCheck, { outcome: 'mismatch' });
    assert.equal(await (await store.readText(project.id, captured)).text(), 'edited');
    assert.equal(await (await store.readOriginalText(project.id, captured)).text(), 'original');
    assert.deepEqual((await store.loadWorkspace(project.id)).items, first.items);
    const newURL = 'https://example.test/next';
    await store.replaceProjectURLs(project.id, first.draft.urls, [failed, newURL].join('\n'));
    const snapshot = await store.snapshotStoredProject(project);
    assert.equal(snapshot.stores.documents.find(item => item.url === pending).deleted, true);
    assert.deepEqual(snapshot.stores.documents.map(item => item.url).sort(), [captured, failed, pending, newURL]);
  } finally { delete globalThis.indexedDB; }
});

test('version 1 archives import as corpus items and all new archives are version 2', async () => {
  globalThis.indexedDB = new IDBFactory();
  try {
    await legacySnapshot();
    const current = await store.snapshotStoredProject(project);
    const files = await readPortableZIP(await makeProjectArchive(current));
    const data = JSON.parse(await files.get('project.json').text());
    assert.equal(data.version, 2);
    data.version = 1;
    const legacy = data.snapshot.stores.documents.find(item => item.url === captured).doc.extraction;
    Object.assign(legacy, { included: false, inclusionOverride: false });
    data.snapshot.stores.documents = data.snapshot.stores.documents.filter(item => item.url !== pending);
    data.snapshot.stores.meta = data.snapshot.stores.meta.filter(record => record.key !== 'documentOrder');
    const old = await makeStoredZIP([...files].map(([name, blob]) => name === 'project.json'
      ? { name, data: JSON.stringify(data) } : { name, blob }));
    const upgraded = await openProjectArchive(old);
    assert.deepEqual(upgraded.stores.documents.map(item => item.url), [pending, failed, captured]);
    assert.equal(upgraded.stores.documents[0].record.outcome, 'pending');
    assert.equal(upgraded.stores.documents[2].doc.extraction.included, undefined);
    assert.equal(upgraded.stores.documents[2].doc.extraction.inclusionOverride, undefined);
    assert.equal(await upgraded.stores.texts[0].blob.text(), 'edited');
    assert.deepEqual(await openProjectArchive(await makeProjectArchive(upgraded)), upgraded);
  } finally { delete globalThis.indexedDB; }
});
