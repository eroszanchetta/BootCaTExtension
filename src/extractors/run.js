import { DEFAULT_SETTINGS, fileLimit } from '../settings.js';
import { decodeResponse, normaliseText } from './text-utils.js';
import { validateWebExtractor } from './html.js';
import { abortable } from './abortable.js';

export function runWebExtraction(bytes, contentType, handler, options = {}) {
  const settings = options.settings === undefined ? DEFAULT_SETTINGS : options.settings;
  const meta = { status: 'unsupported', ...(handler?.metadata(options) || { extractor: null, extractorVersion: null }),
    encoding: null, title: '', language: '', characters: 0, included: false, warnings: [] };
  if (!handler) return { text: '', ...meta, warnings: ['No text extraction for this content type yet. Original file retained.'] };
  if (bytes.length > settings.htmlMiB * 1024 * 1024) return { text: '', ...meta, status: 'failed', warnings: [`Response exceeds the ${settings.htmlMiB} MiB extraction limit. Original file retained.`] };
  try {
    // Retain 2.2 validation for both HTML and plain-text calls.
    validateWebExtractor(options);
    const decoded = decodeResponse(bytes, contentType);
    meta.encoding = decoded.encoding; meta.warnings.push(...decoded.warnings);
    const { text, ...details } = handler.extract(decoded.text, options);
    Object.assign(meta, details);
    if (!text) throw new Error('No usable text was extracted');
    meta.characters = Array.from(text).length;
    if (meta.characters < 200) meta.warnings.push('Very little text extracted (under 200 characters). Review before including.');
    const challenge = /^(access denied|just a moment|verify (?:that )?you are human|attention required|403 forbidden|sign in|log in)(\b|[.!])/i.test(meta.title.trim());
    if (challenge) meta.warnings.push('The page title resembles a login or access-check screen. Excluded by default; inspect the preview.');
    return { ...meta, text, status: 'ok', included: !challenge };
  } catch (error) {
    return { text: '', ...meta, status: 'failed', warnings: [...meta.warnings, error.message] };
  }
}

export async function runBinaryExtraction(bytes, format, handler, options = {}) {
  const meta = { status: 'failed', ...handler.metadata(options), format: format.id,
    encoding: 'unicode', title: '', language: '', characters: 0, included: false, warnings: [], text: '' };
  const preflight = handler.preflight?.(bytes);
  if (preflight) return { ...meta, ...preflight };
  const settings = options.settings || DEFAULT_SETTINGS;
  const inputLimit = fileLimit(settings);
  if (bytes.length > inputLimit) return { ...meta, warnings: [`Document exceeds the ${inputLimit / 1024 / 1024} MiB extraction limit. Original file retained.`] };
  const signal = options.signal ? AbortSignal.any([options.signal, AbortSignal.timeout(settings.extractionSeconds * 1000)]) : AbortSignal.timeout(settings.extractionSeconds * 1000);
  try {
    signal.throwIfAborted();
    const result = await abortable(handler.extract(bytes, { ...options, signal }), signal);
    meta.warnings.push(...result.warnings);
    const text = normaliseText(result.text);
    if (!text) throw new Error(handler.emptyTextMessage);
    const textLimit = settings[handler.textLimit];
    if (text.length > textLimit) throw new Error(`Document text exceeds the ${textLimit.toLocaleString()} character limit`);
    let characters = 0; for (const char of text) characters++;
    return { ...meta, ...result, text, status: 'ok', included: true, characters };
  } catch (error) {
    const message = handler.errorMessage?.(error) || (signal.aborted
      ? (signal.reason?.name === 'TimeoutError' ? `Document extraction timed out after ${settings.extractionSeconds} seconds.` : 'Document extraction cancelled.')
      : `Document extraction failed: ${error.message}`);
    return { ...meta, warnings: [...meta.warnings, message, 'Original file retained.'] };
  }
}
