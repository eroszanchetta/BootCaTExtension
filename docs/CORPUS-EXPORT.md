# Corpus preparation and export formats (M5)

Maintenance refactoring, 29 November 2026. Preserve the existing corpus ZIP, report and download behavior. No new export choice, pseudo-XML, portable-project schema, version bump or release artifact replacement.

## Ownership

| Module | Responsibility |
| --- | --- |
| corpus-selection.js | Existing persisted successful/included document selection; no new assessment during export |
| corpus-report.js | Shared corpus rows, full language-audit rows and included/excluded URL-list preparation |
| corpus-export/view.js | Metadata snapshot, projected paths, ordered documents, selected subset and lazy file access |
| corpus-export/storage.js | Bind file readers to the source project identity; storage-specific adapter only |
| corpus-export/serializers.js | Existing UTF-8 URL/seed/tuple lists and JSON sidecars |
| metadata-xlsx.js | XLSX serialization from prepared tables, retaining the old public entry points |
| corpus-export/zip.js | Existing file ordering, text newline policy and Blob-backed ZIP assembly |
| corpus-export/registry.js | The single shipped corpus-zip format, filename/MIME information and serialization dispatch |
| corpus-export-ui.js | Export action, pending-capture gate, download request, receipt display, stale refresh protection and object URL lifetime |
| app.js / project-work.js | Workspace readiness/guidance, exclusive work, draft flushing and project/reset coordination |

project-filename.js contains the existing filename sanitizer, re-exported from project-ui.js for compatibility. export-state.js keeps the existing fingerprint and completion wording. No fingerprint/layout version change is required because output is preserved.

## Shared export view

prepareCorpusExportView receives the saved metadata, project, collections, extension version, one export timestamp and reader functions. It snapshots metadata without reading source/text file bodies. It exposes:

- entries with the existing projected filenames and record/provenance metadata;
- documents in saved URL-list order, and includedDocuments with the persisted successful/included subset;
- each document's originals, text, baseline and rawText as named assets with asynchronous read() methods;
- prepared corpus/language report tables, included/excluded URL lists, draft data and search provenance.

The reader adapter captures the original project id once. Exporters do not need IndexedDB keys, browser APIs or workspace DOM. Callers retain the existing exclusive project lock while preparing and consuming the view; metadata snapshots are not a replacement for protecting lazy body reads against edits. Native Blobs are reused, not converted into a corpus-sized JavaScript ArrayBuffer. Missing required files fail the export rather than silently disappearing.

Selection deliberately uses persisted inclusion and extraction status. It does not rerun detectors/filters or reinterpret older records while exporting. Future formats can read only included text assets, or use shared metadata, without loading unrelated originals.

## Compatibility retained

- Original files, including retained attempts, remain in pages; selected texts in corpus; successful baseline texts in raw-text; raw PDF text in raw-pdf. Excluded usable texts retain their originals/baselines; failed records remain in metadata/reports.
- Existing flattening and collision suffixes are applied once. Storage keys and saved filenames are not rewritten, including nested legacy captured directory names.
- ZIP entry order, filename/report ordering, UTF-8 text, trailing newlines, JSON fields/key order and Report.xlsx structure remain unchanged. Edited/raw/baseline texts retain their distinct roles.
- One timestamp is used for the outer ZIP, workbook and metadata. The Blob-backed ZIP/ZIP64 writer and checksum behavior are unchanged.
- Export checks pending captures and flushes drafts before reading the snapshot. Another window's matching receipt prevents a duplicate download. Changes invalidate the receipt presentation and revoke the previous object URL; stale refreshes cannot restore it.
- Reset/cancellation suppresses late downloads/receipts. Preparation or receipt-write failures preserve retry behavior and do not claim a saved snapshot. A browser download request still does not establish filesystem completion.
- Current wording, colors, section navigation, focus and highlight behavior are preserved. General interaction consistency remains M6 work.

makeMetadataWorkbook, corpusMetadataRows, corpusURLList and excludedURLList remain available from metadata-xlsx.js. makeReportWorkbook serializes already prepared report tables. Existing corpusFiles and extractionMetadata interfaces also remain available.

## Future formats and portable saving

Register a separately agreed exporter with a stable id, filename/MIME and a serializer over the shared view. Add focused selection/metadata/content/cancellation tests. Do not reproduce storage traversal or decide inclusion independently in each exporter. Any new path/id conventions, segmentation, sidecars or report changes require an explicit feature decision.

Only corpus-zip is registered and offered now. A second format will also need its agreed UI/copy and format-aware receipt/identity handling; the legacy ZIP fingerprint/receipt must remain compatible. The registry is an explicit packaged implementation list, not a runtime plugin mechanism. Pseudo-XML and sentence segmentation remain deferred.

Portable .bootcat saving remains a separate complete-project workflow with all project records, texts, originals and queued captures. It is not implemented over the selected corpus view. portable-project.js, portable-ui.js, project transfer and prepareDownloadBlob are unchanged; existing cross-browser/large-file portable checks remain required.

## Validation

The unchanged M1 corpus ZIP and cross-feature baselines pass. New tests directly exercise the public export view, prepared workbook serialization, storage-identity binding, missing-file errors, cancellation, nested capture paths and public UI receipt/reset races. Export-failure integration tests inject failure at the exporter boundary instead of reaching into the workbook implementation. Existing project-dialog VM tests only adapt their legacy source harness to the filename compatibility re-export; broader harness replacement remains M7.

Supplementary fixed-time comparisons of four complete ZIPs (mixed selection, all excluded, empty and nested capture paths) against pre-M5 output were byte-identical, including nested XLSX, JSON and archive timestamps. Full Node 24 unit, both builds, packaging/hash, audit, Firefox and all Playwright/portable checks are required before readiness. This does not claim a new installed-store upgrade test.

## Short manual checklist

Use a saved test project and a development build from this PR.

1. Export a mixed corpus with included, unchecked and issue documents, plus an edited/recovered text. Check ZIP contents, URL lists, originals/baselines and both Report.xlsx tabs.
2. Export once, reopen/refocus the workspace and confirm duplicate export stays disabled. Change inclusion or edit text, then export again; confirm the new selection/text is used.
3. Save/open a .bootcat project, then export its corpus. Confirm project saving remains separate and its originals, choices and metadata survive.
4. In the other browser, export a representative corpus (including a larger original if available) and confirm the download opens normally and the report/texts are readable. Check familiar readiness/download feedback and Go to export highlighting.
