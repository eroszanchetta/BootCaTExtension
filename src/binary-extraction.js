// Compatibility facade; routing and format-specific parsing have separate owners.
export { extractDownloadedDocument, extractCapturedDocument } from './extraction-dispatch.js';
export { documentType, extractionContentType } from './document-formats/registry.js';
export { pdfPageText, PDF_TEXT_LIMIT as TEXT_LIMIT } from './pdf-layout.js';
export { PDFJS_VERSION } from './pdfjs-version.js';
