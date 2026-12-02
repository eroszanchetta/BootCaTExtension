import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyCorpusFilters, documentReviewMessages, pendingReviewCriteria } from '../src/document-assessment.js';
import { needsAttention } from '../src/corpus-items.js';
import { checkLanguage } from '../src/language-detection.js';
import { hasUsableText } from '../src/corpus-selection.js';

const extraction = { status: 'ok', characters: 5, text: 'Hello', warnings: [] };
const mismatch = { outcome: 'mismatch', target: 'ita', detected: 'eng' };

test('language and length warnings are independent of text availability and of one another', async () => {
  const language = await checkLanguage(extraction, 'ita', { detector: { detect: async () => ({ detected: 'eng' }) } });
  assert.equal(language.languageCheck.outcome, 'mismatch');
  const short = applyCorpusFilters(language, { minimumCharacters: 10 });
  assert.equal(hasUsableText({ extraction: short }), true);
  assert.deepEqual(pendingReviewCriteria(short).map(criterion => criterion.id), ['language', 'length']);
  assert.match(documentReviewMessages(short)[0].message, /expected Italian/);
  assert.match(documentReviewMessages(short)[1].message, /Too short/);
  const lengthCleared = applyCorpusFilters(short, { minimumCharacters: 5 });
  assert.deepEqual(pendingReviewCriteria(lengthCleared).map(criterion => criterion.id), ['language']);
  const languageCleared = applyCorpusFilters({ ...short, languageCheck: { ...mismatch, outcome: 'match' } }, { minimumCharacters: 10 });
  assert.deepEqual(pendingReviewCriteria(languageCleared).map(criterion => criterion.id), ['length']);
});

test('extraction failures stay distinct from pending and never receive length assessments', () => {
  for (const status of ['failed', 'unsupported']) {
    const result = { ...extraction, status };
    assert.deepEqual(applyCorpusFilters(result, { minimumCharacters: 10 }), result);
    assert.equal(needsAttention({ record: { outcome: 'downloaded' }, doc: { extraction: result } }), true);
    assert.equal(hasUsableText({ extraction: result }), false);
  }
  assert.equal(needsAttention({ record: { outcome: 'pending' }, doc: null }), false);
  assert.equal(needsAttention({ record: { outcome: 'error' }, doc: null }), true);
});
