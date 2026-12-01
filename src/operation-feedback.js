// @ts-check
import { pendingReviewCriteria } from './document-assessment.js';

// Presentation consumes outcomes; it never changes assessment or inclusion.
// File import reports language first, while manual text recovery reports length
// first. These existing priorities and messages are intentional compatibility.
/** @param {{doc?: {extraction: import('./contracts.js').ExtractionResult}|null}} entry
 * @param {string} prefix @param {string} success
 * @returns {import('./contracts.js').OperationOutcome} */
function savedDocumentOutcome(entry, prefix, success) {
  const extraction = entry.doc?.extraction;
  if (extraction?.status !== 'ok')
    return { tone: 'warning', message: `${prefix} · text still unavailable` };
  const issues = pendingReviewCriteria(extraction).map((criterion) => criterion.id);
  if (issues.includes('language'))
    return { tone: 'warning', message: `${prefix} · language review needed` };
  if (issues.includes('length'))
    return { tone: 'warning', message: `${prefix} · length review needed` };
  return { tone: 'success', message: success };
}
/** @param {Parameters<typeof savedDocumentOutcome>[0]} entry */
export function importedFileOutcome(entry) {
  return savedDocumentOutcome(entry, 'File imported', 'Download recovered');
}
/** @param {Parameters<typeof savedDocumentOutcome>[0]} entry */
export function capturedPageOutcome(entry) {
  return savedDocumentOutcome(entry, 'Page saved', 'Page added');
}
/** @param {import('./contracts.js').ExtractionResult} extraction
 * @returns {import('./contracts.js').OperationOutcome} */
export function recoveredTextOutcome(extraction) {
  const issues = pendingReviewCriteria(extraction).map((criterion) => criterion.id);
  if (issues.includes('length'))
    return { tone: 'warning', message: 'Text saved · length review needed' };
  if (issues.includes('language'))
    return { tone: 'warning', message: 'Text saved · language review needed' };
  return { tone: 'success', message: 'Text recovered' };
}
/** @param {Element} target @param {import('./contracts.js').OperationOutcome} outcome @param {Element} text */
export function presentOperationFeedback(target, outcome, text = target) {
  target.setAttribute('data-state', outcome.tone || 'hint');
  text.textContent = outcome.message;
}
