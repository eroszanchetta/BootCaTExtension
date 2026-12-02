// Pure language-review policy and descriptions; no detector or browser API.
import { languageNames } from '../language-names.js';
export const NO_LANGUAGE = 'none';
export const languageName = code => languageNames[code] || ({ ara: 'Arabic (macrolanguage)', zho: 'Chinese (macrolanguage)', fas: 'Persian (macrolanguage)', aze: 'Azerbaijani (macrolanguage)', msa: 'Malay (macrolanguage)', nep: 'Nepali (macrolanguage)', nor: 'Norwegian (macrolanguage)', swa: 'Swahili (macrolanguage)', uzb: 'Uzbek (macrolanguage)', sqi: 'Albanian (macrolanguage)', pus: 'Pashto (macrolanguage)', mlg: 'Malagasy (macrolanguage)', lat: 'Latin', fil: 'Filipino', kur: 'Kurdish (macrolanguage)' })[code] || code || 'Unknown';
export const supportedLanguages = Object.entries(languageNames).map(([code, name]) => ({ code, name })).sort((a, b) => a.name.localeCompare(b.name));
export function validateLanguage(value) {
  if (value !== NO_LANGUAGE && !Object.hasOwn(languageNames, value)) throw new Error('Select a language or No language detection.');
  return value;
}
export const hasLanguageWarning = extraction => ['mismatch', 'uncertain'].includes(extraction?.languageCheck?.outcome);
export function languageMessage(extraction) {
  const check = extraction?.languageCheck;
  if (!check || check.outcome === 'disabled') return '';
  const message = check.unavailable ? `Language check unavailable. ${check.reason}` : check.outcome === 'mismatch' ? `${check.manualLanguage ? 'Set manually to' : 'Detected'} ${languageName(check.detected)}; expected ${languageName(check.target)}.`
    : check.outcome === 'match' ? `Detected ${languageName(check.detected)}; matches project language.`
    : `Language uncertain. ${check.reason || 'The text may be short, ambiguous or multilingual.'} Checked against ${languageName(check.target)}.`;
  return message;
}
