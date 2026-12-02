import { hasDocumentWarning } from './document-assessment.js';
import { parseURLs } from './core.js';

function pendingCorpusItem(url) {
  return { url, record: { url, outcome: 'pending' }, doc: null, fileNames: [], originalBytes: 0 };
}

export function orderedCorpusItems(urls, entries, previousOrder = []) {
  const byURL = new Map(entries.map(entry => [entry.url, entry]));
  const known = new Set([...urls, ...byURL.keys()]);
  const order = new Set([...previousOrder.filter(url => known.has(url)), ...known]);
  return [...order].map((url, listPosition) => ({
    ...(byURL.get(url) || pendingCorpusItem(url)),
    listPosition,
  }));
}

// Version 1 archives and the old local database used the same project records.
export function migrateCorpusItems(meta, entries, textKeys) {
  const draft = meta.find(record => record.key === 'draft');
  const previousOrder = meta.find(record => record.key === 'documentOrder')?.urls || [];
  const existing = new Set([...entries.map(entry => entry.url), ...textKeys]), renamed = new Map();
  const documents = entries.map(entry => {
    const [url] = parseURLs(entry.url).urls;
    if (!url || existing.has(url)) return entry;
    existing.add(url);
    renamed.set(entry.url, url);
    return { ...entry, url, record: { ...entry.record, url }, doc: entry.doc && { ...entry.doc, url } };
  });
  const items = orderedCorpusItems(parseURLs(draft?.urls || '').urls, documents,
    previousOrder.map(url => renamed.get(url) || url));
  return {
    documents: items,
    renamed,
    meta: [
      ...meta.filter(record => record.key !== 'documentOrder'),
      { key: 'documentOrder', urls: items.map(item => item.url) },
    ],
  };
}

// Older workspaces stored user selection alongside assessment results.
export function cleanLegacyExtraction(extraction) {
  const { included, inclusionOverride, ...current } = extraction;
  for (const key of ['languageCheck', 'lengthCheck']) {
    if (!current[key]) continue;
    const { accepted, acceptedAt, inclusionBeforeCheck, ...check } = current[key];
    current[key] = check;
  }
  if (Array.isArray(current.warnings)) {
    current.warnings = current.warnings.map(warning => typeof warning !== 'string' ? warning : warning
      .replace('Excluded by default; inspect the preview.', 'Inspect the preview.')
      .replace('Review before including.', 'Review this text.'));
  }
  if (current.recovery?.previousExtraction) {
    current.recovery = { ...current.recovery, previousExtraction: cleanLegacyExtraction(current.recovery.previousExtraction) };
  }
  return current;
}

export function cleanLegacyItem(item) {
  if (!item.doc) return item;
  const doc = { ...item.doc, extraction: cleanLegacyExtraction(item.doc.extraction) };
  if (Array.isArray(doc.manualInterventions)) {
    const selectionActions = new Set(['length-override', 'language-override', 'inclusion-change']);
    doc.manualInterventions = doc.manualInterventions.filter(action => !selectionActions.has(action));
  }
  return { ...item, doc };
}

export const corpusStatuses = {
  deleted: { label: 'Deleted', icon: '×' },
  pending: { label: 'Pending', icon: '○' },
  processing: { label: 'Processing', icon: '◌' },
  failed: { label: 'Download failed', icon: '×', attention: true },
  extraction: { label: 'Text unavailable', icon: '!', attention: true },
  review: { label: 'Needs review', icon: '⚠', attention: true },
  ready: { label: 'Ready', icon: '✓' },
};

export function corpusItemStatus(item, processing = false) {
  if (item.deleted) return 'deleted';
  if (processing) return 'processing';
  if (item.record?.outcome === 'error') return 'failed';
  if (!item.doc || (item.record?.processingIncomplete && !item.doc.editRevision)) return 'pending';
  if (item.doc.extraction.status !== 'ok') return 'extraction';
  return hasDocumentWarning(item.doc.extraction) ? 'review' : 'ready';
}

export const needsAttention = item => !!corpusStatuses[corpusItemStatus(item)].attention;

export function filterCorpusItems(items, urlFilter, statusFilter, isProcessing) {
  const query = urlFilter.trim().toLowerCase();
  return items.filter(item => {
    if (!item.url.toLowerCase().includes(query)) return false;
    const status = corpusItemStatus(item, isProcessing(item.url));
    if (status === 'deleted') return statusFilter === 'deleted';
    return !statusFilter || status === statusFilter
      || (statusFilter === 'attention' && corpusStatuses[status].attention);
  });
}
