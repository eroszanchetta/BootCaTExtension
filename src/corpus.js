import { isIncludedDocument } from './corpus-selection.js';
// ZIP contents are rebuilt after a user changes document inclusion.
export function corpusFiles(documents) {
  return documents.filter(isIncludedDocument)
    .map(doc => ({ name: doc.textFilename, data: doc.extraction.text + '\n' }));
}
export function extractionMetadata(documents) {
  return documents.map(doc => {
    const { text, rawText, ...metadata } = doc.extraction;
    return { url: doc.url, ...(doc.manualInterventions?.length ? { manualInterventions: doc.manualInterventions } : {}), ...(doc.source ? { source: doc.source, captureId: doc.captureId, capturedAt: doc.capturedAt } : {}), ...(doc.originalTextFilename ? { originalTextFilename: doc.originalTextFilename } : {}), ...(doc.editedAt ? { editedAt: doc.editedAt, editRevision: doc.editRevision } : {}), ...(doc.rawTextFilename ? { rawTextFilename: doc.rawTextFilename } : {}), originalFilename: doc.filename, textFilename: metadata.status === 'ok' && metadata.included ? doc.textFilename : null, ...metadata };
  });
}
