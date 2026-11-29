// Check the actual browser download, not only an in-memory ZIP read.
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { readFile } = require('node:fs/promises');
const { join } = require('node:path');

async function checkProjectDownload({ page, name, origin, downloads }) {
  const helper = await page.context().newPage(); await helper.goto(`${origin}/about.html`);
  const project = await helper.evaluate(async () => {
    const s = await import('./project-store.js');
    const project = (await s.storedProjectState()).project;
    const url = 'https://example.test/large', filename = 'pages/large.bin';
    await s.saveDocument(project.id, { url, filename, outcome: 'downloaded' }, { url, filename, textFilename: 'corpus/large.txt', extraction: { status: 'ok', warnings: [], characters: 7, included: true, text: 'content' } }, new Blob([new Uint8Array(12 * 1024 * 1024 + 7).fill(90)]));
    return project;
  });
  await page.exposeFunction('prepareSavedProject', () => helper.evaluate(async () => {
    const s = await import('./project-store.js'), { stageProject } = await import('./project-transfer.js');
    const project = (await s.storedProjectState()).project;
    return { ok: true, token: await stageProject(await s.snapshotStoredProject(project)) };
  }));
  await page.setContent('<button id="save-project">Save Project</button><input id="project-file-picker" type="file" hidden><div id="project-save-feedback"><p id="project-file-status"></p><button id="project-download-again" hidden>Download again</button></div>');
  await page.evaluate(async project => {
    globalThis.chrome = { runtime: { sendMessage: message => {
      if (message.type !== 'prepare-project-save') throw new Error('Unexpected request');
      return globalThis.prepareSavedProject();
    } } };
    const { initPortableUI } = await import('./portable-ui.js');
    const saveButton = document.getElementById('save-project');
    const ui = initPortableUI({ getProject: () => project, isBusy: () => false, isDirty: () => false, flush: async () => {}, exclusive: task => task(), onBusy: busy => { saveButton.disabled = busy; }, version: 'test' });
    saveButton.addEventListener('click', () => ui.save().catch(error => { document.getElementById('project-file-status').textContent = error.message; }));
  }, project);
  const pending = page.waitForEvent('download'); await page.click('#save-project'); const download = await pending;
  assert.equal(await download.failure(), null, `${name}: download must complete, not leave a .part file`);
  assert.ok(download.suggestedFilename().endsWith('.bootcat'));
  const path = join(downloads, `${name}.bootcat`); await download.saveAs(path);
  execFileSync('python3', ['-c', "import sys,zipfile,json,datetime; z=zipfile.ZipFile(sys.argv[1]); t=datetime.datetime.fromisoformat(json.loads(z.read('project.json'))['savedAt'].replace('Z','+00:00')).astimezone(); expected=(t.year,t.month,t.day,t.hour,t.minute,t.second//2*2); assert all(i.date_time==expected for i in z.infolist())", path]);
  await page.waitForFunction(() => document.querySelector('#project-save-feedback').classList.contains('saved'));
  assert.equal(await page.locator('#save-project').isDisabled(), true);
  const { openProjectArchive } = await import('../../src/portable-project.js');
  const archive = await openProjectArchive(new Blob([await readFile(path)]));
  const original = archive.stores.files.find(record => record.name === 'pages/large.bin').blob;
  assert.equal(original.size, 12 * 1024 * 1024 + 7); assert.equal(await original.slice(-7).text(), 'ZZZZZZZ');
  assert.equal(await page.evaluate(async () => {
    return new Promise((resolve, reject) => { const r = indexedDB.open('bootcat-project-transfer'); r.onerror = () => reject(r.error); r.onsuccess = () => { const db = r.result, tx = db.transaction('transfers'); const count = tx.objectStore('transfers').count(); count.onsuccess = () => resolve(count.result); tx.oncomplete = () => db.close(); }; });
  }), 0, 'temporary snapshot cleanup completes without invalidating downloaded originals');
  await helper.close();
}
module.exports = { checkProjectDownload };
