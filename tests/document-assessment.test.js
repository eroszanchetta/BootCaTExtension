import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyCorpusFilters, resolveInclusion, pendingReviewCriteria, needsAttention, documentReviewMessages,
  setInclusionChoice, acceptDocumentWarnings, inheritDocumentDecisions, preserveRecoveryInclusion, acceptanceMessage } from '../src/document-assessment.js';
import { assessLength } from '../src/document-criteria/length.js';
import { languageCheckForEditedText } from '../src/document-criteria/language.js';
import { checkLanguage } from '../src/language-detection.js';

const extracted = (patch = {}) => ({ status: 'ok', included: true, characters: 5, text: 'Hello', warnings: [], ...patch });
const mismatch = { target: 'ita', detected: 'eng', outcome: 'mismatch', inclusionBeforeCheck: true, accepted: false };
const entry = extraction => ({ doc: { extraction } });

test('both criteria report outstanding issues; passing/accepted explanations remain available without making an issue', () => {
  const e = applyCorpusFilters(extracted({ languageCheck: mismatch }), { minimumCharacters: 10 });
  assert.deepEqual(pendingReviewCriteria(e).map(item => item.id), ['language', 'length']);
  assert.equal(needsAttention(entry(e)), true);
  assert.equal(acceptanceMessage(e), 'Review warnings accepted');
  const accepted = acceptDocumentWarnings(e, '2026-11-29T10:00:00.000Z');
  assert.deepEqual(accepted.manualActions, ['language-override', 'length-override']);
  assert.equal(needsAttention(entry(accepted.extraction)), false);
  assert.equal(resolveInclusion(accepted.extraction), true);
  assert.deepEqual(documentReviewMessages(accepted.extraction).map(item => item.message), [
    'Detected English; expected Italian. Language warning accepted manually.',
    'Too short: 5 characters (minimum 10). Included manually.'
  ]);
  assert.equal(accepted.extraction.languageCheck.acceptedAt, '2026-11-29T10:00:00.000Z');
  assert.equal(e.languageCheck.accepted, false, 'acceptance does not mutate the prior assessment');
});

test('clearing either of two issues leaves the other outstanding and does not include the text', () => {
  const e = applyCorpusFilters(extracted({ languageCheck: mismatch }), { minimumCharacters: 10 });
  const lengthCleared = applyCorpusFilters(e, {});
  assert.deepEqual(pendingReviewCriteria(lengthCleared).map(item => item.id), ['language']);
  assert.equal(lengthCleared.included, false);
  const languageCleared = applyCorpusFilters({ ...e, languageCheck: { ...mismatch, outcome: 'match' } }, { minimumCharacters: 10 });
  assert.deepEqual(pendingReviewCriteria(languageCleared).map(item => item.id), ['length']);
  assert.equal(languageCleared.included, false);
  assert.equal(applyCorpusFilters({ ...languageCleared, languageCheck: { ...mismatch, outcome: 'match' } }, {}).included, true);
});

test('legacy baseline precedence preserves exclusions and accepted length bounds across repeated saves', () => {
  const cases = [
    [extracted(), true],
    [extracted({ included: false }), false],
    [extracted({ included: false, languageCheck: { outcome: 'match', inclusionBeforeCheck: true } }), true],
    [extracted({ lengthCheck: { inclusionBeforeCheck: false }, languageCheck: { outcome: 'match', inclusionBeforeCheck: true } }), false],
    [extracted({ inclusionOverride: false, lengthCheck: { accepted: true, inclusionBeforeCheck: true } }), false],
    [extracted({ inclusionOverride: true, lengthCheck: { inclusionBeforeCheck: false } }), true]
  ];
  for (const [e, expected] of cases) {
    const next = applyCorpusFilters(e, {});
    assert.equal(next.included, expected);
    assert.deepEqual(applyCorpusFilters(next, {}), next, 'passive saves are idempotent');
  }
  const accepted = acceptDocumentWarnings(applyCorpusFilters(extracted(), { minimumCharacters: 10 })).extraction;
  assert.equal(applyCorpusFilters(accepted, { minimumCharacters: 100 }).included, true, '2.2 length acceptance survives a changed bound');
  const excluded = applyCorpusFilters(setInclusionChoice(accepted, false), {});
  assert.equal(excluded.included, false);
  assert.equal(needsAttention(entry(excluded)), false, 'an unchecked usable text is not an issue');
});

test('an explicit include can accept length but cannot silently accept an outstanding language warning', () => {
  const short = applyCorpusFilters(extracted(), { minimumCharacters: 10 });
  assert.equal(applyCorpusFilters(setInclusionChoice(short, true), { minimumCharacters: 10 }).included, true);
  const language = applyCorpusFilters(extracted({ languageCheck: mismatch }), {});
  assert.equal(applyCorpusFilters(setInclusionChoice(language, true), {}).included, false);
  assert.equal(language.languageCheck.accepted, false);
});

test('language checks remain explicit and their staged result is reconciled with length before saving', async () => {
  let checks = 0;
  const detector = { id: 'test', version: '1', detect: async () => { checks++; return { detected: 'eng', uncertain: false }; } };
  const short = applyCorpusFilters(extracted({ languageCheck: { ...mismatch, outcome: 'match' } }), { minimumCharacters: 10 });
  const checked = await checkLanguage(short, 'eng', { detector });
  assert.equal(checked.included, true, 'standalone language API retains its 2.2 staged contract');
  const saved = applyCorpusFilters(checked, { minimumCharacters: 10 });
  assert.equal(saved.included, false);
  assert.equal(needsAttention(entry(saved)), true);
  applyCorpusFilters(saved, {});
  assert.equal(checks, 1, 'filter/settings reconciliation does not rerun a detector');
});

test('editing invalidates prior language acceptance but keeps deliberate choices for final reconciliation', () => {
  const accepted = acceptDocumentWarnings(extracted({ languageCheck: mismatch }), 'earlier').extraction;
  const revised = { ...accepted, languageCheck: { ...languageCheckForEditedText(accepted), outcome: 'uncertain' } };
  const next = applyCorpusFilters(revised, {});
  assert.equal(next.inclusionOverride, true);
  assert.equal(next.included, false);
  assert.equal(next.languageCheck.acceptedAt, undefined);
  assert.equal(next.languageCheck.accepted, false);
  assert.equal(accepted.languageCheck.acceptedAt, 'earlier');
});

test('failed/unsupported extraction stays distinct from review; recovery and replacement retain the existing decisions only', () => {
  for (const status of ['failed', 'unsupported']) {
    const e = extracted({ status, included: false });
    assert.equal(applyCorpusFilters(e, { minimumCharacters: 10 }), e);
    assert.equal(resolveInclusion(e), false);
    assert.equal(needsAttention(entry(e)), true);
    assert.throws(() => acceptDocumentWarnings(e), /Reopen its details/);
  }
  assert.equal(needsAttention({ doc: null }), true);
  const previous = extracted({ included: false, inclusionOverride: false, lengthCheck: { accepted: true, inclusionBeforeCheck: true } });
  const recovered = preserveRecoveryInclusion(extracted(), previous);
  assert.equal(recovered.included, false);
  const inherited = inheritDocumentDecisions(recovered, previous);
  assert.equal(inherited.inclusionOverride, false);
  assert.deepEqual(inherited.lengthCheck, previous.lengthCheck);
  assert.equal(preserveRecoveryInclusion(extracted(), extracted({ status: 'failed', included: false })).included, true);
});

test('length criteria use inclusive corpus bounds and do not interpret technical extraction limits', () => {
  const result = assessLength(extracted({ characters: 5 }), { minimumCharacters: 5, maximumCharacters: 5, pdfCharacters: 1, htmlMiB: 0 }, true);
  assert.equal(result.outcome, 'pass');
  assert.equal(assessLength(extracted({ characters: 4 }), { minimumCharacters: 5 }, true).outcome, 'short');
  assert.equal(assessLength(extracted({ characters: 6 }), { maximumCharacters: 5 }, true).outcome, 'long');
});
