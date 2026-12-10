import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { IDBFactory } from 'fake-indexeddb';
import { workspace, extracted } from './helpers/workspace.js';
import * as storage from '../src/project-store.js';
import { transaction } from '../src/storage-db.js';
import { checkEditedText } from '../src/text-review.js';
import { countTokens } from '../src/token-count.js';
import { checkLanguage } from '../src/language-detection.js';

const preview = async app => app.openItem();
const edit = async (app, value) => { await app.click('text-review-edit'); await app.input('preview-text', value); };

test('Cancel restores the current edit baseline and exits editing without saving', async () => {
  globalThis.indexedDB = new IDBFactory();
  try {
    const url = 'https://example.org/undo', original = 'Downloaded corpus text';
    const app = await workspace('undo'); await app.input('urls', url); await app.click('start'); await app.click('export');
    await preview(app);
    assert.equal(app.get('text-review-edit').getAttribute('aria-label'), 'Edit text');
    await app.click('text-review-edit');
    assert.equal(app.get('text-review-edit').hidden, true);
    assert.equal(app.get('text-review-cancel-edit').hidden, false);
    await app.click('text-review-cancel-edit');
    assert.equal(app.get('preview-text').readOnly, true, 'Cancel exits editing even without changes');
    await app.click('text-review-edit');
    await app.input('preview-text', 'Unsaved first edit');
    assert.equal(app.beforeUnload(), true);
    await app.click('text-review-cancel-edit');
    assert.equal(app.get('preview-text').value, original);
    assert.equal(app.get('preview-text').readOnly, true);
    assert.equal(app.get('text-review-edit').getAttribute('aria-label'), 'Edit text');
    assert.equal(app.get('text-review-cancel-edit').hidden, true);
    assert.equal(app.get('text-review-save').disabled, true);
    assert.equal(app.beforeUnload(), false);
    assert.equal(app.get('export').disabled, true, 'Cancel does not invalidate the saved corpus');
    assert.equal((await storage.loadWorkspace('undo')).entries[0].doc.editRevision || 0, 0);
    await edit(app, 'Saved first edit'); await app.click('text-review-save');
    assert.equal(app.get('text-review-edit').getAttribute('aria-label'), 'Edit text');
    await app.click('text-review-close'); await preview(app);
    await edit(app, 'Unsaved second edit'); await app.click('text-review-cancel-edit');
    assert.equal(app.get('preview-text').value, 'Saved first edit');
    assert.equal(app.get('preview-text').readOnly, true);
    assert.equal(app.get('text-review-edit').getAttribute('aria-label'), 'Edit text');
    assert.equal(await (await storage.readText('undo', url)).text(), 'Saved first edit');
    assert.equal(await (await storage.readOriginalText('undo', url)).text(), original);
    assert.equal((await storage.loadWorkspace('undo')).entries[0].doc.editRevision, 1);
    await edit(app, 'Saved second edit'); await app.click('text-review-save');
    assert.equal(await (await storage.readText('undo', url)).text(), 'Saved second edit');
  } finally { delete globalThis.indexedDB; }
});

test('edited text persists, updates counts/report, invalidates export and preserves source, baseline and raw PDF in the ZIP', async () => {
  globalThis.indexedDB = new IDBFactory();
  try {
    const baseline = 'Cleaned PDF extraction.', raw = 'Cleaned PDF\nextraction.';
    const app = await workspace('editing', { extractor: async () => ({ ...extracted(baseline), rawText: raw, format: 'pdf' }) });
    const rowActions = current => current.itemRow().children[0].children[2].children;
    await app.input('urls', 'https://example.org/document.pdf');
    assert.equal(rowActions(app).length, 2, 'pending items have no token count');
    await app.click('start'); await app.click('export');
    assert.equal(rowActions(app).at(-3).textContent, '3 tokens');
    assert.equal(rowActions(app).at(-2).getAttribute('aria-label'), 'Open source');
    assert.equal(app.get('export').disabled, true);
    await preview(app); assert.equal(app.get('text-review-dialog').open, true); assert.equal(app.get('preview-text').readOnly, true);
    assert.equal(app.get('text-review-save').disabled, true); assert.equal(app.get('export').disabled, true);
    const edited = 'Edited café 中文 🐱\nSecond paragraph.';
    await edit(app, edited); assert.equal(app.beforeUnload(), true);
    await app.click('text-review-save');
    assert.equal(app.get('preview-text').readOnly, true); assert.equal(app.get('text-review-save').disabled, true);
    assert.match(app.get('text-review-status').textContent, /Text saved in this project/);
    assert.equal(app.get('export').disabled, false); assert.equal(app.beforeUnload(), false);
    let entry = (await storage.loadWorkspace('editing')).entries[0];
    assert.equal(entry.doc.editRevision, 1); assert.ok(entry.doc.editedAt);
    assert.equal(entry.doc.extraction.characters, Array.from(edited).length);
    assert.equal(entry.doc.extraction.tokens, countTokens(edited));
    assert.equal(app.get('corpus-status').textContent, `${countTokens(edited)} tokens ready to export.`);
    assert.equal(rowActions(app).at(-3).textContent, `${countTokens(edited)} tokens`);
    assert.equal(entry.doc.extraction.text, undefined);
    assert.equal(await (await storage.readOriginalText('editing', entry.url)).text(), baseline);
    assert.equal(await (await storage.readRawText('editing', entry.url)).text(), raw);
    assert.equal(await (await storage.readOriginal('editing', entry.doc.filename)).text(), 'source');
    await edit(app, edited + '\nAnother edit.'); await app.click('text-review-save');
    assert.equal(await (await storage.readOriginalText('editing', entry.url)).text(), baseline);
    await app.click('text-review-close'); assert.equal(app.get('text-review-dialog').open, false);
    const reopened = await workspace('editing'); await preview(reopened);
    assert.equal(reopened.get('preview-text').value, edited + '\nAnother edit.');
    await reopened.click('text-review-close'); await reopened.click('export');
    entry = (await storage.loadWorkspace('editing')).entries[0];
    const result = JSON.parse(execFileSync('python3', ['-c', `
import io,sys,json,zipfile,xml.etree.ElementTree as E
with zipfile.ZipFile(io.BytesIO(sys.stdin.buffer.read())) as z:
 text,baseline,raw,original=sys.argv[1:]
 with zipfile.ZipFile(io.BytesIO(z.read('Report.xlsx'))) as report:
  row=E.fromstring(report.read('xl/worksheets/sheet1.xml')).findall('{*}sheetData/{*}row')[1]
  tokens=int(row.findall('{*}c')[2].find('{*}v').text)
 print(json.dumps({'text':z.read(text).decode(), 'baseline':z.read(baseline).decode(), 'raw':z.read(raw).decode(), 'original':z.read(original).decode(), 'tokens':tokens}))
`, entry.doc.textFilename, entry.doc.originalTextFilename, entry.doc.rawTextFilename, entry.doc.filename], { input: Buffer.from(await reopened.archive().arrayBuffer()), encoding: 'utf8' }));
    assert.equal(result.text, edited + '\nAnother edit.\n'); assert.equal(result.baseline, baseline); assert.equal(result.raw, raw + '\n'); assert.equal(result.original, 'source');
    assert.equal(result.tokens, countTokens(edited + '\nAnother edit.')); assert.equal(entry.doc.editRevision, 2);
    await storage.removeDocument('editing', entry.url); assert.ok(await storage.readOriginalText('editing', entry.url));
  } finally { delete globalThis.indexedDB; }
});

test('closing by button or Escape protects dirty edits; empty saves fail without changing stored text', async () => {
  globalThis.indexedDB = new IDBFactory();
  try {
    const app = await workspace('discard'); await app.input('urls', 'https://example.org/'); await app.click('start');
    await preview(app); await edit(app, 'Unsaved edit');
    app.setConfirm(false); await app.click('text-review-close');
    assert.equal(app.get('text-review-dialog').open, true); assert.equal(app.get('preview-text').value, 'Unsaved edit');
    await app.focus(); assert.equal(app.get('preview-text').value, 'Unsaved edit');
    await app.input('preview-text', '   '); await app.click('text-review-save');
    assert.match(app.get('text-review-status').textContent, /Enter some text/); assert.equal(app.get('preview-text').readOnly, false);
    assert.equal(await (await storage.readText('discard', 'https://example.org/')).text(), 'Downloaded corpus text');
    app.setConfirm(true); await app.click('text-review-close');
    assert.equal(app.get('text-review-dialog').open, false); assert.equal(app.beforeUnload(), false);
    await preview(app); assert.equal(app.get('preview-text').value, 'Downloaded corpus text');
    await edit(app, 'Escape edit'); let prevented = false;
    app.get('text-review-dialog').handlers.cancel({ preventDefault() { prevented = true; } });
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(prevented, true); assert.equal(app.get('text-review-dialog').open, false);
  } finally { delete globalThis.indexedDB; }
});

test('legacy baselines backfill on first edit and optimistic revision checks prevent overwriting newer edits', async () => {
  globalThis.indexedDB = new IDBFactory();
  try {
    const app = await workspace('legacy'); await app.input('urls', 'https://example.org/'); await app.click('start');
    const entry = (await storage.loadWorkspace('legacy')).entries[0];
    await transaction(['texts', 'documents'], 'readwrite', tx => {
      const text = tx.objectStore('texts').get(entry.url), document = tx.objectStore('documents').get(entry.url);
      text.onsuccess = () => { delete text.result.originalBlob; tx.objectStore('texts').put(text.result); };
      document.onsuccess = () => { delete document.result.doc.originalTextFilename; delete document.result.doc.editRevision; tx.objectStore('documents').put(document.result); };
    });
    await preview(app); await edit(app, 'My pending edit');
    const other = await checkEditedText(entry.doc.extraction, 'Other window saved text', 'none'); delete other.text;
    await storage.saveEditedText('legacy', entry.url, { filename: entry.doc.filename, revision: 0 }, 'Other window saved text', other);
    await app.click('text-review-save');
    assert.match(app.get('text-review-status').textContent, /changed in another window/);
    assert.equal(app.get('preview-text').value, 'My pending edit'); assert.equal(app.get('preview-text').readOnly, false);
    assert.equal(await (await storage.readText('legacy', entry.url)).text(), 'Other window saved text');
    assert.equal(await (await storage.readOriginalText('legacy', entry.url)).text(), 'Downloaded corpus text');
    await storage.resetStoredProject('next');
    await assert.rejects(storage.saveEditedText('legacy', entry.url, { filename: entry.doc.filename, revision: 1 }, 'stale', other), /project changed/);
  } finally { delete globalThis.indexedDB; }
});

test('editing rechecks language for the new text', async () => {
  const english = 'Renewable energy requires careful planning and reliable electricity networks. Technical terminology describes generation capacity, storage systems and distribution. Translators need clear examples of these expressions in context. '.repeat(5);
  let original = await checkLanguage(extracted(english), 'eng');
  original.languageCheck = { ...original.languageCheck, accepted: true, acceptedAt: 'old' };
  const edited = await checkEditedText(original, english, 'ita');
  assert.ok(['mismatch', 'uncertain'].includes(edited.languageCheck.outcome));
  assert.equal(edited.languageCheck.target, 'ita');
  assert.equal(edited.languageCheck.accepted, undefined);
  assert.equal(edited.languageCheck.acceptedAt, undefined);
});


test('Details recovers failed extraction text while preserving original bytes, baseline, diagnostics and manual edits', async () => {
  globalThis.indexedDB = new IDBFactory();
  try {
    const url='https://example.org/failed.pdf', feedback=[];
    const failure={status:'failed',text:'',characters:0,included:false,extractor:'pdfjs',format:'pdf',warnings:['No extractable text found.'],rawText:'Partial raw PDF stream'};
    const app=await workspace('manual-recovery',{extractor:async()=>failure,onRecoveryFeedback:value=>feedback.push(value)});
    await app.input('urls',url); await app.click('start');
    await transaction(['documents'],'readwrite',tx=>{const store=tx.objectStore('documents'),request=store.get(url); request.onsuccess=()=>{request.result.record.processingIncomplete=true;store.put(request.result);};});
    const before=(await storage.loadWorkspace('manual-recovery')).entries[0];
    await app.openItem();
    assert.equal(app.get('text-review-edit').disabled,false);
    assert.equal(app.get('text-review-edit').getAttribute('aria-label'), 'Paste replacement text');
    await edit(app,'   '); await app.click('text-review-save');
    assert.match(app.get('text-review-status').textContent,/Enter some text/);
    assert.equal((await storage.loadWorkspace('manual-recovery')).entries[0].doc.extraction.status,'failed');
    await app.click('text-review-cancel-edit'); assert.equal(app.get('preview-text').value,'');
    const manual='Copied café 中文 🐱 text.\nSecond paragraph.';
    await edit(app,manual); await app.click('text-review-save');
    let entry=(await storage.loadWorkspace('manual-recovery')).entries[0];
    assert.equal(entry.doc.extraction.status,'ok');
    assert.equal(entry.doc.extraction.characters,Array.from(manual).length); assert.equal(entry.doc.extraction.textSource,'manual');
    assert.equal(entry.doc.extraction.recovery.previousExtraction.status,'failed');
    assert.deepEqual(entry.doc.extraction.recovery.previousExtraction.warnings,failure.warnings);
    assert.equal(entry.doc.extraction.recovery.previousExtraction.text,undefined);
    assert.deepEqual(entry.record,before.record); assert.deepEqual(entry.fileNames,before.fileNames);
    assert.equal(await (await storage.readOriginal('manual-recovery',entry.doc.filename)).text(),'source');
    assert.equal(await (await storage.readOriginalText('manual-recovery',url)).text(),'');
    assert.equal(await (await storage.readRawText('manual-recovery',url)).text(),'Partial raw PDF stream');
    assert.deepEqual(app.itemRows().map(app.itemStatus), ['ready']);
    assert.equal(app.get('text-review-status').textContent,'Text recovered');
    assert.equal(feedback.at(-1).tone,'success');
    await app.click('text-review-close'); await app.click('start'); assert.equal(app.fetched.length,1);
    await assert.rejects(storage.saveFailure('manual-recovery',{url,outcome:'error',error:'Late retry'}),/manual text edits/);
    await assert.rejects(storage.saveDocument('manual-recovery',{url,filename:'pages/retry.pdf'}, {...entry.doc,filename:'pages/retry.pdf',extraction:{...failure}},new Blob(['replacement'])),/manual text edits/);
    assert.equal(await (await storage.readText('manual-recovery',url)).text(),manual);
    await app.click('export');
    const exported=JSON.parse(execFileSync('python3',['-c',`
import io,sys,json,zipfile
with zipfile.ZipFile(io.BytesIO(sys.stdin.buffer.read())) as z:
 text,baseline,original=sys.argv[1:]
 print(json.dumps({'text':z.read(text).decode(),'baseline':z.read(baseline).decode(),'original':z.read(original).decode()}))
`,entry.doc.textFilename,entry.doc.originalTextFilename,entry.doc.filename],{input:Buffer.from(await app.archive().arrayBuffer()),encoding:'utf8'}));
    assert.equal(exported.text,manual+'\n'); assert.equal(exported.baseline,''); assert.equal(exported.original,'source');
  } finally {delete globalThis.indexedDB;}
});

test('manual recovery checks language, clears failed-text decisions, and enforces the edit limit', async () => {
  const english='Renewable energy requires careful planning and reliable electricity networks. Technical terminology describes generation capacity, storage systems and distribution. Translators need clear examples of these expressions in context. '.repeat(5);
  const failure={status:'failed',included:false,characters:0,warnings:['Readability did not find main content'],languageCheck:{accepted:true,inclusionBeforeCheck:false}};
  const match=await checkEditedText(failure,english,'eng');
  assert.equal(match.status,'ok');
  assert.equal(match.languageCheck.accepted, undefined);
  assert.equal((await checkEditedText(failure,english,'none')).languageCheck.outcome, 'disabled');
  const mismatch=await checkEditedText(failure,english,'ita');
  assert.equal(mismatch.status,'ok'); assert.ok(['mismatch','uncertain'].includes(mismatch.languageCheck.outcome));
  await assert.rejects(checkEditedText(failure,english,'none',{editCharacters:5}),/character limit/);
});

test('legacy saved text gains tokens without changing its character count or edit revision', async () => {
  globalThis.indexedDB = new IDBFactory();
  try {
    const id = 'legacy-tokens', url = 'https://example.test/tokens';
    const text = 'Caffè, 中文! 42 😀';
    const app = await workspace(id, { extractor: async () => extracted(text) });
    await app.input('urls', url);
    await app.click('start');
    await transaction(['documents'], 'readwrite', tx => {
      const documents = tx.objectStore('documents'), request = documents.get(url);
      request.onsuccess = () => {
        const entry = request.result;
        delete entry.doc.extraction.tokens;
        documents.put(entry);
      };
    });
    const reopened = await workspace(id);
    assert.equal(reopened.get('corpus-status').textContent, '3 tokens ready to export.');
    const { entry } = await storage.readTextSnapshot(id, url);
    assert.equal(entry.doc.extraction.tokens, 3);
    assert.equal(entry.doc.extraction.characters, Array.from(text).length);
    assert.equal(entry.doc.editRevision, 0);
  } finally { delete globalThis.indexedDB; }
});

test('token counts include word-like segments and exclude punctuation, emoji and whitespace', () => {
  assert.equal(countTokens('   — ? 😀 \n'), 0);
  assert.equal(countTokens('Caffè, 中文! 42 😀'), 3);
  assert.equal(countTokens("don't stop."), 2);
  assert.equal(countTokens('word '.repeat(4000)), 4000);
});
