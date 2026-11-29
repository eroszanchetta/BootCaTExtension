# Maintenance between 2.2 and 2.3

Agreed 29 November 2026. Prioritize modularity for corpus filters, search engines, document extraction and export formats. Include UI feedback and interaction consistency in this phase. M1 is authorized; subsequent packages follow the agreed sequence in separate reviewable PRs.

## Constraints and delivery

- Preserve 2.2 behavior and existing stored/portable project formats. No version bump or store artifact replacement in M1.
- Keep manual decisions, originals, baseline and edited texts, provenance, ordering, detector diagnostics and personal preferences intact.
- Keep Chrome 120 / desktop Firefox 140 support, permissions, CSP, PDF.js local worker and reviewed compatibility/hash guards unchanged.
- Check GitHub first; preserve local uncommitted work. Publish branches and unmerged PRs, run all required checks and fix failures before calling a PR ready. Merging remains the maintainer's action.
- Report discovered behavior defects separately; do not silently redefine the baseline to fix them.
- Exclude new criteria, Bing, new document/export formats, pseudo-XML and sentence segmentation, dependency upgrades and framework migration. Do not redesign the interface or alter wording without agreement.

## M1 — Establish the compatibility baseline

Capture contracts before moving product responsibilities. Add tests using public storage/assessment APIs that combine length and language issues, Include anyway, explicit exclusion, settings changes, manual text recovery, retry protection and portable reopening. Pin actual corpus export contents, selection, paths, retained files, text newlines and report structure. Retain existing targeted tests rather than duplicating every individual case.

Begin browser-suite decomposition with portable projects. Separate round trips and actual large-file downloads into independently runnable, named scenarios. Each scenario owns fresh browser contexts, a local fixture server and temporary files, including failure cleanup. Keep HTML/PDF/DOCX originals, Unicode edits, baseline/raw text, pending captures, ZIP64 and the Firefox large-original download regression covered. Extract fixture setup through public modules without rewriting app source.

M1 does not replace the entire workspace test harness. The export integration test still uses the existing harness to exercise the actual controller; document this limitation and remove its private-state/source hooks as M2–M7 expose the corresponding public interfaces. Split further popup/workspace browser scenarios alongside those boundaries.

Acceptance: existing regression suites pass, the new cross-feature/export contracts pass, each portable scenario runs alone, and failure reports identify the scenario. No runtime source or dependency changes.

## M2 — Centralize document assessment and filters

Implementation and manual checklist: [DOCUMENT-ASSESSMENT.md](DOCUMENT-ASSESSMENT.md). M1 is merged in PR #82; M2 readiness is determined by checks on its unmerged PR.

Separate language/length assessments from a single decision layer combining issues, acceptance and deliberate inclusion/exclusion. Share issue descriptions with rendering and completion/recovery feedback. Keep technical processing limits distinct from corpus selection. Adapt to existing saved fields instead of migrating project format.

Acceptance: clearing one issue does not clear another or restore a deliberate exclusion; editing, recovery, rechecks and reopening retain 2.2 semantics. A new criterion has a documented integration point independent of extraction and storage plumbing.

## M3 — Complete search-engine adapters

Implementation and manual checklist: [SEARCH-ADAPTERS.md](SEARCH-ADAPTERS.md). M2 is merged in PR #83; M3 readiness is determined by checks on its unmerged PR.

Consolidate names/presentation, query capabilities, URL construction/recognition, result selectors/redirects, provider gates, collection identity and refresh requirements. Keep tab ownership, query history, manual No results and batch coordination provider-neutral. Preserve DDG appended-result identity and Google unreadable-link guidance. Injected functions must remain self-contained or receive serializable adapter data explicitly.

Acceptance: common adapter contract tests plus existing engine-specific fixtures pass, with no live-provider heuristic changes. Future Bing work primarily adds an adapter, its presentation settings and fixtures.

## M4 — Unify format dispatch and extraction

Implementation and manual checklist: [FORMAT-DISPATCH.md](FORMAT-DISPATCH.md). M3 is merged in PR #84; M4 readiness is determined by checks on its unmerged PR.

Share format metadata and dispatch across downloads/imports. Preserve byte-based validation for imported files and existing MIME/content-sniffing precedence for responses. Provide consistent extraction results from separate PDF, DOCX, HTML and plain-text implementations; retain independent Readability/Defuddle choices. Keep fetching, session recovery, parsing, limits/cancellation and corpus assessment separate.

Acceptance: all existing extraction/recovery/security fixtures pass, including wrapper/access responses, unsupported content and failures; adding a format does not require another parsing branch in the workspace controller. No OCR or PDF algorithm rewrite.

## M5 — Separate corpus preparation and export formats

Implementation and manual checklist: [CORPUS-EXPORT.md](CORPUS-EXPORT.md). M4 is merged in PR #85; M5 readiness is determined by checks on its unmerged PR.

Extract a shared export view with document selection, metadata, safe paths and lazy access to stored Blobs. Move current ZIP assembly out of app.js; separate report/text serializers and UI download/receipt handling. Keep .bootcat project saving separate because it preserves complete project state.

Acceptance: M1 export paths/content/report semantics are unchanged, large-file saving and cancellation still work, and future exporters can reuse selection/metadata without knowing workspace DOM or IndexedDB details.

## M6 — UI feedback and interaction consistency

Implementation and manual checklist: [UI-INTERACTIONS.md](UI-INTERACTIONS.md). M5 is merged in PR #86; M6 readiness is determined by checks on its unmerged PR.

Inventory each interaction's trigger, tone, text, highlight target/duration, scroll destination, focus, deferral, dismissal and lifecycle cleanup. Share small reveal/highlight utilities and consistent operation-outcome presentation. Preserve deliberate differences: Go to export focuses its control; recovery reveals rows without taking focus; modal editors defer automatic navigation. Keep highlight behavior for reduced motion.

Standardize dialog close/save/cancel/focus restoration and cleanup conventions. Do not combine all feedback into one generic banner: persistent download receipts, operation feedback and transient highlights have different lifetimes.

Acceptance: focused Playwright scenarios cover overlapping operations, open dialogs, row replacement, project switches, keyboard focus, narrow layouts and reduced motion. Passive refreshes must not repeat recovery navigation; existing wording and visuals remain unchanged unless separately agreed.

## M7 — Finish controller cleanup and safeguards

Implementation, ownership, remaining test limitations and manual checklist: [CONTROLLER-MAINTENANCE.md](CONTROLLER-MAINTENANCE.md). Extension recipes: [EXTENDING-BOOTCAT.md](EXTENDING-BOOTCAT.md). M6 is merged in PR #87; M7 readiness is determined by checks on its unmerged PR.

Complete focused modules for document rendering, download orchestration, recovery and export, with explicit shared-state ownership. Preserve project/document locking and extraction-queue priority. Add formatting/linting with mechanical changes separate from functional refactors, then targeted type documentation/checking for stored records, assessment/extraction results, adapter data, messages and export inputs. No wholesale typing rewrite.

Harden source packaging against accidental local handoff/OS files; retain clean-source release verification. Document how to add a criterion, engine, extractor and exporter.

Acceptance: checks pass, state ownership and extension contracts are documented, remaining source-rewriting/private-variable test dependencies are explicitly resolved or recorded with a reason, and no unapproved product behavior/schema change has been introduced.

## Compatibility coverage and commands

| Contract | Baseline checks |
| --- | --- |
| Combined issues, overrides, edits, recovery and portable reopening | tests/compatibility-baseline.test.js; corpus-options, text-review, manual-intervention, recovery-feedback and portable-project tests |
| Stable order in both sections and after transfer | document-order tests; compatibility baseline |
| Actual export selection, paths, text and report shape | compatibility baseline; metadata-xlsx, export-state and export-guidance tests |
| Concurrency, stale writes and retry protection | concurrent-work, persistence and project-lifecycle tests; full Chromium browser workflow |
| Preferences and legacy defaults | settings, project and language-strategies tests; popup checks |
| Navigation, highlights, dialogs and focus | workspace-sections/review-ui tests; Chromium/Firefox popup/workspace browser checks; expand in M6 |
| Portable exchange, ZIP64 and real large-file download | four isolated portable browser scenarios; portable-project and zip-blob tests |

Run `npm run lint`, `npm run format:check`, `npm run check:types`, `npm test`, `npm run package`, `node scripts/verify-release-package.mjs`, `npm run verify:source`, `npm run lint:firefox`, `npm run test:popup`, `npm run test:browser`, `npm run test:portable`, and `npm run test:interactions`. Use Node 24 and the pinned Playwright environment in CI. Do not call source-level checks an installed-store upgrade test or an accuracy evaluation of language detection.

List isolated portable scenarios with `npm run test:portable -- --list`. Run one with `npm run test:portable -- firefox-project-download`; omit names to run all four. Each scenario starts with a fresh browser context and imported project, so a previous scenario's data is never required.

Historical starting point: 304 unit tests pass on the merged 2.2 source (main b2ca74b914dfcbc99de0510d2b9dd5e7c471a4d7). M1 validation is reported on its PR; this document does not claim checks for future packages.
