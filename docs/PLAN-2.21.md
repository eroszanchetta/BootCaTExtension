# BootCaT 2.21 — user-experience plan

Final agreed scope, 30 November 2026. Maintenance M1–M7 is complete. The next release is **2.21**, focused on user experience. The work packages below are planned, not implemented by this documentation change.

Current starting point: main commit [`df31097d303fbf41887dbe4f401a43a943246c5c`](https://github.com/eroszanchetta/BootCaTExtension/commit/df31097d303fbf41887dbe4f401a43a943246c5c), which merges the maintenance closeout. The fixed code baseline, successful checks and limitations are recorded in [MAINTENANCE-BASELINE.md](MAINTENANCE-BASELINE.md). The source currently declares version `2.2.0`. Use 2.21 as the agreed release name; set the package/manifest version during release preparation, without silently substituting 2.2.1 or 2.3.

## Work-package overview

| Package | Scope | Initial status |
| --- | --- | --- |
| WP1 | Compact GitHub README | Planned |
| WP2 | Branding, popup layout and manual-indicator asset | Planned |
| WP3 | Immediate and correctly cleared operation feedback | Planned |
| WP4 | Pause/resume, whole-list counters and download controls | Planned |
| WP5 | Smooth navigation and linked URL/document tracking | Planned |
| WP6 | Manual-intervention meaning and language rechecks | Planned |
| WP7 | Extensible tutorial mechanism and introductory corpus guide | Planned |

Implement in this order unless the user changes the sequence. Each package receives a separate reviewable, unmerged PR. WP4 and WP7 are substantial UX packages. Review concrete layouts within those packages before expanding their interaction scope. WP7 reuses WP3–WP5 feedback/navigation behavior. WP2 changes the hand artwork; WP6 changes when it appears.

## Delivery and compatibility

- Check GitHub first before every package or follow-up: the maintainer may have changed main. Preserve unrelated local changes, especially the uncommitted handoff files.
- The user has authorized automatic branch publication and unmerged PR creation for this project. Run and fix all required automated checks before calling a PR ready. Merging remains the maintainer's action.
- Preserve project identity checks, document/project locks, cancellation, recovery priority, saved texts, originals, manual inclusion choices and stable URL-list order. Keep the .bootcat format and existing corpus/report data readable. Do not discard history to simplify presentation.
- Use the maintenance boundaries and registries; see [CONTROLLER-MAINTENANCE.md](CONTROLLER-MAINTENANCE.md) and [EXTENDING-BOOTCAT.md](EXTENDING-BOOTCAT.md). Avoid new frameworks, unnecessary dependencies, permissions or a wholesale controller rewrite.
- Keep user-facing text brief. Keyboard operation, visible focus, meaningful names for icon controls, reduced motion, popup bounds and narrow layouts are acceptance requirements.
- Preserve prepared 2.2 release ZIPs. This plan does not authorize store submission or replacement of release artifacts.
- Use Node.js 24 and the pinned Playwright environment. Run the standard CI checks: lint, curated formatting, targeted types, unit tests, dependency audit, packaging/PDF.js verification, clean-source reproduction, Firefox validation, and all popup/extension/portable/interaction browser suites. Add changed legacy code to formatter/static-check coverage as appropriate.
- Include a short manual checklist with each completed implementation package. Automated checks do not certify installed-store upgrades or language-detection accuracy.

## WP1 — Compact GitHub README

Rewrite README.md as a concise description of the project: what BootCaT does, its research/teaching purpose, browser support and local corpus-processing scope. Link to the official website and useful documentation. Keep detailed usage, implementation, build, submission and historical material out of the main README; retain still-useful unique information in appropriate documentation and remove obsolete release claims.

Acceptance: readers can understand the project's scope quickly. Relevant information remains discoverable through a small number of links. No application behavior changes.

## WP2 — Branding, popup layout and manual-indicator asset

- Clicking Sbafo or the BootCaT brand in the top bar opens `https://bootcat.dipintra.it/` in a new tab. Keep safe external-link behavior and the visible brand link.
- Remove the duplicated name/version badges (currently BootCaT 2.2) from the popup and main-window header. Display the installed version only in the main-window footer; omit the version and footer from the popup. Continue using the manifest as the version source for display, reports and exports.
- Align the popup's Open BootCaT button with Sbafo, using a shared header row rather than the current separate stacked placement.
- Replace the hand's inline SVG with the existing `src/icons/manual_edit.svg`. Preserve its small size, proportions, tooltip, keyboard accessibility and action description. Do not change its meaning in this package; that is WP6.

Acceptance: branding opens the correct website; the main-window footer version is correct, including nonzero patch versions; the popup has no version footer and fits its supported Chromium/Firefox dimensions and intrinsic sizing; the hand asset loads without losing its accessible description.

## WP3 — Operation feedback during downloads and feedback clearing

Manual captures, imports and recovery must report their committed outcome promptly even while an unrelated URL is downloading. Do not hold document-specific feedback until the entire batch completes. Preserve concise success/warning/error distinctions, row highlights, stable ordering and explicit Show document actions. A modal editor or file picker can defer navigation, without hiding the operation's outcome; automatic feedback must not take keyboard focus away from editing.

Before Rechecking saved texts begins, clear previous document-import/recovery feedback, old row messages, pending grouped resolutions and stale Show document targets. Rechecking must not leave Language check passed (X documents) pointing at rows that have moved back to Documents with issues. A new operation may present its own current outcome after committed results are known.

After Show document successfully reveals its target, clear the acknowledged recovery message and associated action/target. If navigation is deferred behind a dialog, acknowledge only after the actual reveal succeeds. Clearing transient feedback must not erase saved provenance or audit history. Passive refreshes must not replay old navigation/messages.

Acceptance: import/capture/recover while a different download is blocked; observe prompt feedback without waiting for the batch. Recheck after repeatedly switching languages and verify that messages and row targets belong to the latest operation. Test open dialogs, replacement rows, bulk outcomes, failed recovery, repeated Show clicks and project switches.

## WP4 — Download experience

### URL list and Edit URLs dialog

Start WP4 with the ordered URL list redesign. Show URLs as read-only rows with a status and a Remove button. Edit URLs opens a dialog with one URL per line for pasting, reordering and bulk edits. Validate after a short typing delay. Highlight the textarea in red and show accessible messages just below it, for example `Line 35: 'htps://example.org' is not a valid URL`. Prevent saving malformed lists. Cancel discards the draft.

Associate each URL with its saved document using the canonical URL as its stable key. Preserve links when reordering. A manually captured or imported original appears as downloaded even when its text needs review. Add newly captured sources to the list automatically, reusing a matching row. Keep bidirectional reveal actions in WP5.

Removing a URL with a saved document requires explicit confirmation and deletes that document, including its text and originals. Bulk saves use one confirmation for all saved documents removed by the edit. Replacing a URL is a removal plus an addition. A single row removal without a saved document is immediate and offers one-step Undo, restoring that URL at its previous position as pending. Removal updates list counts and prevents queued attempts or stale captures from restoring the entry. Deliberate re-adds and later captures are allowed.

### Pause/resume meaning

Pause immediately interrupts the active request/processing operation using the existing safe cancellation rules. Completed documents remain saved. Resume restarts the interrupted URL from the beginning; do not implement HTTP byte-range or partial-file continuation. Preserve manual recovery work independent of the paused batch.

Change download-related Stop, Stopping and Stopped wording consistently to Pause, Pausing and Paused across buttons, progress, completion and guidance. Historical saved states such as `stopped`/`cancelled` remain readable; a presentation change does not require rewriting stored history. Keep unrelated actions such as stopping tuple generation, query-tab opening/collection or a language recheck appropriately named. The shared Stop control must display wording for its actual operation.

Use standard pause/resume icons alongside the main download controls. Retain the agreed Retry failed downloads action when only failed requests remain. Controls in both places must call the same guarded action and respect current project/run identity, ownership and locks; duplicate clicks must not start another batch or act on an old project.

### Counter definition — count up over the whole list

The user clarified that **8/54 means eight documents downloaded out of 54 URLs**. Do not count down and do not reset to 1 after pausing/resuming.

- The denominator is the current number of valid unique URLs in the active URL list, not the current batch/retry subset.
- The numerator counts successfully retrieved, complete originals for those URLs, even when extraction or language/length assessment leaves an issue. A successful manual recovery of a listed URL contributes too. Interrupted/incomplete processing is not counted as complete until finished or resolved.
- Failed requests do not count as downloaded. Report them separately: a finished run may read **43/49 downloaded · 6 failed**. Processing every URL and successfully downloading every document are different facts.
- Resume/reload/retry derives the display from saved project state. On retry, keep the same whole-list denominator and existing successful count; an unsuccessful repeat does not falsely increase the downloaded count. Track attempted/processed work separately where needed for receipts or internal progress.
- Documents outside the URL list remain in the corpus but do not change this URL-list counter unless their URLs are added to that list.

The floating bar and Build Corpus must use the same numbers. During an active run, the floating bar contains a compact Downloading X/X counter, a progress bar, the current URL and an icon-only pause/resume control as appropriate to state. Give icon buttons accessible names/tooltips. Show the currently downloading/processing URL in the Build Corpus progress area too. Long URLs may be visually shortened but remain available in full.

### Completion, issues and deletion

When downloading finishes with remaining issues, offer both View downloads and Go to export in the top bar when usable included documents can be exported. Keep deliberate partial export available without claiming that unfinished downloads are complete. Preserve the maintenance fix that suppresses export-ready guidance while unattempted or interrupted URLs remain.

Deleting a failed item from Documents with issues must remove its URL from the active URL list and pending/retry queue, update the total, and prevent a queued or stale attempt from bringing it back on Pause/Resume or Retry. Preserve deletion-version and stale-write protections. If it was the last pending failure and no other work remains, disable Retry failed downloads. The same updated total must appear in both counters and survive reopening.

Acceptance: dynamic malformed-URL feedback after a short typing delay, correct line/value messages beside the textarea, multiple invalid lines, correction/clearing, rapid edits and project changes; repeated pause/resume during network and extraction; whole-list counters after reopening and failed retries; manual recovery during a batch; both controls including another workspace and stale run/project identity; completion with/without issues; deletion before a queued turn, after failure, while paused, and deletion of the last retryable failure. Confirm saved originals/edits are not downloaded or overwritten again.

## WP5 — Smooth navigation and linked URL/document tracking

- Rename the Build Corpus section ID from `review-section` to `build-corpus`; update navigation, selectors, internal references and tests. Honor older `#review-section` links through a compatibility route. Do not blindly rename unrelated Review URLs actions/messages.
- Use shared, cancellable smooth scrolling for section/reveal navigation where appropriate, including Generate tuples, collected URLs, Review URLs and document reveals. Honor reduced motion; account for disclosures and sticky-header height; cancel obsolete reveals when another action or project replaces them. Preserve intentional focus behavior and modal deferral. Closing search tabs must not override the final destination.
- Add brief visual emphasis to newly added/reviewed URLs and make the connection between URL entries and retrieved document rows clear in both directions. Provide a way to reveal the corresponding document from its URL entry and the corresponding URL from its document. Keep the original website URL available as a source link.
- Begin with linked highlights/reveal actions. Review the concrete placement and click targets within WP5 before implementation; do not silently change the existing source hyperlink into an unrelated action or add a full graph/relationship visualizer.

Acceptance: navigation animates on normal-motion settings and stays immediate under reduced motion; targets remain below the menu, keyboard focus is preserved appropriately, and old links work. URL/document associations survive duplicates, redirects, retries, manual recovery, row moves, deletion and reopening. Pending/failed URLs receive truthful states rather than opening a nonexistent document. The Edit URLs dialog remains usable for bulk text entry.

## WP6 — Meaning of manual intervention

Language rechecking alone must not show the hand indicator. It requests another automated assessment rather than supplying/editing text or accepting an issue. Keep the detector/recheck history and diagnostics in their proper reports/audit records.

Retain the hand for browser capture, local-file import, manually supplied/edited text, explicit inclusion changes and accepted language/length warnings. If a document has both a recheck and another manual action, keep the hand with the relevant manual-action tooltip. Apply this display rule to existing projects without discarding their historical `language-recheck` events or losing real manual interventions. Keep report/provenance presentation consistent with the distinction; do not silently delete or relabel old saved data as a migration shortcut.

Acceptance: a recheck-only document has no hand; actual overrides/imports/edits retain it before and after rechecking. Check old project reopening, portable exchange, tooltips, keyboard access and the retained language-detection report history.

## WP7 — Extensible tutorials and first corpus-creation guide

Add an optional step-by-step guide to creating a corpus, using the existing application controls. Use a small shared tutorial mechanism with separately defined guides/steps, so future advanced-feature or technique tutorials can be added independently. Ship only the introductory corpus guide now; do not build a large generic workflow framework.

The agreed direction is a small inline guide with Back, Next and Skip where a step is optional. It can be closed and resumed. Keep guidance progress associated with the guide and current project; changing/opening projects must not replay a stale target or alter corpus data. Reuse shared reveal/highlight helpers and accessible focus behavior.

The introductory guide offers two explicit starting routes:

| Starting point | Route |
| --- | --- |
| Seeds | Project → Seeds and Tuples → Search → URLs → Build Corpus → Export |
| Existing URLs | Project → URLs → Build Corpus → Export |

Choosing Existing URLs makes Seeds and Tuples and Search unnecessary for that guide session. Do not infer global skipped states from empty fields. Users can keep using the normal direct-URL workflow without entering the guide or satisfying seed/tuple requirements. A usable project identity and normal validated project setup remain necessary; tutorial skipping must not bypass storage identity or silently change language/inclusion settings. URL/build prerequisites must be satisfied before advancing through those required steps. Exiting the guide never requires exporting or discarding data.

Acceptance: a novice can follow the corpus-creation route, and an advanced user can choose existing URLs and bypass seed/search steps. Test Back/Next/optional Skip, close/resume, project changes, manual input, pause/retry/issues, keyboard and reduced-motion behavior. Guide navigation must not run a query, start downloads, accept warnings or change project data without the user's relevant action. Adding a second guide definition must not require rewriting the first guide or corpus controllers; additional guides themselves are future work.

## Explicitly deferred

- **Global workflow completion/skipped indicators on top-menu icons.** The user agreed to defer these until feedback establishes their usefulness. Do not implement global state inference, badges or mandatory step completion in 2.21. The tutorial may show progress within its own chosen route. Per-URL tracking in WP5 is still in scope.
- Full graphical URL relationship/network visualization beyond the bounded links/highlights in WP5.
- Bing, pseudo-XML corpus export, sentence segmentation, additional extraction/export formats and new corpus filtering criteria.
- Language-detector accuracy evaluation, which remains a research/teaching activity. WP6 changes provenance presentation, not detector algorithms or sampling.
- New advanced tutorials, a framework migration or another broad maintenance phase.

## Release completion

After the packages are individually reviewed/merged, run the complete checks again on the final main commit, record the release baseline, and perform a short manual Chrome/Firefox pass covering project creation, both URL-acquisition routes, pause/retry/deletion, recovery/recheck feedback, save/reopen and corpus/report export. Agree the technical package/manifest version and release notes at release preparation. Store submission remains a separate user decision.
