import { validateLanguageDetector } from './language-strategies.js';
// Compatibility exports: callers can move independently of the saved-record schema.
export { hasLengthWarning, lengthMessage } from './document-criteria/length.js';
export { hasDocumentWarning, applyCorpusFilters as applyLengthFilter } from './document-assessment.js';

export function validateCorpusOptions(value = {}) {
  const options = { extractor: value.extractor ?? 'readability', languageDetector: validateLanguageDetector(value.languageDetector ?? 'franc'), minimumCharacters: value.minimumCharacters ?? null, maximumCharacters: value.maximumCharacters ?? null };
  if (!['readability', 'defuddle'].includes(options.extractor)) throw new Error('Choose a supported text extractor.');
  for (const key of ['minimumCharacters', 'maximumCharacters']) {
    const n = options[key];
    if (n !== null && (!Number.isSafeInteger(n) || n < 1 || n > 100000000)) throw new Error('Character limits must be blank or whole numbers from 1 to 100,000,000.');
  }
  if (options.minimumCharacters !== null && options.maximumCharacters !== null && options.minimumCharacters > options.maximumCharacters) throw new Error('Minimum characters cannot exceed maximum characters.');
  return options;
}
export const corpusDefaults = settings => validateCorpusOptions({ extractor: settings.defaultExtractor, languageDetector: settings.defaultLanguageDetector, minimumCharacters: settings.defaultMinimumCharacters, maximumCharacters: settings.defaultMaximumCharacters });
