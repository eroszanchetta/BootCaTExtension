import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RESPONSE_FORMATS, responseFormat, captureFormat, extensionForMIME } from '../src/document-formats/registry.js';
import { DOCUMENT_FORMATS, readImportedDocument, formatByMIME } from '../src/document-formats.js';
import { EXTRACTION_HANDLERS } from '../src/extractors/registry.js';
import { runBinaryExtraction } from '../src/extractors/run.js';
import { extractDownloadedDocument, extractCapturedDocument } from '../src/extraction-dispatch.js';
import { extractDocument } from '../src/extraction.js';
import { DEFAULT_SETTINGS } from '../src/settings.js';
import { DOCX_MIME } from '../src/docx.js';
import { makeZIP } from '../src/zip.js';
import { docxFiles, pdfFixture } from './browser-tests.fixtures.js';

const encode = text => new TextEncoder().encode(text);
const zip = async files => new Uint8Array(await makeZIP(files).arrayBuffer());
const contentNode = text => ({ nodeType: 1, tagName: 'P', childNodes: [{ nodeType: 3, nodeValue: text }], hasAttribute: () => false, getAttribute: () => null });
function htmlOptions({ title = 'Article', text = 'Caffè 中文 corpus.', extractor = 'readability' } = {}) {
  return { extractor, parseHTML: () => ({ querySelectorAll: () => [], getElementsByTagName: () => [] }),
    ReadabilityClass: class { parse() { return { content: contentNode(text), title }; } } };
}

test('format contracts have independent handlers and preserve existing import/search choices', () => {
  assert.deepEqual(RESPONSE_FORMATS.map(format => format.id), ['pdf', 'docx', 'html', 'text']);
  assert.deepEqual(DOCUMENT_FORMATS.map(format => format.id), ['pdf', 'docx']);
  for (const format of RESPONSE_FORMATS) {
    assert.equal(typeof EXTRACTION_HANDLERS[format.id].extract, 'function');
    assert.equal(typeof EXTRACTION_HANDLERS[format.id].metadata, 'function');
    for (const mime of format.mimes) assert.equal(extensionForMIME(mime), format.extensions[0]);
  }
  assert.equal(formatByMIME('text/html'), null, 'HTML does not become an importable recovery file');
  assert.equal(extensionForMIME('application/json'), 'json');
  assert.equal(extensionForMIME('text/xml; charset=utf-8'), 'xml');
  assert.equal(extensionForMIME('image/png'), 'bin');
});

test('response dispatch keeps signature, declared MIME and generic ZIP-sniffing precedence', async () => {
  const word = await zip(docxFiles), presentation = await zip([{ name: 'ppt/presentation.xml', data: '<p/>' }]);
  for (const type of ['application/pdf', DOCX_MIME, 'text/html', 'text/plain', 'application/octet-stream']) {
    assert.equal(responseFormat(pdfFixture(), type).id, 'pdf', type);
  }
  assert.equal(responseFormat(word, DOCX_MIME).id, 'docx');
  assert.equal(responseFormat(word, 'application/pdf').id, 'pdf');
  assert.equal(responseFormat(word, 'application/octet-stream').id, 'docx');
  assert.equal(responseFormat(word, 'text/html').id, 'html', 'non-generic MIME still controls non-PDF responses');
  assert.equal(responseFormat(presentation, 'application/zip'), null);
  assert.equal(responseFormat(encode('PKbroken'), 'application/zip'), null);
  assert.equal(responseFormat(encode('<html>Sign in</html>'), 'application/pdf').id, 'pdf');
});

test('import contents override names/MIME and retain broader DOCX package validation than download sniffing', async () => {
  const alternative = docxFiles.map(file => ({ name: file.name === 'word/document.xml' ? 'content/main.xml' : file.name,
    data: file.data.replaceAll('word/document.xml', 'content/main.xml') }));
  const bytes = await zip(alternative);
  assert.equal(responseFormat(bytes, 'application/octet-stream'), null, 'legacy generic response sniffing requires standard body path');
  const imported = await readImportedDocument(new File([bytes], 'misleading.pdf', { type: 'application/pdf' }));
  assert.equal(imported.format.id, 'docx');
  assert.equal(responseFormat(imported.bytes, imported.format.mime).id, 'docx');
  await assert.rejects(readImportedDocument(new File(['<html>Login</html>'], 'real.pdf', { type: 'application/pdf' })), /Unsupported file contents/);
});

test('captured HTML/plain text retain MIME-only routing even when the text quotes a PDF signature', async () => {
  const bytes = encode('<article>Explanation of %PDF-1.7 headers</article>');
  assert.equal(responseFormat(bytes, 'text/html').id, 'pdf');
  assert.equal(captureFormat(bytes, 'text/html').id, 'html');
  const captured = await extractCapturedDocument(bytes, 'text/html', htmlOptions());
  assert.equal(captured.status, 'ok'); assert.equal(captured.extractor, 'mozilla-readability');
  assert.equal(captured.text, 'Caffè 中文 corpus.');
  const text = await extractCapturedDocument(encode('%PDF- is a signature'), 'text/plain');
  assert.equal(text.extractor, 'plain-text'); assert.equal(text.status, 'ok');
  assert.equal((await extractCapturedDocument(pdfFixture(), 'application/octet-stream')).status, 'unsupported');
  assert.equal(captureFormat(pdfFixture(), DOCX_MIME).id, 'pdf', 'declared binary captures retain signature precedence');
});

test('web facade stays synchronous and plain-text decoding/normalization uses the common result contract', async () => {
  const bytes = encode('Caffè\r\n\r\n中文 😀');
  const direct = extractDocument(bytes, 'text/plain; charset=utf-8');
  assert.equal(typeof direct.then, 'undefined');
  assert.deepEqual(await extractDownloadedDocument(bytes, 'text/plain; charset=utf-8'), direct);
  assert.equal(direct.text, 'Caffè\n\n中文 😀');
  assert.equal(direct.characters, Array.from(direct.text).length);
  assert.equal(direct.encoding, 'utf-8');
  assert.equal(direct.included, true);
  assert.equal(extractDocument(pdfFixture(), 'application/pdf').status, 'unsupported');
});

test('web result handling preserves access-screen exclusion, explicit extractor failures and original retention', async () => {
  const blocked = await extractCapturedDocument(encode('<html>Login</html>'), 'text/html', htmlOptions({ title: 'Sign in' }));
  assert.equal(blocked.status, 'ok'); assert.equal(blocked.included, false);
  assert.match(blocked.warnings.join(' '), /Excluded by default/);
  const unavailable = await extractDownloadedDocument(encode('<html>Article</html>'), 'text/html', { ...htmlOptions(), extractor: 'defuddle', DefuddleClass: undefined });
  assert.equal(unavailable.status, 'failed'); assert.match(unavailable.warnings.join(' '), /Defuddle library did not load/);
  const unsupported = await extractDownloadedDocument(encode('original'), 'application/json');
  assert.equal(unsupported.status, 'unsupported'); assert.equal(unsupported.text, ''); assert.equal(unsupported.included, false);
  assert.match(unsupported.warnings[0], /Original file retained/);
});

test('shared binary runner supports a new handler without a format-id branch', async () => {
  const bytes = encode('original bytes'), settings = { ...DEFAULT_SETTINGS, pdfCharacters: 100 };
  let calls = 0;
  const handler = { metadata: () => ({ extractor: 'fixture-parser', extractorVersion: '1' }), textLimit: 'pdfCharacters', emptyTextMessage: 'No fixture text.',
    extract: async (input, options) => { calls++; assert.equal(input, bytes); assert.ok(options.signal); return { text: 'Caffè\r\n中文 😀', warnings: ['Fixture notice'], title: 'Fixture title' }; } };
  const result = await runBinaryExtraction(bytes, { id: 'fixture-format' }, handler, { settings });
  assert.equal(result.format, 'fixture-format'); assert.equal(result.status, 'ok'); assert.equal(result.included, true);
  assert.equal(result.extractor, 'fixture-parser'); assert.equal(result.text, 'Caffè\n中文 😀');
  assert.equal(result.characters, Array.from(result.text).length); assert.deepEqual(result.warnings, ['Fixture notice']);
  assert.equal(calls, 1);
  const limited = await runBinaryExtraction(bytes, { id: 'fixture-format' }, handler, { settings: { ...settings, pdfCharacters: 2 } });
  assert.equal(limited.status, 'failed'); assert.equal(limited.text, ''); assert.match(limited.warnings.join(' '), /Original file retained/);
});

test('binary preflight, input bounds, cancellation and timeouts keep their existing ordering and result states', async () => {
  let called = false;
  const handler = { metadata: () => ({ extractor: 'fixture-parser', extractorVersion: '1' }), textLimit: 'pdfCharacters', emptyTextMessage: 'No fixture text.',
    extract: async () => { called = true; throw new Error('Must not run'); } };
  const bytes = encode('original');
  const limited = await runBinaryExtraction(bytes, { id: 'fixture' }, handler, { settings: { ...DEFAULT_SETTINGS, fileMiB: 0 } });
  assert.equal(limited.status, 'failed'); assert.equal(called, false); assert.match(limited.warnings.join(' '), /MiB extraction limit/);
  const controller = new AbortController(); controller.abort();
  const cancelled = await runBinaryExtraction(bytes, { id: 'fixture' }, handler, { signal: controller.signal });
  assert.equal(cancelled.status, 'failed'); assert.equal(called, false); assert.match(cancelled.warnings.join(' '), /cancelled/);
  const preflight = await extractDownloadedDocument(encode('<html>Sign in</html>'), 'application/pdf', { signal: controller.signal, settings: { ...DEFAULT_SETTINGS, fileMiB: 0 } });
  assert.equal(preflight.failureKind, 'html-instead-of-pdf', 'PDF wrapper diagnosis still precedes bounds and cancellation');
  const timeout = new AbortController(); timeout.abort(new DOMException('Timed out', 'TimeoutError'));
  const timedOut = await runBinaryExtraction(bytes, { id: 'fixture' }, handler, { signal: timeout.signal });
  assert.match(timedOut.warnings.join(' '), /timed out after/); assert.equal(timedOut.included, false);
});
