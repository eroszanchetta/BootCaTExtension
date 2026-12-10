import { INITIAL_LANGUAGE_DETECTOR } from './language-strategies.js';
import { validateCorpusOptions } from './corpus-options.js';
import { applyCorpusFilters } from './document-assessment.js';
import { manualActions } from './manual-intervention.js';
import { LEGACY_SEARCH_ENGINE } from './search-engine-options.js';
import { DEFAULT_EXCLUDED_SITES } from './search-filters.js';
import { transaction, STORES } from './storage-db.js';
import { parseURLs } from './core.js';
import { orderedCorpusItems, cleanLegacyExtraction } from './corpus-items.js';
import { countTokens, storedTokenCount } from './token-count.js';
const initialDraft = (defaults = {}) => ({ key: 'draft', urls: '', query: '', engine: defaults.engine ?? LEGACY_SEARCH_ENGINE, ...validateCorpusOptions({ ...defaults, languageDetector: defaults.languageDetector ?? INITIAL_LANGUAGE_DETECTOR }), optionsRevision: 0, seenCollections: [], seeds: '', tupleLength: '3', tupleCount: '10', tuples: '', preparedQueries: [], preparedQueryBases: null, preparedFilters: null, queriesEdited: false, searchFileType: '', searchSite: '', excludedSites: (defaults.excludedSites ?? DEFAULT_EXCLUDED_SITES).join('\n') });
const initialBatch = () => ({ key: 'batch', startedAt: null, state: 'idle', processed: 0, total: 0, nextFileIndex: 0, storedBytes: 0, lastStatus: 'Ready when you are.' });
function saveOrderedEntry(tx, entry) {
  const meta = tx.objectStore('meta'), documents = tx.objectStore('documents');
  const draft = meta.get('draft'), order = meta.get('documentOrder');
  order.onsuccess = () => {
    if (entry.doc) entry.doc.extraction = applyCorpusFilters(cleanLegacyExtraction(entry.doc.extraction), validateCorpusOptions(draft.result));
    const save = urls => {
      if (!urls.includes(entry.url)) urls.push(entry.url);
      if (!order.result || urls.length !== order.result.urls.length)
        meta.put({ key: 'documentOrder', urls });
      entry.listPosition = urls.indexOf(entry.url);
      documents.put(entry);
    };
    if (order.result) save([...order.result.urls]);
    else {
      const existing = documents.getAll();
      existing.onsuccess = () => save(orderedCorpusItems(
        parseURLs(draft.result?.urls || '').urls, existing.result,
      ).map(item => item.url));
    }
  };
}

function saveURLItems(tx, urls, { removePending = false, reorder = false, onSaved } = {}) {
  const docs = tx.objectStore('documents'), meta = tx.objectStore('meta');
  const order = meta.get('documentOrder'), entries = docs.getAll();
  entries.onsuccess = () => {
    const listed = new Set(urls);
    const kept = entries.result.filter(entry => {
      if (!removePending || entry.deleted || listed.has(entry.url) || entry.record.outcome !== 'pending') return true;
      docs.delete(entry.url);
      return false;
    });
    const previous = order.result?.urls || [];
    const hidden = new Set(kept.filter(item => item.deleted).map(item => item.url));
    const remaining = [...urls, ...previous.filter(url => !listed.has(url) && !hidden.has(url))];
    let index = 0;
    const reordered = previous.map(url => hidden.has(url) ? url : remaining[index++]).filter(Boolean);
    const items = orderedCorpusItems(urls, kept, reorder ? [...reordered, ...remaining.slice(index)] : previous);
    const existing = new Set(kept.map(entry => entry.url));
    for (const item of items) if (!existing.has(item.url)) docs.add(item);
    meta.put({ key: 'documentOrder', urls: items.map(item => item.url) });
    onSaved?.(items);
  };
}
function seed(tx, projectId, defaults, project) {
  const store = tx.objectStore('meta');
  store.put({ key: 'active', projectId, ...(project ? { project } : {}) }); store.put(initialDraft(defaults)); store.put(initialBatch()); store.put({ key: 'searches', collections: [] }); store.put({ key: 'documentOrder', urls: [] });
}
export function ensureStoredProject(projectId, defaults) {
  if (!projectId) throw new Error('Project identity is missing. Reopen BootCaT.');
  return transaction(['meta'], 'readwrite', (tx, done, fail) => {
    const request = tx.objectStore('meta').get('active');
    request.onsuccess = () => {
      if (!request.result) seed(tx, projectId, defaults);
      else if (request.result.projectId !== projectId) fail(new Error('The project changed. Reopen BootCaT.'));
    };
  });
}
export function resetStoredProject(projectId, defaults, project) {
  if (!projectId) throw new Error('Project identity is missing.');
  return transaction(STORES, 'readwrite', tx => {
    for (const name of STORES) tx.objectStore(name).clear();
    seed(tx, projectId, defaults, project);
  });
}
// Keep an explicit inactive marker: stale windows cannot seed a closed project,
// and a restart between database deletion and storage.local notification is safe.
export function closeStoredProject(projectId) {
  return projectTransaction(projectId, STORES, 'readwrite', tx => {
    for (const name of STORES) tx.objectStore(name).clear();
    tx.objectStore('meta').put({ key: 'active', projectId: null });
  });
}
export function storedProjectState() {
  return transaction(['meta'], 'readonly', (tx, done) => { const request = tx.objectStore('meta').get('active'); request.onsuccess = () => done(request.result); });
}
function projectTransaction(projectId, names, mode, operation) {
  return transaction([...new Set(['meta', ...names])], mode, (tx, done, fail) => {
    const request = tx.objectStore('meta').get('active');
    request.onsuccess = () => {
      if (!projectId || request.result?.projectId !== projectId) { fail(new Error('The project changed. Reopen BootCaT.')); return; }
      try { operation(tx, done, fail); } catch (error) { fail(error); }
    };
  });
}
function readWorkspace(projectId) {
  return projectTransaction(projectId, ['documents'], 'readonly', (tx, done) => {
    const results = {};
    for (const key of ['draft', 'batch', 'searches', 'corpusExport', 'deleteRevision', 'documentOrder']) {
      const request = tx.objectStore('meta').get(key);
      request.onsuccess = () => { results[key] = request.result; };
    }
    const docs = tx.objectStore('documents').getAll();
    docs.onsuccess = () => {
      const order = results.documentOrder?.urls || parseURLs(results.draft?.urls || '').urls;
      results.items = orderedCorpusItems([], docs.result, order);
      // The separate document view still consumes attempted items during the UI transition.
      results.entries = results.items.filter(item => !item.deleted && item.record.outcome !== 'pending');
    };
    done(results);
  });
}
export async function loadWorkspace(projectId) {
  const saved = await readWorkspace(projectId);
  const missing = saved.entries.filter(({ doc }) => doc?.extraction.status === 'ok' && storedTokenCount(doc.extraction) === null);
  if (!missing.length) return saved;

  const counts = [];
  for (const { url } of missing) {
    const { entry, blob } = await readTextSnapshot(projectId, url);
    const doc = entry?.doc;
    if (!blob || doc?.extraction.status !== 'ok' || entry.deleted || storedTokenCount(doc.extraction) !== null) continue;
    counts.push({ url, filename: doc.filename, revision: doc.editRevision || 0, tokens: countTokens(await blob.text()) });
  }
  if (counts.length) {
    await projectTransaction(projectId, ['documents'], 'readwrite', (tx, done) => {
      const documents = tx.objectStore('documents');
      for (const { url, filename, revision, tokens } of counts) {
        const request = documents.get(url);
        request.onsuccess = () => {
          const entry = request.result, doc = entry?.doc;
          // Another window may have edited, replaced, or removed the text.
          if (!doc || entry.deleted || doc.filename !== filename || (doc.editRevision || 0) !== revision ||
              doc.extraction.status !== 'ok' || storedTokenCount(doc.extraction) !== null) return;
          doc.extraction.tokens = tokens;
          documents.put(entry);
        };
      }
      done();
    });
  }
  return readWorkspace(projectId);
}
// Inspect only document metadata and pending capture keys, never original/text Blobs.
// One transaction covers inbox-to-corpus handoff without a temporary false negative.
export function hasStoredPage(projectId, url) {
  const canonical = value => { try { const parsed = new URL(value); if (!/^https?:$/.test(parsed.protocol)) return null; parsed.hash = ''; return parsed.href; } catch { return null; } };
  const target = canonical(url);
  return projectTransaction(projectId, ['documents', 'pages'], 'readonly', (tx, done) => {
    if (!target) { done(false); return; }
    let found = false, remaining = 2;
    const finish = () => { if (!--remaining) done(found); };
    const documents = tx.objectStore('documents').openCursor();
    documents.onsuccess = () => {
      const cursor = documents.result;
      if (!cursor || found) { finish(); return; }
      const entry = cursor.value;
      if (!entry.deleted && entry.doc && ['downloaded', 'captured', 'manual'].includes(entry.record.outcome) && !entry.record.processingIncomplete && [entry.url, entry.record.finalURL, entry.doc.url].some(value => canonical(value) === target)) {
        found = true; finish();
      } else cursor.continue();
    };
    const pending = tx.objectStore('pages').openKeyCursor();
    pending.onsuccess = () => {
      const cursor = pending.result;
      if (!cursor || found) { finish(); return; }
      if (canonical(cursor.key) === target) { found = true; finish(); } else cursor.continue();
    };
  });
}
export function saveDraft(projectId, patch, { appendURLs } = {}) {
  const changesURLs = Object.hasOwn(patch, 'urls') || !!appendURLs;
  return projectTransaction(projectId, changesURLs ? ['documents'] : [], 'readwrite', (tx, done) => {
    const store = tx.objectStore('meta'), request = store.get('draft');
    request.onsuccess = () => {
      const next = { ...request.result };
      for (const key of ['urls', 'query', 'engine', 'extractor', 'seenCollections', 'seeds', 'tupleLength', 'tupleCount', 'tuples', 'preparedQueries', 'preparedQueryBases', 'preparedFilters', 'queriesEdited', 'searchFileType', 'searchSite', 'excludedSites']) if (Object.hasOwn(patch, key)) next[key] = patch[key];
      if (appendURLs) {
        const existing = new Set(parseURLs(request.result.urls).urls);
        next.urls = [request.result.urls.trimEnd(), ...appendURLs.filter(url => !existing.has(url))]
          .filter(Boolean).join('\n');
      }
      store.put(next);
      if (changesURLs) {
        saveURLItems(tx, parseURLs(next.urls).urls, {
          removePending: true,
          onSaved: items => {
            const deleted = new Set(items.filter(item => item.deleted).map(item => item.url));
            if (deleted.size) {
              next.urls = next.urls.split(/\r?\n/).filter(line => !deleted.has(parseURLs(line).urls[0])).join('\n');
              store.put(next);
            }
            done({ ...next, items });
          },
        });
      } else done(next);
    };
  });
}
export function includeSavedCapturesInURLList(projectId) {
  return projectTransaction(projectId, ['documents'], 'readwrite', tx => {
    const meta = tx.objectStore('meta'), draft = meta.get('draft');
    const entries = tx.objectStore('documents').getAll();
    entries.onsuccess = () => {
      const current = draft.result;
      const listed = new Set(parseURLs(current.urls).urls);
      const captured = entries.result
        .filter(entry => !entry.deleted && entry.doc && entry.record.outcome === 'captured' && !listed.has(entry.url))
        .sort((a, b) => a.listPosition - b.listPosition);
      if (captured.length) {
        current.urls = [current.urls.trimEnd(), ...captured.map(entry => entry.url)].filter(Boolean).join('\n');
        meta.put(current);
      }
    };
  });
}
export function saveBatch(projectId, patch, collections) {
  return projectTransaction(projectId, [], 'readwrite', tx => {
    const store = tx.objectStore('meta'), request = store.get('batch');
    request.onsuccess = () => store.put({ ...request.result, ...patch, key: 'batch' });
    if (collections) store.put({ key: 'searches', collections });
  });
}
export function allocateFileIndex(projectId) {
  return projectTransaction(projectId, [], 'readwrite', (tx, done) => {
    const store = tx.objectStore('meta'), request = store.get('batch');
    request.onsuccess = () => {
      const batch = request.result; done(batch.nextFileIndex++); store.put(batch);
    };
  });
}
// Commit original bytes, extracted text, metadata and progress together. No
// document is shown as saved until this transaction has completed successfully.
export function saveDocument(projectId, record, document, original, { advance = false, addToURLList = false } = {}) {
  const { text, rawText, ...extraction } = document.extraction;
  if (extraction.status === 'ok') extraction.tokens = countTokens(text || '');
  const doc = { ...document, extraction, editRevision: 0, ...(extraction.status === 'ok' ? { originalTextFilename: document.filename.replace(/^pages\//, 'raw-text/').replace(/\.[^.]+$/, '.txt') } : {}), ...(typeof rawText === 'string' ? { rawTextFilename: document.filename.replace(/^pages\//, 'raw-pdf/').replace(/\.[^.]+$/, '.txt') } : {}) };
  const blob = original instanceof Blob ? original : new Blob([original]);
  return projectTransaction(projectId, ['documents', 'files', 'texts'], 'readwrite', (tx, done, fail) => {
    const documents = tx.objectStore('documents'), request = documents.get(record.url);
    request.onsuccess = () => {
      const previous = request.result;
      if (previous?.deleted) { fail(new Error('Restore this item before saving a document.')); return; }
      if (previous?.doc?.editRevision > 0) { fail(new Error('This document has manual text edits. They were kept. Remove the document before replacing its original.')); return; }
      const entry = { url: record.url, record: { ...record }, doc, fileNames: [...(previous?.fileNames || []), record.filename], originalBytes: (previous?.originalBytes || 0) + blob.size };
      if (previous?.record && previous.record.outcome !== 'pending') entry.record.previousAttempt = previous.record;
      entry.doc.manualInterventions = [...new Set([...manualActions(previous || {}), ...manualActions(entry)])];
      saveOrderedEntry(tx, entry);
      tx.objectStore('files').add({ name: record.filename, blob });
      const textBlob = new Blob([text || ''], { type: 'text/plain;charset=utf-8' });
      tx.objectStore('texts').put({ url: record.url, blob: textBlob, ...(extraction.status === 'ok' ? { originalBlob: textBlob } : {}), ...(typeof rawText === 'string' ? { rawBlob: new Blob([rawText], { type: 'text/plain;charset=utf-8' }) } : {}) });
      const meta = tx.objectStore('meta'), batchRequest = meta.get('batch');
      batchRequest.onsuccess = () => {
        const batch = batchRequest.result;
        batch.storedBytes += blob.size; if (advance) batch.processed++;
        meta.put(batch);
      };
      if (addToURLList) {
        const draft = meta.get('draft');
        draft.onsuccess = () => {
          const value = draft.result;
          if (!parseURLs(value.urls).urls.includes(record.url)) {
            value.urls = [value.urls.trimEnd(), record.url].filter(Boolean).join('\n');
            meta.put(value);
          }
        };
      }
      done(entry);
    };
  });
}
export function saveFailure(projectId, record, { advance = true } = {}) {
  return projectTransaction(projectId, ['documents'], 'readwrite', (tx, done, fail) => {
    const documents = tx.objectStore('documents'), request = documents.get(record.url);
    request.onsuccess = () => {
      if (request.result?.deleted) { fail(new Error('This item was deleted.')); return; }
      if (request.result?.doc?.editRevision > 0) { fail(new Error('This document has manual text edits. They were kept.')); return; }
      const entry = { url: record.url, record, doc: null, fileNames: request.result?.fileNames || [], originalBytes: request.result?.originalBytes || 0 };
      if (request.result?.record && request.result.record.outcome !== 'pending') entry.record.previousAttempt = request.result.record;
      saveOrderedEntry(tx, entry); done(entry);
      const meta = tx.objectStore('meta'), batch = meta.get('batch');
      batch.onsuccess = () => { const value = batch.result; if (advance) value.processed++; meta.put(value); };
    };
  });
}
// Compare the original filename to avoid attaching a result to a replaced document.
export function saveLanguageCheck(projectId, url, filename, languageCheck, { revision } = {}) {
  return projectTransaction(projectId, ['documents'], 'readwrite', (tx, done, fail) => {
    const store = tx.objectStore('documents'), request = store.get(url);
    request.onsuccess = () => {
      const entry = request.result;
      if (!entry?.doc || entry.deleted || entry.doc.filename !== filename || (revision !== undefined && (entry.doc.editRevision || 0) !== revision)) { fail(new Error('Document changed. Reopen its details and try again.')); return; }
      entry.doc.extraction.languageCheck = languageCheck;
      saveOrderedEntry(tx, entry); done(entry);
    };
  });
}
export function saveCorpusOptions(projectId, values, revision) {
  const options = validateCorpusOptions(values);
  return projectTransaction(projectId, ['documents'], 'readwrite', (tx, done, fail) => {
    const meta = tx.objectStore('meta'), request = meta.get('draft');
    request.onsuccess = () => {
      const draft = request.result;
      if ((draft.optionsRevision || 0) !== revision) { fail(new Error('Project settings changed in another window. Close and reopen Settings.')); return; }
      Object.assign(draft, options, { optionsRevision: revision + 1 }); meta.put(draft);
      const docs = tx.objectStore('documents'), all = docs.getAll();
      all.onsuccess = () => {
        for (const entry of all.result) if (entry.doc) { entry.doc.extraction = applyCorpusFilters(entry.doc.extraction, options); docs.put(entry); }
      };
      done({ options, revision: draft.optionsRevision });
    };
  });
}

export const deletionKey = value => { try { const url = new URL(value); url.hash = ''; return 'deleted:' + url.href; } catch { return 'deleted:' + value; } };
export function getDeletionVersion(projectId, url) {
  return projectTransaction(projectId, [], 'readonly', (tx, done) => {
    const request = tx.objectStore('meta').get(deletionKey(url)); request.onsuccess = () => done(request.result?.version || 0);
  });
}
export function readDownloadTarget(projectId, url) {
  return projectTransaction(projectId, ['documents'], 'readonly', (tx, done) => {
    const target = {}, entry = tx.objectStore('documents').get(url), deleted = tx.objectStore('meta').get(deletionKey(url));
    entry.onsuccess = () => { target.entry = entry.result; };
    deleted.onsuccess = () => { target.deletedVersion = deleted.result?.version || 0; };
    done(target);
  });
}
export function replaceProjectURLs(projectId, expected, next) {
  return updateProjectURLs(projectId, { expected, next });
}

export function removeDocument(projectId, url) {
  return updateProjectURLs(projectId, { url });
}

export function restoreCorpusItem(projectId, url) {
  return updateProjectURLs(projectId, { url, restore: true });
}

function updateProjectURLs(projectId, { url, expected, next, restore = false }) {
  return projectTransaction(projectId, ['documents', 'pages'], 'readwrite', (tx, done, fail) => {
    const meta = tx.objectStore('meta'), docs = tx.objectStore('documents');
    const draft = meta.get('draft'), revision = meta.get('deleteRevision'), order = meta.get('documentOrder');
    const entries = docs.getAll();
    entries.onsuccess = () => {
      const current = draft.result;
      if (!url && current.urls !== expected) {
        fail(new Error('The URL list changed. Reopen Edit URLs and try again.'));
        return;
      }
      const byURL = new Map(entries.result.map(entry => [entry.url, entry]));
      const listed = parseURLs(current.urls).urls;
      const nextURLs = url ? [] : parseURLs(next).urls;
      const nextSet = new Set(nextURLs);
      const removed = url ? (restore ? [] : [url]) : listed.filter(value => !nextSet.has(value));
      const aliases = new Set();
      for (const target of removed) {
        const entry = byURL.get(target);
        if (!entry || entry.deleted) continue;
        docs.put({ ...entry, deleted: true });
        aliases.add(target);
        if (entry.record.finalURL) aliases.add(entry.record.finalURL);
      }
      if (aliases.size) {
        const version = (revision.result?.value || 0) + 1;
        meta.put({ key: 'deleteRevision', value: version });
        const keys = new Set([...aliases].map(deletionKey));
        for (const key of keys) meta.put({ key, version });
        const pages = tx.objectStore('pages'), cursor = pages.openKeyCursor();
        cursor.onsuccess = () => {
          if (!cursor.result) return;
          if (keys.has(deletionKey(cursor.result.key))) pages.delete(cursor.result.key);
          cursor.result.continue();
        };
      }
      if (!url || restore) {
        const restored = url ? [url] : nextURLs;
        for (const target of restored) {
          const entry = byURL.get(target);
          if (entry?.deleted) {
            const { deleted, ...active } = entry;
            docs.put(active);
          }
        }
      }
      if (restore && byURL.get(url)?.deleted) {
        const active = new Set([...listed, url]);
        current.urls = (order.result?.urls || [...active]).filter(value => active.has(value)).join('\n');
      } else if (!restore) {
        current.urls = url ? current.urls.split(/\r?\n/).filter(line => parseURLs(line).urls[0] !== url).join('\n') : next;
      }
      meta.put(current);
      saveURLItems(tx, parseURLs(current.urls).urls, {
        reorder: !url,
        onSaved: items => done({ urls: current.urls, removed, items }),
      });
    };
  });
}
function readBlob(projectId, storeName, key, field = 'blob') {
  return projectTransaction(projectId, [storeName], 'readonly', (tx, done) => {
    const request = tx.objectStore(storeName).get(key);
    request.onsuccess = () => done(request.result?.[field] || null);
  });
}
export const readOriginal = (id, name) => readBlob(id, 'files', name);
export const readText = (id, url) => readBlob(id, 'texts', url);
export const readRawText = (id, url) => readBlob(id, 'texts', url, 'rawBlob');

// Read text and its identity together, so a preview can later detect replacement
// or an edit committed in another workspace while its dialog was open.
export function readTextSnapshot(projectId, url) {
  return projectTransaction(projectId, ['documents', 'texts'], 'readonly', (tx, done) => {
    const snapshot = {};
    const doc = tx.objectStore('documents').get(url), text = tx.objectStore('texts').get(url);
    doc.onsuccess = () => { snapshot.entry = doc.result; };
    text.onsuccess = () => { snapshot.blob = text.result?.blob; };
    done(snapshot);
  });
}
export function readOriginalText(projectId, url) {
  return projectTransaction(projectId, ['texts'], 'readonly', (tx, done) => {
    const request = tx.objectStore('texts').get(url);
    request.onsuccess = () => done(request.result?.originalBlob || request.result?.blob || null);
  });
}
export function saveManualText(projectId, url, expectedRecord, text, extraction) {
  const tokens = countTokens(text);
  return projectTransaction(projectId, ['documents', 'texts'], 'readwrite', (tx, done, fail) => {
    const request = tx.objectStore('documents').get(url);
    request.onsuccess = () => {
      const entry = request.result;
      if (!entry || entry.doc || entry.deleted || JSON.stringify(entry.record) !== JSON.stringify(expectedRecord)) {
        fail(new Error('This item changed in another window. Copy your text before closing, then reopen the item.'));
        return;
      }
      const name = `manual-${crypto.randomUUID()}.txt`;
      const textFilename = `corpus/${name}`;
      entry.doc = {
        url, filename: textFilename, textFilename, originalTextFilename: `raw-text/${name}`,
        extraction: { ...extraction, tokens }, editRevision: 1, editedAt: new Date().toISOString(), manualInterventions: ['manual-text']
      };
      entry.record = {
        url, outcome: 'manual', ...(entry.record.outcome === 'pending' ? {} : { previousAttempt: entry.record })
      };
      const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
      tx.objectStore('texts').put({ url, blob, originalBlob: blob });
      saveOrderedEntry(tx, entry); done(entry);
    };
  });
}
export function saveEditedText(projectId, url, expected, text, extraction) {
  const tokens = countTokens(text);
  return projectTransaction(projectId, ['documents', 'texts'], 'readwrite', (tx, done, fail) => {
    const documents = tx.objectStore('documents'), request = documents.get(url);
    request.onsuccess = () => {
      const entry = request.result;
      if (!entry?.doc || entry.deleted || entry.doc.filename !== expected.filename || (entry.doc.editRevision || 0) !== expected.revision) {
        fail(new Error('This document changed in another window. Your edits have not been saved. Copy them before closing, then reopen the document.')); return;
      }
      const texts = tx.objectStore('texts'), original = texts.get(url);
      original.onsuccess = () => {
        if (!original.result?.blob) { fail(new Error('The saved document text is missing. Your edits have not been saved.')); return; }
        // Legacy records acquire their baseline atomically on the first edit.
        texts.put({ ...original.result, originalBlob: original.result.originalBlob || original.result.blob, blob: new Blob([text], { type: 'text/plain;charset=utf-8' }) });
        entry.doc.manualInterventions = [...new Set([...manualActions(entry), entry.doc.extraction.status === 'ok' ? 'text-edit' : 'manual-text'])];
        entry.doc.extraction = { ...extraction, tokens };
        entry.doc.editRevision = (entry.doc.editRevision || 0) + 1;
        entry.doc.editedAt = new Date().toISOString();
        entry.doc.originalTextFilename ||= entry.doc.filename.replace(/^pages\//, 'raw-text/').replace(/\.[^.]+$/, '.txt');
        saveOrderedEntry(tx, entry); done(entry);
      };
    };
  });
}

export function storedProjectId() {
  return transaction(['meta'], 'readonly', (tx, done) => { const request = tx.objectStore('meta').get('active'); request.onsuccess = () => done(request.result?.projectId); });
}

// This receipt describes the downloaded snapshot, not a new project content edit.
export function saveCorpusExport(projectId, receipt) {
  return projectTransaction(projectId, [], 'readwrite', tx => {
    tx.objectStore('meta').put({ ...receipt, key: 'corpusExport' });
  });
}

// All stores are read in one transaction: an inbox handoff or edit is captured
// entirely before or after its commit, never halfway through it.
export function snapshotStoredProject(project) {
  return projectTransaction(project.id, STORES, 'readonly', (tx, done) => {
    const snapshot = { project: { ...project }, stores: {} };
    for (const name of STORES) { const r = tx.objectStore(name).getAll(); r.onsuccess = () => { snapshot.stores[name] = r.result; }; }
    done(snapshot);
  });
}
export function replaceStoredProject(expectedId, snapshot, project) {
  return transaction(STORES, 'readwrite', (tx, done, fail) => {
    const active = tx.objectStore('meta').get('active');
    active.onsuccess = () => {
      if ((active.result?.projectId ?? null) !== expectedId) { fail(new Error('The project changed. Open the project file again.')); return; }
      for (const name of STORES) {
        const store = tx.objectStore(name); store.clear();
        for (const record of snapshot.stores[name]) store.add(record);
      }
      tx.objectStore('meta').put({ key: 'active', projectId: project.id, project, collections: snapshot.stores.meta.find(r => r.key === 'searches').collections });
    };
  });
}
