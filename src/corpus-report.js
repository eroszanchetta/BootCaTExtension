import { parseURLs } from './core.js';
import { createExportLayout } from './export-layout.js';
import { languageName } from './language-detection.js';
import { languageReportRows } from './language-report.js';
import { hasUsableText } from './corpus-selection.js';

const fileOrder = new Intl.Collator('en', { numeric: true, sensitivity: 'variant' });
function detectedLanguage(check) {
  if (check?.manualLanguage) return languageName(check.manualLanguage);
  if (!check || check.outcome === 'disabled') return 'Not checked';
  if (check.outcome === 'uncertain' || check.uncertain || !check.detected) return 'Uncertain';
  return languageName(check.detected);
}
function metadataRows(projectedEntries) {
  return projectedEntries.filter(entry => !entry.deleted && hasUsableText(entry.doc))
    .map(({ doc, url }) => ({ filename: doc.textFilename.replace(/^corpus\//, ''), url,
      characters: Number.isSafeInteger(doc.extraction.characters) && doc.extraction.characters >= 0 ? doc.extraction.characters : null,
      language: detectedLanguage(doc.extraction.languageCheck) }))
    .sort((a, b) => fileOrder.compare(a.filename, b.filename));
}
export function corpusMetadataRows(entries) {
  return metadataRows(createExportLayout(entries).entries);
}

export function corpusURLList(entries) {
  const rows = corpusMetadataRows(entries);
  return rows.map(row => row.url).join('\n') + (rows.length ? '\n' : '');
}

export function excludedURLList(entries, inputURLs = '') {
  const included = new Set(parseURLs(corpusURLList(entries)).urls);
  const candidates = parseURLs([inputURLs, ...entries.map(entry => entry.url)].join('\n')).urls;
  const excluded = candidates.filter(url => !included.has(url));
  return excluded.join('\n') + (excluded.length ? '\n' : '');
}

export function prepareCorpusReport(entries) {
  const projected = createExportLayout(entries).entries;
  return { corpusRows: metadataRows(projected), languageRows: languageReportRows(projected) };
}
