# Adding a corpus criterion, search engine, extractor or exporter

Keep fetching, parsing, corpus assessment, persistence, presentation and output
serialization separate. Never accept executable adapters from saved projects or
webpages. Validate inputs at the boundary; saved version 2.2 records retain their
legacy defaults and deliberate manual decisions.

## Criterion

Add a descriptor to the criteria registry in document-assessment.js and its focused
implementation under document-criteria/. Supply pending-warning detection, a
brief description, acceptance handling/action and (for synchronous criteria) an
assessment function. Preserve inclusionBaseline / resolveInclusion: clearing one
criterion must not clear another or restore an explicit exclusion. Asynchronous
checks need an explicit recheck path; passive metadata refresh must not rerun them.
Add validation/defaults/settings and report fields only as part of an agreed data
contract. Exercise combined criteria, acceptance, edit invalidation, exclusions,
legacy reopening and portable transfer. See DOCUMENT-ASSESSMENT.md.

## Search engine

Add packaged serializable data under search-engines/ and register it in registry.js.
Match SearchEngineAdapter in contracts.js: recognition/query/filter rules, selectors,
redirects, owned hosts, provider gates, collection identity and presentation colors.
Keep injection functions self-contained, supplying explicit serializable data;
use the shared palette generator rather than engine-specific stylesheet branches.
Do not change batch/history/tab ownership for one provider. Test query encoding,
recognition, redirects, unreadable links, result-set changes, gates and stale tabs,
plus the real injected closure contract. No automatic no-results heuristic is
implied; retain deliberate manual No results and rerun. See SEARCH-ADAPTERS.md.

## Document format / extractor

Add format metadata and ordered detection to document-formats/registry.js, then a
parser implementation and handler in extractors/registry.js. DocumentFormat and
ExtractionResult describe the boundaries. Download signature/MIME precedence,
browser-captured MIME and imported-file byte validation are intentionally distinct.
Choose explicit file/text/time limits, cancellation, metadata and error messages;
keep parsing free of network, storage, inclusion and workspace DOM responsibilities.
Reuse the common extraction runners and document-assessment layer. Include valid,
mislabelled, wrapper/access, malformed, oversized and cancelled fixtures, and prove
original bytes remain available. See FORMAT-DISPATCH.md and PDFJS-STORE-BUILD.md.

## Corpus exporter

Implement a serializer over CorpusExportView and register it in
corpus-export/registry.js with format identity, filename/MIME and serialization.
Use prepared selection, report tables and safe projected paths; consume lazy Blob
readers and cancellation rather than loading complete originals into memory.
Keep original storage keys and current ZIP/report bytes stable. Workspace actions,
locks, pending captures, browser download receipt and object URL ownership stay
in corpus-export-ui.js. The .bootcat archive is a complete-project workflow, not
an exporter of included documents. Test inclusive/excluded selection, Unicode,
legacy paths/collisions, missing files, cancellation and large Blobs. See
CORPUS-EXPORT.md. Pseudo-XML and segmentation require their own agreed format plan.

For every extension, update the contract/check fixtures and reviewer documentation,
run lint/format/types/unit checks and all Playwright workflows, then package and
verify a clean-source rebuild. Add formatter coverage for changed legacy files.
