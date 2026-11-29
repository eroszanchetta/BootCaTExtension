import { FILE_LIMIT } from './core.js';
import { DOCUMENT_FORMATS, formatById } from './document-formats/registry.js';
export { DOCUMENT_FORMATS, formatById, formatByMIME, hasPDFSignature } from './document-formats/registry.js';

// Selected bytes, never URL extensions or response hints, determine recovery format.
export async function readImportedDocument(file, limit = FILE_LIMIT) {
  if (!file || !file.size) throw new Error('Choose a non-empty downloaded file.');
  if (file.size > limit) throw new Error(`File exceeds the ${limit / 1024 / 1024} MiB file limit.`);
  const bytes = new Uint8Array(await file.arrayBuffer());
  for (const format of DOCUMENT_FORMATS) {
    let matches;
    try { matches = await format.matches(bytes); }
    catch (error) { throw new Error(`Could not read the selected file: ${error.message}`); }
    if (matches) return { bytes, format };
  }
  const supported = new Intl.ListFormat('en', { type: 'conjunction' }).format(DOCUMENT_FORMATS.map(format => format.label));
  throw new Error(`Unsupported file contents. Choose the downloaded document itself, rather than a sign-in page or CAPTCHA. This version supports ${supported} documents.`);
}
export async function readDocumentFile(file, formatId, limit = FILE_LIMIT) {
  const format = formatById(formatId);
  if (!format) throw new Error('This document format is not supported for import.');
  if (!file || !file.size) throw new Error(`Choose a non-empty ${format.label} file.`);
  if (file.size > limit) throw new Error(`${format.label} exceeds the ${limit / 1024 / 1024} MiB file limit.`);
  const bytes = new Uint8Array(await file.arrayBuffer());
  let matches;
  try { matches = await format.matches(bytes); }
  catch (error) { throw new Error(`Invalid ${format.label} file: ${error.message}`); }
  if (!matches) throw new Error(`This file does not contain a ${format.label}. Choose the document itself, rather than an HTML sign-in page, CAPTCHA or another file format.`);
  return bytes;
}
