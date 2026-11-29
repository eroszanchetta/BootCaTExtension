import { extractPDF, pdfPreflight } from './pdf.js';
import { extractDOCX } from '../docx.js';
import { PDFJS_VERSION } from '../pdfjs-version.js';
import { extractHTML, htmlMetadata } from './html.js';
import { extractPlainText } from './plain-text.js';

// Retain the legacy binary error-name mapping for both existing formats. New
// handlers choose their own mapping instead of inheriting a PDF-specific label.
const passwordFailure = error => error.name === 'PasswordException'
  ? 'Password-protected PDF. Unlock it before importing; password entry is not supported yet.' : null;

// Parsing implementations and their result/limit policy, independent of fetching,
// corpus assessment, browser storage, file picking and workspace DOM controls.
export const EXTRACTION_HANDLERS = {
  pdf: { extract: extractPDF, metadata: () => ({ extractor: 'pdfjs', extractorVersion: PDFJS_VERSION }),
    preflight: pdfPreflight, errorMessage: passwordFailure, textLimit: 'pdfCharacters', emptyTextMessage: 'No extractable text found. Scanned PDFs may require OCR.' },
  docx: { extract: extractDOCX, metadata: () => ({ extractor: 'bootcat-docx', extractorVersion: '2' }),
    errorMessage: passwordFailure, textLimit: 'docxCharacters', emptyTextMessage: 'No usable body text was found in this DOCX document.' },
  html: { extract: extractHTML, metadata: htmlMetadata },
  text: { extract: extractPlainText, metadata: () => ({ extractor: 'plain-text', extractorVersion: '1' }) }
};
