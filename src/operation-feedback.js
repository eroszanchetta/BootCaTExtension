import { pendingReviewCriteria } from './document-assessment.js';

// Presentation consumes outcomes; it never changes assessment or inclusion.
// File import reports language first, while manual text recovery reports length
// first. These existing priorities and messages are intentional compatibility.
export function importedFileOutcome(entry) {
  const extraction = entry.doc?.extraction;
  if (extraction?.status !== 'ok') return { tone: 'warning', message: 'File imported · text still unavailable' };
  const issues = pendingReviewCriteria(extraction).map(criterion => criterion.id);
  if (issues.includes('language')) return { tone: 'warning', message: 'File imported · language review needed' };
  if (issues.includes('length')) return { tone: 'warning', message: 'File imported · length review needed' };
  return { tone: 'success', message: 'Download recovered' };
}
export function recoveredTextOutcome(extraction) {
  const issues = pendingReviewCriteria(extraction).map(criterion => criterion.id);
  if (issues.includes('length')) return { tone: 'warning', message: 'Text saved · length review needed' };
  if (issues.includes('language')) return { tone: 'warning', message: 'Text saved · language review needed' };
  return { tone: 'success', message: 'Text recovered' };
}
export function presentOperationFeedback(target, outcome, text = target) {
  target.setAttribute('data-state', outcome.tone || 'hint');
  text.textContent = outcome.message;
}
