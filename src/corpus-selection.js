// @ts-check
/** @param {import('./contracts.js').CorpusDocument|null|undefined} doc */
export const hasUsableText = (doc) => doc?.extraction.status === 'ok';
