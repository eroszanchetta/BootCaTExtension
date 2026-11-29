// Compatibility facade: this API remains synchronous and MIME-only for web text.
import { DEFAULT_SETTINGS } from './settings.js';
export { decodeResponse, normaliseText, contentToText } from './extractors/text-utils.js';
export { EXTRACTOR_ID, EXTRACTOR_VERSION } from './extractors/html.js';
export { extractWebDocument as extractDocument } from './extraction-dispatch.js';
export const EXTRACTION_LIMIT = DEFAULT_SETTINGS.htmlMiB * 1024 * 1024;
