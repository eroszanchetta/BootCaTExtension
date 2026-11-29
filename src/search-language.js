import { engineById } from './search-engines/registry.js';
// Result-language restrictions, not interface language or country settings.
export function searchLanguageFilter(engine, language) {
  const values = engineById(engine)?.languageFilter?.values;
  return values && Object.hasOwn(values, language) ? values[language] : '';
}
export function languageFilterFromURL(engine, value) {
  const param = engineById(engine)?.languageFilter?.param;
  if (!param) return '';
  try { return new URL(value).searchParams.get(param) || ''; } catch { return ''; }
}
