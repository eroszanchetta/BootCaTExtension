import { cleanLegacyItem, migrateCorpusItems } from './corpus-items.js';
export const STORES = ['pages', 'meta', 'documents', 'files', 'texts'];
export async function database() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('bootcat-saved-pages', 4);
    let blocked = false;
    request.onupgradeneeded = ({ oldVersion }) => {
      for (const name of STORES) if (!request.result.objectStoreNames.contains(name)) {
        request.result.createObjectStore(name, { keyPath: name === 'meta' ? 'key' : name === 'files' ? 'name' : 'url' });
      }
      if (oldVersion === 2) {
        const tx = request.transaction;
        const meta = tx.objectStore('meta'), documents = tx.objectStore('documents'), texts = tx.objectStore('texts');
        const storedMeta = meta.getAll(), storedDocuments = documents.getAll(), storedTexts = texts.getAllKeys();
        storedTexts.onsuccess = () => {
          if (!storedMeta.result.some(record => record.key === 'draft')) return;
          const migrated = migrateCorpusItems(storedMeta.result, storedDocuments.result, storedTexts.result);
          documents.clear();
          for (const item of migrated.documents) documents.add(cleanLegacyItem(item));
          // Keep the text blobs in place whenever their source key is unchanged.
          for (const [previous, url] of migrated.renamed) {
            const read = texts.get(previous);
            read.onsuccess = () => {
              if (!read.result) return;
              texts.delete(previous);
              texts.add({ ...read.result, url });
            };
          }
          meta.put(migrated.meta.find(record => record.key === 'documentOrder'));
        };
      }
      if (oldVersion === 3) {
        const documents = request.transaction.objectStore('documents').openCursor();
        documents.onsuccess = () => {
          const cursor = documents.result;
          if (!cursor) return;
          cursor.update(cleanLegacyItem(cursor.value));
          cursor.continue();
        };
      }
    };
    request.onsuccess = () => {
      if (blocked) { request.result.close(); return; }
      request.result.onversionchange = () => request.result.close();
      resolve(request.result);
    };
    request.onerror = () => reject(request.error);
    request.onblocked = () => { blocked = true; reject(new Error('Close older BootCaT windows, then reopen the extension to update local storage.')); };
  });
}
export async function transaction(names, mode, operation) {
  const db = await database();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(names, mode);
      let result, failure;
      const fail = error => { failure = error; try { tx.abort(); } catch {} };
      tx.oncomplete = () => resolve(result);
      tx.onerror = tx.onabort = () => reject(failure || tx.error || new Error('Local storage transaction failed.'));
      try { operation(tx, value => { result = value; }, fail); } catch (error) { fail(error); }
    });
  } finally { db.close(); }
}
