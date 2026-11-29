# Controller ownership and safeguards (M7)

M6 was merged in PR #87. M7 completes the agreed maintenance boundaries while
retaining version 2.2.0, existing permissions, saved/portable formats and behavior.
Read the package-specific documents for assessment, adapters, extraction, export
and UI effects. The interfaces below are code organization, not new product options.

## State and controller ownership

| Owner | Responsibilities | Dependencies and write rules |
| --- | --- | --- |
| app.js / workspace-services.js | Browser entry and real service wiring | Browser-dependent service imports live here, separate from the testable workspace factory |
| workspace-controller.js | One session per workspace: readiness/reset, current project, loaded metadata, draft-write chain, work counters, locks, polling and component handles | Owns the shared session and maps. Storage is authoritative. Metadata revisions reject stale refreshes; pending draft writes gate navigation/export. Reset aborts controllers and removes UI effects before reload |
| document-renderer.js | Build rows, apply stable URL-list positions, warnings, hand indicators, control state and action wiring | Receives session, row/control maps and callbacks. Inclusion, acceptance, deletion and imports run through the supplied documentWork coordinator; no independent lock policy |
| download-controller.js | Batch ownership, per-URL network/parse/save loop, progress receipt and completion | Shared-access batch lock, exclusive per-document locks; re-read deletion version and latest document before each URL. Never overwrite a document recovered/edited before its turn. Download timeouts and extraction cancellation retain existing behavior |
| recovery-controller.js | Picker/drop validation, capture draining, storing recovered originals/text | Same documentWork and extraction queue as downloads. Manual extraction goes ahead of the next batch extraction; no interruption of active extraction. Dirty text defers matching captures; successful capture removal remains idempotent |
| corpus-export-ui.js | Export action, saved receipt and object URL lifetime | Exclusive work, draft flush, pending capture gate; prepared export view and project-bound lazy storage readers. Portable project saving remains separate |
| project-work.js / project-store.js | Cross-window locks, heavy extraction queue, transactional persistence and inclusion rules | Lock names and acquisition order are unchanged. Storage validates project identity and document revision; presentation never mutates a snapshot to save a decision |

`initWorkspace` accepts DOM/window, navigator, URL, clock and service boundaries.
It returns `ready` and a detached `snapshot()` of the read model/activity. The
snapshot is for observation, never a mutable handle into the session. Unit
integration tests now import the real factory: no app-source rewriting, startup
string matching or VM access to private variables remains in the workspace harness.
The production entry uses the same factory and real service wiring.

## Static checks and formatting

- `npm run lint` parses owned JavaScript and checks duplicate keys/arguments,
  unreachable code, unsafe finally and invalid typeof/super usage. New controller
  boundaries and packaging also enforce undefined/unused bindings. Vendored and
  generated code are excluded. The M1 browser harness explicitly retains its
  existing policy that cleanup errors fail a scenario, with a local rule exception.
- `npm run format:check` checks the curated M7 files. `npm run format` formats
  exactly that list. Mechanical formatting is a separate commit from extraction
  and safeguards. Add files to scripts/check-format.mjs as legacy modules change;
  no repository-wide reformat is hidden in this refactor.
- `npm run check:types` checks targeted JavaScript contracts with TypeScript/JSDoc.
  contracts.js documents stored documents/records, extraction/assessment, adapter
  data, download messages and export inputs/lazy files. Production adapter objects,
  format registry, selection, feedback, export view and download message construction
  are checked. Negative compile fixtures ensure invalid states, selection, progress,
  adapter identity, dispatch family and Blob readers are rejected. This is not a
  wholesale typing migration: unannotated legacy parameters and caught errors
  retain their existing permissive typing; runtime validation remains necessary.

## Source-package safeguards and reproduction

Source packaging retains an explicit root allowlist, now including the check
configurations needed to reproduce validation. In a Git checkout, only tracked
(or staged) paths inside that allowlist are considered. A damaged Git index/metadata
fails packaging rather than falling back to a broader scan. Known local handoff,
agent instructions, environment/backup and OS metadata files are excluded even if
accidentally tracked; symlinks remain forbidden. A reviewer source export without
Git metadata uses the same root allowlist and exclusion rules.

Build from a clean committed checkout. `npm run package` creates the source and
browser archives; `npm run verify:source` unpacks the source archive into a fresh
temporary directory, installs the pinned lockfile, rebuilds both targets and compares
every generated filename and byte against the primary builds. Temporary data is
removed on success/failure. CI also keeps the PDF.js upstream/packaged hash guards,
audit, Firefox validation and all browser scenarios. Local prepared store ZIPs
and the uncommitted handoff are not replaced during this maintenance work.

## Remaining source-based test dependencies

| Tests | Why retained / boundary |
| --- | --- |
| project.test.js, seeds-ui.test.js, project-tabs-ui.test.js | Older secondary UI controllers still use module-global browser/DOM bindings. Tests strip import/export syntax to supply isolated UI stubs and call their public methods. Replacing these adapters is separate from workspace cleanup; real browser workflows cover the production wiring |
| popup.test.js, capture.test.js | Popup entry has top-level DOM/browser setup; isolated fixtures exercise it without opening a browser. Capture additionally evaluates injected functions without module closure |
| search.test.js, search-adapters.test.js, settings.test.js capture fixture | Function serialization is intentional: production scripting injection must work without a module closure. Keep this safeguard |
| extraction.test.js, language-assets.test.js | Vendored extraction/language asset loading and packaged module contracts, not workspace state access. No vendor rewrites in maintenance |
| build.test.js, export-state.test.js | Intentional build/wiring assertions and asset/receipt contracts. Keep alongside behavioral tests |

These exceptions are explicit limitations of the remaining legacy UI harnesses;
M7 does not claim that every test is free of source inspection. Workspace document,
concurrency, persistence, recovery and export integration now run the real imported
controller with injected external boundaries.

## Short manual checklist

1. Download a mixed list with a failed URL. While another URL is downloading,
   preview/edit a completed text and recover the failure through file import/drop.
   Confirm completion, stable order, highlights and inclusion choices.
2. Stop/resume downloads, then change a filter or language setting and recheck.
   Confirm unresolved issues remain visible and manual decisions survive reopening.
3. Export the corpus and save/reopen the .bootcat project. Check selected texts,
   originals and Report.xlsx; then switch projects and confirm no stale feedback.

This supplements automated coverage; it is not an installed-store upgrade test or
an evaluation of detector accuracy. New formats/engines/filters remain future work.
