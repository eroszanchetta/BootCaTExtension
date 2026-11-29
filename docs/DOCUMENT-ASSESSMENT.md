# Document assessment and corpus filters (M2)

Maintenance refactoring, 29 November 2026. Preserve 2.2 behavior and saved data; add no new filter, setting or format.

## Ownership

- `src/document-criteria/language.js`: pure language-review rules, language labels/validation, descriptions, acceptance and invalidating acceptance when text is edited. Detector execution stays in `language-detection.js` and `language-detectors/`.
- `src/document-criteria/length.js`: independent inclusive character-range assessment, descriptions and acceptance. Counts still come from extraction/editing; technical processing limits are not corpus filters.
- `src/document-assessment.js`: criterion definitions, pending-review classification, final inclusion, manual choice/acceptance, recovery/replacement decision preservation and existing short resolution labels. No browser API, storage transaction or DOM dependency.
- `src/project-store.js`: atomic persistence, identity/revision checks and original/text retention. It invokes `applyCorpusFilters` at the existing save boundaries and when corpus options change.
- Workspace rows, text preview and download completion use the shared review predicates/descriptions. Recovery feedback uses the same pending criteria. UI timing, navigation, focus, color and wording remain unchanged; broader interaction cleanup belongs to M6.

Compatibility re-exports retain `applyLengthFilter`, `hasDocumentWarning`, `hasLengthWarning` and `lengthMessage` in corpus-options.js, language helpers in language-detection.js, and preserveRecoveryInclusion in recovery-feedback.js. This allows callers to move independently; it does not add a second policy implementation.

## Existing rules retained

| Situation | Result |
| --- | --- |
| Download failed, no document, failed/unsupported extraction | Needs attention; review acceptance cannot manufacture usable text |
| Language mismatch/uncertainty or out-of-range length, not accepted | Needs attention and not included after persistence |
| Two outstanding criteria, one cleared | Other criterion still blocks inclusion |
| Usable text deliberately unchecked | Excluded without becoming an issue |
| Include anyway | Accept outstanding criteria, record applicable manual actions and explicit inclusion |
| Length bounds changed after manual inclusion/length acceptance | Existing 2.2 acceptance remains effective |
| Text edited after language acceptance | Acceptance/timestamp cleared for the new language assessment; manual inclusion/exclusion retained for reconciliation |
| Captured/imported replacement | Preserve existing exclusion/length decisions under the same 2.2 rules; reassess language; keep originals/provenance |
| Saved text has manual edits | Existing retry/replacement guards keep those edits intact |

`inclusionBaseline` keeps the existing precedence: explicit inclusionOverride, previous length baseline, previous language baseline, current included value. The final decision combines that baseline with all outstanding criteria. Failed extraction remains separate from filter review.

Language execution retains its standalone staged-result contract: it reads its prior language baseline (or current inclusion), rather than silently interpreting project length settings. Storage then reconciles the staged result with all criteria and current project bounds before committing it. Passive saves/settings reconciliation never execute language detection. Detector strategy/sampling, recheck timing and diagnostics are unchanged.

The existing checkbox path can bypass a length warning via explicit inclusion but cannot accept a pending language warning. The interface normally disables this checkbox for outstanding warnings; Include anyway is the visible action. M2 preserves this distinction rather than redefining manual choices during refactoring.

Saved `languageCheck`, `lengthCheck`, inclusionOverride, manualInterventions and all diagnostic fields retain their shapes. No migration, portable-project version change or export schema/layout change is introduced. Stored document ordering and Blob ownership are unchanged.

## Adding a future criterion

1. Define its independent pure assessment/review functions in document-criteria. Return metadata rather than changing inclusion or storing data. Keep technical extraction failures distinct.
2. Add an explicit definition in DOCUMENT_CRITERIA: stable id/field, hasWarning, message, accept, manualAction and acceptedMessage. Synchronous criteria can provide assess(extraction, options, baseline). Language demonstrates an explicit asynchronous assessment path: do not run remote/browser work during a storage transaction.
3. Agree the new settings, validation/defaults, persistence/portable compatibility, reassessment triggers and manual override policy. A new criterion is a product change and requires that work; the registry is not a runtime plugin system.
4. Test composition with existing criteria, exclusions, manual acceptance, text replacement/editing, reopening and exports. Generic pending-issue checks, review messages, acceptance and final inclusion consume the criterion definition. Audit action-specific recovery/status wording for the new criterion; M2 preserves the existing two criteria's labels/priorities.

## Validation

The M1 cross-feature and exact-export baselines remain unchanged. `tests/document-assessment.test.js` directly exercises the public decision API, combined criteria, legacy baseline precedence, idempotence, explicit/asynchronous checks, manual decisions and failure/recovery distinctions. Existing persistence, concurrency, recovery, text review, language, length, export and portable/browser suites remain required.

During refactoring, 1,518 generated length/language assessment cases were also compared against the merged pre-M2 source with identical results. This is supplementary characterization, not language-accuracy evaluation or a replacement for behavioral tests. PR validation is the authority for the final commit's automated status.

## Short manual checklist

Use a test project or saved copy, in a browser build from this PR.

1. Set a minimum above a saved document's length. It should move to Documents with issues. Relax the bound; it should return in its original list position. An explicitly unchecked document must remain unchecked.
2. Give a document both a length warning and a language warning (select a different project language and explicitly recheck). Clear only the length restriction: the language warning must remain. Use Include anyway: the document should return with a hand tooltip and brief recovery feedback.
3. Edit an accepted document and save. Confirm language is assessed again, length is checked against the saved bounds, and the original remains available. A failed document recovered with usable text should follow the same checks.
4. Save/open the project, then export. Confirm inclusion choices and issues survive, the completion banner agrees with the issue list, and the ZIP/report contain the expected included texts. Repeat the basic filter/include action in the other browser if convenient.
