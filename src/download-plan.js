// @ts-check
// Download completion is independent of extraction/assessment success. A saved
// failed extraction is complete; a request error can be explicitly retried;
// missing/cancelled/interrupted work still needs a normal download or resume.
/** @param {import('./contracts.js').DocumentEntry|import('./contracts.js').CorpusItem|null|undefined} entry */
export function hasCompletedDownload(entry) {
  return (
    !!entry?.doc &&
    ['downloaded', 'captured', 'manual'].includes(entry.record.outcome) &&
    (Number(entry.doc.editRevision || 0) > 0 || !entry.record.processingIncomplete)
  );
}
/** @param {string[]} urls @param {(import('./contracts.js').DocumentEntry|import('./contracts.js').CorpusItem)[]} entries */
export function planDownloads(urls, entries) {
  const byURL = new Map(entries.map((entry) => [entry.url, entry]));
  const pending = [],
    unfinished = [],
    failed = [];
  for (const url of urls) {
    const entry = byURL.get(url);
    if (hasCompletedDownload(entry)) continue;
    pending.push(url);
    if (entry?.record.outcome === 'error') failed.push(url);
    else unfinished.push(url);
  }
  return { pending, unfinished, failed, retryOnly: pending.length > 0 && unfinished.length === 0 };
}
