import { test } from 'node:test';
import assert from 'node:assert/strict';
import { IDBFactory } from 'fake-indexeddb';
import * as storage from '../src/project-store.js';
import { stageProject } from '../src/project-transfer.js';
import { initPortableUI } from '../src/portable-ui.js';

class Element {
  constructor() { this.textContent = ''; this.hidden = false; this.disabled = false; this.handlers = {}; const classes = new Set(); this.classList = { toggle: (name, enabled) => enabled ? classes.add(name) : classes.delete(name), contains: name => classes.has(name) }; }
  addEventListener(type, fn) { this.handlers[type] = fn; }
  remove() {}
}
test('project save feedback clears after five seconds and unlocks Save Project', async () => {
  globalThis.indexedDB = new IDBFactory();
  const previousDocument = globalThis.document, previousChrome = globalThis.chrome, previousTimer = globalThis.setTimeout;
  const previousCreate = URL.createObjectURL, previousRevoke = URL.revokeObjectURL;
  const project = { id: 'save-feedback', name: 'Test project', language: 'none', nameConfirmed: true }, local = { collections: [] };
  let elements, fail = false, downloads = 0, dismiss;
  const get = id => elements.get(id) || (elements.set(id, new Element()), elements.get(id));
  function open() {
    elements = new Map();
    globalThis.document = { getElementById: get, body: { append() {} }, createElement() { const link = new Element(); link.click = () => { downloads++; }; return link; } };
    return initPortableUI({ getProject: () => project, isBusy: () => false, isDirty: () => false, flush: async () => {}, exclusive: task => task(), onBusy() {}, version: '2.1.0' });
  }
  globalThis.chrome = { runtime: { sendMessage: async () => {
    if (fail) throw new Error('Download preparation failed');
    const snapshot = await storage.snapshotStoredProject(project);
    snapshot.stores.meta = snapshot.stores.meta.map(record => record.key === 'searches' ? { key: 'searches', collections: local.collections } : record);
    return { ok: true, token: await stageProject(snapshot) };
  } }, storage: { local: { get: async key => ({ [key]: local[key] }), set: async patch => Object.assign(local, patch) }, onChanged: { addListener() {} } } };
  globalThis.setTimeout = (callback, delay, ...args) => {
    if (delay === 5000) { dismiss = callback; return; }
    const timer = previousTimer(callback, delay, ...args); timer.unref(); return timer;
  };
  URL.createObjectURL = () => 'blob:fixture'; URL.revokeObjectURL = () => {};
  try {
    await storage.resetStoredProject(project.id, {}, project);
    const ui = open();
    await ui.save();
    assert.equal(downloads, 1);
    assert.equal(ui.isSaved(), true);
    assert.equal(get('save-project').disabled, true);
    assert.equal(get('project-file-status').textContent, 'Project saved as “Test project.bootcat”. You’ll find it in your Downloads folder.');
    assert.equal(await ui.save(), false);
    await storage.saveDraft(project.id, { seeds: 'new seed' });
    dismiss();
    assert.equal(ui.isSaved(), false);
    assert.equal(get('project-file-status').textContent, '');
    assert.equal(get('save-project').disabled, false);
    await ui.save();
    assert.equal(downloads, 2);
    const reopened = open();
    assert.equal(reopened.isSaved(), false);
    assert.equal(get('project-file-status').textContent, '');
    fail = true;
    await assert.rejects(reopened.save(), /Download preparation failed/);
    assert.equal(get('save-project').disabled, false);
    assert.match(get('project-file-status').textContent, /Could not save project/);
  } finally {
    globalThis.document = previousDocument; globalThis.chrome = previousChrome; globalThis.setTimeout = previousTimer;
    URL.createObjectURL = previousCreate; URL.revokeObjectURL = previousRevoke; delete globalThis.indexedDB;
  }
});
