import { hasLanguageWarning, languageMessage } from './document-criteria/language.js';
import { hasLengthWarning, lengthMessage, assessLength } from './document-criteria/length.js';

const criteria = [
  { id: 'language', hasWarning: hasLanguageWarning, message: languageMessage },
  { id: 'length', hasWarning: hasLengthWarning, message: lengthMessage },
];

export const pendingReviewCriteria = extraction => criteria.filter(criterion => criterion.hasWarning(extraction));
export const hasDocumentWarning = extraction => criteria.some(criterion => criterion.hasWarning(extraction));
export function documentReviewMessages(extraction) {
  return criteria.map(criterion => ({ id: criterion.id, message: criterion.message(extraction) })).filter(item => item.message);
}

export function applyCorpusFilters(extraction, options) {
  if (extraction.status !== 'ok') return extraction;
  return { ...extraction, lengthCheck: assessLength(extraction, options) };
}

export function resolutionMessage(previous, entry) {
  return !previous.doc ? 'Download recovered' : hasLengthWarning(previous.doc.extraction) ? 'Length review cleared'
    : previous.doc.extraction.status !== 'ok' ? 'Text recovered' : entry.doc.extraction.languageCheck?.outcome === 'disabled'
      ? 'Language check cleared' : 'Language check passed';
}
