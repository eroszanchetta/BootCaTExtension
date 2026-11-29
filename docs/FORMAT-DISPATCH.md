# Format dispatch and extraction (M4)

Maintenance refactoring, 29 November 2026. Preserve current HTML, plain-text, PDF and DOCX behavior. No new format, OCR, parser upgrade, permission, setting or saved/export schema change.

## Ownership

| Module | Responsibility |
| --- | --- |
| document-formats/registry.js | Format metadata, MIME/extension lookup, response/capture detection and content-based import matchers |
| document-formats.js | Existing public recovery/import validation API and byte/file-size validation |
| extraction-dispatch.js | Select format/handler for a response or captured document; keep the legacy web API synchronous |
| extractors/registry.js | Explicit handler definitions, extractor metadata, text limits, empty-text/preflight/error policies |
| extractors/run.js | Existing result contracts, decoding, bounds, cancellation/timeouts and success/failure normalization |
| extractors/pdf.js | Existing PDF.js parsing, local worker lifecycle, page/metadata handling and PDF wrapper diagnosis |
| docx.js | Existing bounded ZIP/XML DOCX parser and package inspection helpers; algorithm unchanged |
| extractors/html.js | Readability/Defuddle selection, detached DOM sanitization and main-content extraction |
| extractors/plain-text.js | Plain-text normalization |
| extractors/text-utils.js | Existing charset decoding, whitespace normalization and DOM-to-text conversion |
| app.js / project-work.js / project-store.js | Transport/recovery orchestration, locks/queue, assessment and atomic storage; no parsing dispatch branch in the workspace |

`binary-extraction.js` and `extraction.js` remain compatibility facades. Existing imports, constants and synchronous extractDocument behavior are retained. PDF layout helpers now import text normalization directly, avoiding a cycle through the dispatcher.

## Detection policies retained

One registry provides format knowledge; distinct entry points retain each source's trust rules:

| Input | Existing selection policy |
| --- | --- |
| Downloaded response | PDF signature first; declared PDF/DOCX next; standard DOCX ZIP sniffing for generic MIME; otherwise MIME-only HTML/XHTML/plain text |
| Captured HTML/plain text | Browser-declared MIME only; an HTML page quoting %PDF- remains HTML |
| Declared binary capture/import | Existing binary signature/MIME precedence; source bytes are still retained |
| Selected recovery file | Contents determine PDF/DOCX, regardless of filename or File.type; reject login/CAPTCHA HTML or unrelated archives |

DOCX import validation still accepts an alternative main-document path identified through package content types/relationships. Generic downloaded ZIP sniffing intentionally still requires word/document.xml. A ZIP signature alone does not establish DOCX. The two paths share package helpers without broadening the download heuristic.

DOCUMENT_FORMATS and formatById/formatByMIME keep their importable PDF/DOCX view for existing consumers. RESPONSE_FORMATS also includes HTML and plain text; SEARCH_DOCUMENT_FORMATS is a separate capability-derived view. Adding extraction/import support need not automatically advertise a new search restriction. Existing search choices remain PDF and DOCX.

Filename extension lookup uses the shared metadata. Existing JSON/XML passthrough extensions and .bin fallback are retained for unsupported originals. Captures keep their existing filename policy; response sniffing still canonicalizes binary filename MIME only, without replacing the recorded server MIME.

## Extraction contract and safeguards

Every handler supplies its own parser and metadata; shared runners return the existing status, extractor/version, encoding, title, language, characters, included, warnings and text semantics. Binary results retain format and optional PDF raw/layout/page metadata. Web results keep their existing fields; no synthetic format field or new result schema is persisted.

- Downloading/credential retries, file picking, language/length review and storage stay outside extractors.
- Binary handlers run under the existing extraction timeout/abort signal and file/text bounds. PDF page limits and DOCX archive/XML expansion/element safeguards remain in their parsers.
- HTML/plain-text size and DOM limits remain separate. HTML still runs synchronously without an interruptible timeout. No new HTML timeout/cancellation promise is made.
- PDF HTML-wrapper diagnosis still precedes parser loading, input bounds and cancellation. Empty/scanned/password-protected/invalid documents keep the same failures, warnings and original-file retention.
- PDF.js stays pinned and hash guarded. Its module/worker/cmaps/fonts resolve to the same packaged vendor directory from the new module location. Explicit local Worker, copied input bytes, disabled eval/Wasm and existing cleanup are retained.
- HTML remains detached, active markup is removed, and Defuddle cannot fetch extra resources. Missing selected libraries do not silently invoke another extractor.
- Character counting, charset precedence, whitespace/PDF line treatment, raw/baseline text, manual edits, provenance, document order and export contents are unchanged.

## Adding a future format

1. Add a definition with id, label, MIME aliases/extensions and explicit response/import/search capabilities. Define signature/MIME precedence and content-based import validation deliberately. Do not infer trustworthy contents from a filename.
2. Implement a parser with no transport/storage/UI responsibilities and register it in EXTRACTION_HANDLERS. Supply extractor metadata, result warnings and the relevant text limit; binary handlers may provide preflight and error mapping. The shared runner handles format-neutral normalization and bounds, without another format-id branch in app.js.
3. Agree new processing settings, security bounds, asset/dependency packaging, labels and any portable/export implications separately. Current settings are not silently reused as the policy for an unrelated format.
4. Add valid, misleading-MIME, unsupported, empty, malformed, limit, cancellation and original-retention fixtures. Verify real parser/browser behavior, preview, file recovery, saving/reopening and export. A test-only handler in the M4 tests demonstrates the runner contract; it is not a runtime plugin interface.

## Validation

The unchanged M1 compatibility/export baselines and existing extraction/PDF-security/DOCX/recovery suites remain required. M4 adds public contract tests for detection precedence, import-vs-response distinctions, quoted PDF signatures in captures, synchronous web compatibility, result handling and a new test-only binary handler. A supplementary comparison of 720 format/filename/download/capture cases matched pre-M4 results. This is characterization, not a claim of improved extraction accuracy.

Run the full Node 24 unit suite, both builds, package/hash verification, Firefox validation and all Chromium/Firefox Playwright/portable suites. Native browser execution is especially important for relocated PDF worker/assets and real DOMParser/Readability/Defuddle behavior. Final readiness is recorded on the unmerged PR.

## Short manual checklist

Use a test project and development build from this PR.

1. Download a normal web page with each HTML extractor and a plain-text URL. Preview text and accented/non-Latin characters; confirm changing the HTML extractor only affects future extractions.
2. Download a real text-bearing PDF and DOCX. Check preview/layout, character counts and retained originals. Scanned/protected PDFs should still need attention rather than produce a successful corpus text.
3. Recover a failed document using the picker and drag-and-drop with PDF/DOCX. Confirm the correct format, brief feedback, original row order and retained source. If convenient, try a misleading filename and confirm contents determine import format.
4. Save/open the project and export. Confirm included texts, original files and the report are present. Repeat a PDF extraction/recovery in the other browser to cover its real worker/parser path.
