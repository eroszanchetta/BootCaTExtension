import { assessLanguage } from './language-detectors/select.js';
import { validateLanguageDetector } from './language-strategies.js';
import { NO_LANGUAGE, validateLanguage } from './document-criteria/language.js';
export { NO_LANGUAGE, languageName, supportedLanguages, validateLanguage, hasLanguageWarning, languageMessage } from './document-criteria/language.js';
// Adapters return ISO 639-3 language codes and a detector-neutral assessment.
// Franc scores stay diagnostic data; they are never treated as probabilities.
export async function checkLanguage(extraction, target = NO_LANGUAGE, { detector, strategy = 'franc', api, browserInfo, checkedAt = new Date().toISOString() } = {}) {
  if (extraction.status !== 'ok') return extraction;
  validateLanguage(target); validateLanguageDetector(strategy);
  const result = { target, strategy, checkedAt };
  const manualLanguage = extraction.languageCheck?.manualLanguage;
  if (manualLanguage) {
    validateLanguage(manualLanguage);
    const outcome = target === NO_LANGUAGE ? 'disabled' : manualLanguage === target ? 'match' : 'mismatch';
    return { ...extraction, languageCheck: { ...result, manualLanguage, detected: manualLanguage, outcome, detector: { id: 'manual' } } };
  }
  if (target === NO_LANGUAGE) return { ...extraction, languageCheck: { ...result, outcome: 'disabled', detector: null } };
  try {
    const assessment = detector
      ? { ...await detector.detect(extraction.text || ''), detector: { id: detector.id, version: detector.version } }
      : await assessLanguage(extraction.text || '', target, { strategy, api, browserInfo });
    Object.assign(result, assessment, { outcome: assessment.uncertain ? 'uncertain' : assessment.detected === target ? 'match' : 'mismatch' });
  } catch {
    Object.assign(result, { outcome: 'uncertain', detected: null, detector: detector ? { id: detector.id, version: detector.version } : { id: strategy === 'native' ? 'native' : 'franc', version: strategy === 'native' ? 'browser-managed' : '6.2.0' }, reason: 'Language detection could not be completed. Review the text manually.' });
  }
  return { ...extraction, languageCheck: result };
}
