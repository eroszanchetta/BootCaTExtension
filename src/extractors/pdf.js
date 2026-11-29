import { DEFAULT_SETTINGS } from '../settings.js';
import { PDFJS_VERSION } from '../pdfjs-version.js';
import { formatPDFPage, formatPDFText } from '../pdf-layout.js';
import { hasPDFSignature } from '../document-formats/registry.js';
import { abortable } from './abortable.js';

export async function extractPDF(bytes, { signal, settings = DEFAULT_SETTINGS, loadPDF = () => import('../vendor/pdfjs/pdf.mjs') }) {
  const pdfjs = await abortable(loadPDF(), signal);
  if (pdfjs.version !== PDFJS_VERSION) throw new Error(`PDF.js version mismatch: expected ${PDFJS_VERSION}, loaded ${pdfjs.version || 'unknown'}. Rebuild and reload the extension.`);
  let port, worker, task;
  try {
    if (typeof Worker === 'function') {
      // Pass a real local worker explicitly: extension URL origins must not trigger
      // PDF.js's cross-origin blob-worker fallback under Manifest V3 CSP.
      port = new Worker(new URL('../vendor/pdfjs/pdf.worker.mjs', import.meta.url), { type: 'module' });
      worker = new pdfjs.PDFWorker({ port });
    }
    task = pdfjs.getDocument({
      data: bytes.slice(), worker,
      useWasm: false, isEvalSupported: false, disableFontFace: true, useSystemFonts: false,
      useWorkerFetch: false, verbosity: 0,
      cMapUrl: new URL('../vendor/pdfjs/cmaps/', import.meta.url).href, cMapPacked: true,
      standardFontDataUrl: new URL('../vendor/pdfjs/standard_fonts/', import.meta.url).href
    });
    const doc = await abortable(task.promise, signal);
    if (doc.numPages > settings.pdfPages) throw new Error(`PDF exceeds the ${settings.pdfPages}-page extraction limit`);
    const rawPages = [], pageMetadata = []; let characters = 0;
    for (let pageNumber = 1; pageNumber <= doc.numPages; pageNumber++) {
      const page = await abortable(doc.getPage(pageNumber), signal);
      try {
        const content = await abortable(page.getTextContent(), signal);
        const formatted = formatPDFPage(content.items, settings.pdfCharacters), { text, rawText } = formatted;
        characters += Math.max(text.length, rawText.length);
        if (characters > settings.pdfCharacters) throw new Error(`PDF text exceeds the ${settings.pdfCharacters.toLocaleString()} character limit`);
        rawPages.push(rawText); pageMetadata.push({ page: pageNumber, characters: Array.from(text).length, rawCharacters: Array.from(rawText).length, joinedLines: formatted.joinedLines });
      } finally { page.cleanup(); }
    }
    let metadata = { info: {} }; const warnings = [];
    try { metadata = await abortable(doc.getMetadata(), signal); }
    catch { signal.throwIfAborted(); warnings.push('PDF metadata could not be read. Text was recovered.'); }
    const empty = pageMetadata.filter(page => !page.characters).length;
    const formatted = formatPDFText(rawPages.join('\n\n'));
    return {
      text: formatted.text, rawText: formatted.rawText,
      formatting: { version: '2', rules: ['normalize-whitespace', 'replace-newlines-unless-preceded-by-dot'], joinedLines: formatted.joinedLines, hyphenation: 'preserved' },
      title: String(metadata?.info?.Title || ''),
      pageCount: doc.numPages, pages: pageMetadata,
      warnings: [...warnings, ...(empty ? [`${empty} page(s) contain no extractable text; scans may require OCR.`] : [])]
    };
  } finally {
    if (task) {
      const cleanup = task.destroy();
      if (signal.aborted) cleanup.catch(() => {}); else await cleanup;
    }
    worker?.destroy(); port?.terminate();
  }
}
export function pdfPreflight(bytes) {
  if (!hasPDFSignature(bytes) && /^\s*(?:<!doctype\s+html|<html\b|<head\b|<body\b|<script\b)/i.test(new TextDecoder().decode(bytes.subarray(0, 1024)))) {
    return { failureKind: 'html-instead-of-pdf', warnings: ['The server labelled this response as PDF, but returned HTML. Open the URL in your browser and download the actual PDF. Original response retained.'] };
  }
  return null;
}
