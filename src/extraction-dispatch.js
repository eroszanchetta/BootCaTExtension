import { responseFormat, responseFormatByMIME, captureFormat } from './document-formats/registry.js';
import { EXTRACTION_HANDLERS } from './extractors/registry.js';
import { runWebExtraction, runBinaryExtraction } from './extractors/run.js';

function extractFormat(bytes, contentType, format, options) {
  const handler = format && EXTRACTION_HANDLERS[format.id];
  return format?.family === 'binary' ? runBinaryExtraction(bytes, format, handler, options)
    : runWebExtraction(bytes, contentType, handler, options);
}
// This legacy entry point remains synchronous and never sniffs binary contents.
export function extractWebDocument(bytes, contentType, options = {}) {
  const declared = responseFormatByMIME(contentType);
  return runWebExtraction(bytes, contentType, declared?.family === 'web' ? EXTRACTION_HANDLERS[declared.id] : null, options);
}
export async function extractDownloadedDocument(bytes, contentType, options = {}) {
  return extractFormat(bytes, contentType, responseFormat(bytes, contentType), options);
}
export async function extractCapturedDocument(bytes, contentType, options = {}) {
  return extractFormat(bytes, contentType, captureFormat(bytes, contentType), options);
}
