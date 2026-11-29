// @ts-check
// Export the persisted selection; do not rerun assessments or override a saved
// decision while projecting an older project into an export format.
/** @param {import('./contracts.js').CorpusDocument|null|undefined} doc */
export const isIncludedDocument = (doc) =>
  doc?.extraction.status === 'ok' && !!doc.extraction.included;
