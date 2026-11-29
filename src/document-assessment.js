// Shared document-review rules. Browser APIs, storage and DOM rendering belong
// to callers; persisted languageCheck/lengthCheck fields retain their 2.2 shape.
import { hasLanguageWarning, languageMessage, acceptLanguageCheck } from './document-criteria/language.js';
import { hasLengthWarning, lengthMessage, assessLength, acceptLengthCheck } from './document-criteria/length.js';

// Language is assessed explicitly/asynchronously elsewhere. Passive saves and
// settings updates only assess synchronous criteria, then combine all results.
export const DOCUMENT_CRITERIA = Object.freeze([
  Object.freeze({ id: 'language', field: 'languageCheck', hasWarning: hasLanguageWarning, message: languageMessage,
    accept: acceptLanguageCheck, manualAction: 'language-override', acceptedMessage: 'Language warning accepted' }),
  Object.freeze({ id: 'length', field: 'lengthCheck', hasWarning: hasLengthWarning, message: lengthMessage,
    assess: assessLength, accept: acceptLengthCheck, manualAction: 'length-override', acceptedMessage: 'Length warning accepted' })
]);

export const pendingReviewCriteria = extraction => DOCUMENT_CRITERIA.filter(criterion => criterion.hasWarning(extraction));
export const hasDocumentWarning = extraction => DOCUMENT_CRITERIA.some(criterion => criterion.hasWarning(extraction));
export const needsAttention = entry => !entry.doc || entry.doc.extraction.status !== 'ok' || hasDocumentWarning(entry.doc.extraction);
// Include passing/accepted check descriptions too: previews explain the last
// assessment, whereas needsAttention considers only outstanding review issues.
export function documentReviewMessages(extraction) {
  return DOCUMENT_CRITERIA.map(criterion => ({ id: criterion.id, message: criterion.message(extraction) })).filter(item => item.message);
}
export const inclusionBaseline = extraction => extraction.inclusionOverride ?? extraction.lengthCheck?.inclusionBeforeCheck
  ?? extraction.languageCheck?.inclusionBeforeCheck ?? extraction.included;
export const resolveInclusion = (extraction, baseline = inclusionBaseline(extraction)) => extraction.status === 'ok' && !!baseline && !hasDocumentWarning(extraction);

export function applyCorpusFilters(extraction, options) {
  if (extraction.status !== 'ok') return extraction;
  const baseline = inclusionBaseline(extraction), next = { ...extraction };
  for (const criterion of DOCUMENT_CRITERIA) {
    if (criterion.assess) next[criterion.field] = criterion.assess(next, options, baseline);
  }
  if (next.languageCheck) next.languageCheck = { ...next.languageCheck, inclusionBeforeCheck: baseline };
  return { ...next, included: resolveInclusion(next, baseline) };
}

// Preserve the standalone language API's staged result. Its caller saves the
// result through applyCorpusFilters, which reconciles the other stored checks.
export function languageReviewContext(extraction) {
  const previous = extraction.languageCheck;
  return { inclusionBeforeCheck: previous?.inclusionBeforeCheck ?? extraction.included,
    accepted: !!previous?.accepted, ...(previous?.acceptedAt ? { acceptedAt: previous.acceptedAt } : {}) };
}
export function stageLanguageCheck(extraction, languageCheck) {
  const included = languageCheck.outcome === 'disabled' ? languageCheck.inclusionBeforeCheck
    : languageCheck.accepted ? extraction.included
    : languageCheck.outcome === 'match' ? languageCheck.inclusionBeforeCheck : false;
  return { ...extraction, languageCheck, included };
}

export function setInclusionChoice(extraction, included) {
  // Existing checkbox semantics: length can be bypassed by an explicit include;
  // an outstanding language warning requires Include anyway instead.
  const next = extraction.status === 'ok' && !hasLanguageWarning(extraction) && included;
  return { ...extraction, included: next, inclusionOverride: next,
    ...(extraction.languageCheck && !hasLanguageWarning(extraction)
      ? { languageCheck: { ...extraction.languageCheck, inclusionBeforeCheck: included } } : {}) };
}

export function acceptDocumentWarnings(extraction, acceptedAt = new Date().toISOString()) {
  if (extraction.status !== 'ok') throw new Error('Document changed. Reopen its details.');
  const next = { ...extraction }, manualActions = [];
  for (const criterion of DOCUMENT_CRITERIA) {
    if (!criterion.hasWarning(extraction)) continue;
    next[criterion.field] = criterion.accept(extraction[criterion.field], acceptedAt);
    manualActions.push(criterion.manualAction);
  }
  return { extraction: { ...next, included: true, inclusionOverride: true }, manualActions };
}

export function inheritDocumentDecisions(extraction, previous) {
  return { ...extraction,
    ...(previous?.inclusionOverride !== undefined ? { inclusionOverride: previous.inclusionOverride } : {}),
    ...(previous?.lengthCheck ? { lengthCheck: previous.lengthCheck } : {}) };
}
export function preserveRecoveryInclusion(extraction, previous) {
  // Failed extraction's exclusion is not a deliberate user choice. Language
  // acceptance is reassessed on replacement, matching the existing recovery path.
  if (previous?.status !== 'ok' || hasLanguageWarning(previous)) return extraction;
  return { ...extraction, included: previous.inclusionOverride ?? previous.lengthCheck?.inclusionBeforeCheck ?? previous.included };
}

export function acceptanceMessage(extraction) {
  const issues = pendingReviewCriteria(extraction);
  return issues.length > 1 ? 'Review warnings accepted' : issues[0]?.acceptedMessage || 'Language warning accepted';
}
export function resolutionMessage(previous, entry) {
  return !previous.doc ? 'Download recovered' : hasLengthWarning(previous.doc.extraction) ? 'Length review cleared'
    : previous.doc.extraction.status !== 'ok' ? 'Text recovered'
    : entry.doc.extraction.languageCheck?.outcome === 'disabled' ? 'Language review cleared' : 'Language check passed';
}
