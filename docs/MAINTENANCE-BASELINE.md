# Tested maintenance baseline

Recorded 30 November 2026 after completion of M1–M7 and the two manual-testing follow-ups. The package completion record is in [MAINTENANCE-PLAN.md](MAINTENANCE-PLAN.md).

## Source identity

| Item | Recorded value |
| --- | --- |
| Repository | [eroszanchetta/BootCaTExtension](https://github.com/eroszanchetta/BootCaTExtension) |
| Tested main commit | [`7e92f4f7f868c59bd99369e9a4ad66c1f453cd7e`](https://github.com/eroszanchetta/BootCaTExtension/commit/7e92f4f7f868c59bd99369e9a4ad66c1f453cd7e) |
| Source tree | `0d00eeb4297555d8c746a20768d2ec6e0a922c01` |
| Last included fix | [PR #90](https://github.com/eroszanchetta/BootCaTExtension/pull/90), failed-download retries and export-readiness feedback |
| Package version | `2.2.0` |
| CI environment | Node.js 24; pinned Playwright `1.62.1` / `mcr.microsoft.com/playwright:v1.62.1-noble` |
| Verification | [Successful main CI run 46437571865](https://github.com/eroszanchetta/BootCaTExtension/actions/runs/46437571865) |

This identifies the tested code before the documentation-only closeout. Future feature work can compare against this commit without treating a moving main branch as a fixed baseline.

## Passed checks

- Dependency installation from the lockfile and audit at the high-severity threshold.
- JavaScript lint, curated formatting and targeted JSDoc/TypeScript contracts.
- All **358 unit tests**.
- Browser packaging and the reviewed upstream/packaged PDF.js hash safeguards.
- Clean-source reproduction: unpack the reviewer source archive, install its pinned dependencies, rebuild Chromium and Firefox, and compare every generated filename and byte with the primary builds.
- Firefox submission validation: no errors; the existing desktop/Android-compatibility and vendored-library warnings remain recorded in CI.
- All Playwright workflows: popup/workspace checks in Chromium and Firefox, the installed Chromium extension workflow, portable project/large-file scenarios and isolated interaction scenarios.

The maintenance baseline includes shared assessment and format registries, corpus preparation/export boundaries, UI effect ownership, focused workspace controllers, explicit service boundaries and source-package exclusions. Recipes for extending filters, engines, extractors and exporters are in [EXTENDING-BOOTCAT.md](EXTENDING-BOOTCAT.md).

## Follow-up behavior covered

- External menu SVG images load and use the desktop/mobile sizing rules; the maintainer's replacement Build Corpus artwork is retained.
- A stopped run with unfinished URLs offers **Resume downloads** and suppresses the export-ready prompt. Deliberate partial export remains available.
- When only failed requests remain, the main action reads **Retry failed downloads**. Saved originals remain complete even when extraction or assessment needs review.
- Regression coverage checks repeated failed-request retries, stopped streaming downloads, reopening/resuming and preservation of completed documents. The maintainer reported the latest Stop/Resume fix working on 30 November 2026.

## Verification limits and ongoing improvements

The agreed maintenance phase is complete. The documented secondary UI/source-based test harnesses and incremental formatting/type coverage remain ongoing improvements; their scope and rationale are in [CONTROLLER-MAINTENANCE.md](CONTROLLER-MAINTENANCE.md). This record does not certify an installed-store upgrade test, a complete manual browser/OS matrix or language-detection accuracy. The manual save/reopen/export checklist remains available in that guide.

The local handoff file and prepared 2.2 store packages were preserved through maintenance. The baseline is a source reference; this closeout does not submit a new store release or replace those prepared packages.

## Next planning step

The UX release originally planned as 2.21 shipped its implementation under the 2.3 release plan. The agreed work-package scope is recorded in [PLAN-2.21.md](PLAN-2.21.md). This closeout changes documentation only and leaves the package version at `2.2.0`; no version-number conversion or new feature implementation is made here. Previously deferred Bing, pseudo-XML and segmentation work remains in the backlog.
