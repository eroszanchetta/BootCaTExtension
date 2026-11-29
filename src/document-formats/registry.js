// @ts-check
import { DOCX_MIME, zipDirectory, readEntry } from '../docx.js';

export const mimeType = (type) => type.split(';')[0].trim().toLowerCase();
export const hasPDFSignature = (bytes) =>
  new TextDecoder('latin1').decode(bytes.subarray(0, 1024)).includes('%PDF-');
const genericMIMEs = new Set([
  '',
  'application/octet-stream',
  'binary/octet-stream',
  'application/zip',
]);
async function matchesDOCX(bytes) {
  if (bytes[0] !== 0x50 || bytes[1] !== 0x4b) return false;
  const entries = zipDirectory(bytes);
  if (entries.has('word/document.xml')) return true;
  if (!entries.has('_rels/.rels') || !entries.has('[Content_Types].xml')) return false;
  return (await readEntry(bytes, entries.get('[Content_Types].xml')))
    .toLowerCase()
    .includes(DOCX_MIME + '.main+xml');
}
function sniffDownloadedDOCX(bytes, mime) {
  if (!genericMIMEs.has(mime) || bytes[0] !== 0x50 || bytes[1] !== 0x4b) return false;
  try {
    return zipDirectory(bytes).has('word/document.xml');
  } catch {
    return false;
  }
}

// Ordered response detection preserves PDF signature precedence, then declared
// PDF/DOCX and generic-MIME DOCX sniffing, before MIME-only HTML/plain text.
/** @type {import('../contracts.js').DocumentFormat[]} */
export const RESPONSE_FORMATS = [
  {
    id: 'pdf',
    label: 'PDF',
    mime: 'application/pdf',
    mimes: ['application/pdf'],
    extensions: ['pdf'],
    family: 'binary',
    importable: true,
    searchable: true,
    matches: hasPDFSignature,
    matchesResponse: (bytes, mime) => hasPDFSignature(bytes) || mime === 'application/pdf',
  },
  {
    id: 'docx',
    label: 'DOCX',
    mime: DOCX_MIME,
    mimes: [DOCX_MIME],
    extensions: ['docx'],
    family: 'binary',
    importable: true,
    searchable: true,
    matches: matchesDOCX,
    matchesResponse: (bytes, mime) => mime === DOCX_MIME || sniffDownloadedDOCX(bytes, mime),
  },
  {
    id: 'html',
    label: 'HTML',
    mime: 'text/html',
    mimes: ['text/html', 'application/xhtml+xml'],
    extensions: ['html'],
    family: 'web',
    importable: false,
    matchesResponse: (bytes, mime) => ['text/html', 'application/xhtml+xml'].includes(mime),
  },
  {
    id: 'text',
    label: 'Plain text',
    mime: 'text/plain',
    mimes: ['text/plain'],
    extensions: ['txt'],
    family: 'web',
    importable: false,
    matchesResponse: (bytes, mime) => mime === 'text/plain',
  },
];
// Existing recovery/search consumers deliberately see only importable formats.
export const DOCUMENT_FORMATS = RESPONSE_FORMATS.filter((format) => format.importable);
export const SEARCH_DOCUMENT_FORMATS = RESPONSE_FORMATS.filter((format) => format.searchable);
export const formatById = (id) => DOCUMENT_FORMATS.find((format) => format.id === id) || null;
export const responseFormatByMIME = (type) =>
  RESPONSE_FORMATS.find((format) => format.mimes.includes(mimeType(type))) || null;
export const formatByMIME = (type) =>
  DOCUMENT_FORMATS.find((format) => format.mime === mimeType(String(type || ''))) || null;
export function responseFormat(bytes, contentType) {
  const mime = mimeType(contentType);
  return RESPONSE_FORMATS.find((format) => format.matchesResponse(bytes, mime)) || null;
}
export function captureFormat(bytes, contentType) {
  // Captured HTML is declared by the browser, not sniffed as a download. A page
  // that quotes %PDF- must remain HTML. Declared binary captures retain sniffing.
  const declared = responseFormatByMIME(contentType);
  return declared?.family === 'binary' ? responseFormat(bytes, contentType) : declared;
}

// Preserve the old binary-only API and filename MIME canonicalization policy.
export const documentType = (bytes, type) => {
  const format = responseFormat(bytes, type);
  return format?.family === 'binary' ? format.id : null;
};
export const extractionContentType = (bytes, type) => {
  const format = responseFormat(bytes, type);
  return format?.family === 'binary' ? format.mime : type;
};
/** @type {Record<string, string>} */
const retainedExtensions = {
  'application/json': 'json',
  'application/xml': 'xml',
  'text/xml': 'xml',
};
export const extensionForMIME = (type) =>
  responseFormatByMIME(type)?.extensions[0] || retainedExtensions[mimeType(type)] || 'bin';
