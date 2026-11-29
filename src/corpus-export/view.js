// @ts-check
import { createExportLayout, originalTextFilename } from '../export-layout.js';
import { isIncludedDocument } from '../corpus-selection.js';
import { prepareCorpusReport, corpusURLList, excludedURLList } from '../corpus-report.js';

/** @param {string} name @param {() => Promise<Blob|null>} read @param {string} missingMessage */
function lazyFile(name, read, missingMessage) {
  return {
    name,
    async read() {
      const blob = await read();
      if (!blob) throw new Error(missingMessage);
      return blob;
    },
  };
}

// Metadata is snapshotted, but file bodies remain lazy Blob references. Readers
// are bound to a project by the caller; no IndexedDB or DOM knowledge lives here.
/** @param {import('../contracts.js').CorpusExportInput} input
 * @param {import('../contracts.js').CorpusReaders} readers
 * @returns {import('../contracts.js').CorpusExportView} */
export function prepareCorpusExportView(
  { workspace, project, collections, version, exportedAt },
  readers,
) {
  const source = structuredClone({
    entries: workspace.entries,
    draft: workspace.draft,
    batch: workspace.batch,
    project,
    collections,
  });
  const layout = createExportLayout(source.entries);
  const documents = source.entries.map((entry, index) => {
    const projected = layout.entries[index],
      doc = entry.doc;
    return {
      url: entry.url,
      entry: projected,
      included: isIncludedDocument(doc),
      originals: entry.fileNames.map((name) =>
        lazyFile(
          layout.nameFor(name),
          () => readers.readOriginal(name),
          'An original file is missing from browser storage',
        ),
      ),
      text:
        doc?.extraction.status === 'ok'
          ? lazyFile(
              layout.nameFor(doc.textFilename),
              () => readers.readText(entry.url),
              'An extracted text is missing from browser storage',
            )
          : null,
      baseline:
        doc?.extraction.status === 'ok'
          ? lazyFile(
              layout.nameFor(originalTextFilename(doc)),
              () => readers.readOriginalText(entry.url),
              'An original extracted text is missing from browser storage',
            )
          : null,
      rawText: doc?.rawTextFilename
        ? lazyFile(
            layout.nameFor(doc.rawTextFilename),
            () => readers.readRawText(entry.url),
            'A raw PDF extraction is missing from browser storage',
          )
        : null,
    };
  });
  return {
    project: source.project,
    draft: source.draft,
    batch: source.batch,
    collections: source.collections,
    version,
    exportedAt,
    entries: layout.entries,
    documents,
    includedDocuments: documents.filter((doc) => doc.included),
    report: prepareCorpusReport(source.entries),
    urlList: corpusURLList(source.entries),
    excludedURLs: excludedURLList(source.entries, source.draft.urls),
  };
}
