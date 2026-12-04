# UI feedback and interaction ownership (M6)

> Historical 2.2 development record. See the [current 2.3 user guide](USER-GUIDE.md#corpus-builder) for Corpus Builder, deletion, restoration and language confirmation.

M6 consolidates effect lifetimes and operation presentation without changing the
2.2 wording, colors, durations, saved project format or dialog decisions. The 2.21
WP3 follow-up below refines recovery feedback timing and acknowledgement.

## Interaction inventory

| Trigger | Presentation and lifetime | Reveal and focus | Deferral, dismissal and cleanup |
| --- | --- | --- | --- |
| Generate Tuples; collected URLs | Existing Tuples / URLs section | Open destination; scroll to start instantly after two layout frames; no programmatic focus | Closed/disconnected destinations do not scroll; workspace teardown cancels queued frames |
| Workspace menu | Existing section disclosures and native anchors | Open section; native link navigation retains keyboard behavior | Reinitialization removes previous link listeners and menu-size observer |
| Go to export, from guidance or green download strip | Static green area around Export corpus for two seconds | Open Project; center export button, explicitly focus it without a second scroll | Repeated clicks renew the highlight; project teardown clears it and disables further reveals |
| File import, manual recovery, Include anyway, resolved recheck | Existing concise message and tone in operation banner and matching row; green success / amber attention row highlight for two seconds | Open Review and correct sublist; center current row below sticky header, without moving keyboard focus | Any open dialog / active picker defers automatic recovery. Latest queued operation wins. Close/explicit Show document retries; passive refresh only reapplies remaining highlight time |
| File import or recovery leaving an issue | Existing warning text, amber row highlight; failed import retains its error message | Same recovery reveal policy where applicable | Pending criteria remain authoritative; presentation never changes inclusion |
| Download activity / completion | Persistent running progress or amber/green receipt, browser-tab title, readiness / Go to export wording | Receipt updates do not navigate; explicit Go to export uses the shared export reveal | X dismisses completed run, then focuses Review menu. Teardown removes storage/DOM listeners and ignores late replies, including errors |
| Text preview / editor | Native modal, Close initially focused; Edit focuses textarea; Cancel edit restores Edit focus | Saving keeps editor open; close restores row control through workspace callback | Save/busy and unsaved-edit protection stay in text-review. Native Escape uses protected close; recovery navigation waits until dialog closes |
| Settings | Native modal, top-right X initially focused without scrolling | Both successful saves close; X, Cancel and Escape close without saving; restore Settings trigger | Saving blocks dismissal. Async reads use request identity and open-state guards; opening repopulates draft |
| Project chooser / name | Native modal; New project / name input initially focused | Existing validation focuses invalid field; accepted replacement resets workspace | Busy/project identity guards and confirmation remain in project-ui |
| Confirmation / project replacement | Native modal; Cancel initially focused, fresh cancel return value each session | Browser handles trapping, Escape and restoration to prior control | Shared dialog session removes temporary close/save listeners on close or failed opening; callers retain busy and save-before-replacement rules |

Operation feedback persists independently of transient highlight expiry, until
acknowledged by a successful Show action or cleared by a new recheck/reset.
Download receipts have their own persisted run
identity and acknowledgment. They deliberately do not share a generic banner.
Manual intervention hand icons and tooltips remain driven by saved actions.

## Small extension points

- `ui-effects.js`: controller-owned listeners, timeouts and two-frame layout
  callbacks; explicit target reveal; keyed highlights with original expiry across
  row replacement. Destroy effects and highlights when their owner is reset.
- `export-reveal.js`: user-initiated export navigation and its small-area highlight.
- `recovery-feedback.js`: deferred automatic navigation, latest operation, explicit
  Show document and row lookup after layout. Its optional `onAcknowledged` callback
  runs only after the user's Show action reveals the current connected row, not
  after the automatic reveal or while a dialog/picker blocks it. Never focus recovered rows.
- `operation-feedback.js`: file/capture/manual-text outcomes and shared message/tone
  presentation. Assessment remains in document-assessment; current file-import
  language-first and manual-text length-first warning priorities are preserved.
- `dialog-session.js`: temporary confirmation session, native focus conventions
  and cancellation default. Stateful editor/settings rules remain local: their
  save, dirty-state and asynchronous loading requirements differ.

Highlight CSS is unchanged. Reduced motion keeps a static row color for the same
two-second lifetime; export highlighting is already static. Sticky menu height
continues to come from ResizeObserver, including when navigation wraps.

## 2.21 WP3 feedback lifecycle

Committed capture/import/recovery outcomes do not wait for an unrelated download
batch. Captures publish one outcome as each document commits; rechecks still group
their resolved outcomes at the end of the check. Remaining issues retain warning
feedback and their issue rows. Message generation never changes inclusion.

Before reading saved texts for a recheck, the workspace clears import/recovery row
messages, the banner, pending grouped resolutions, highlights and queued Show
targets. A later operation cancels its predecessor's queued reveal. Row replacement
is resolved through a fresh lookup after layout; missing/disconnected targets are
not acknowledged. The outcome opens Build Corpus without scrolling or focusing;
dialogs and native pickers still defer the row reveal. Explicit Show acknowledgement clears only the associated
transient messages/actions; highlights may finish their normal lifetime. Saved
originals, text, provenance and audit records are untouched. Passive metadata
refreshes do not replay messages, and invalidated/deleted rows lose stale feedback.

When another workspace wins the capture lock, its committed outcome travels in
the existing `workspaceRevision` notification. Receivers verify the current
capture ID, original filename, text-edit revision and language-check timestamp
before presenting it. Each window consumes a capture outcome once. This is a
transient event: startup/passive restore never reads it back, and it is not part
of project archives or document provenance.

The public workspace regression tests cover blocked downloads with capture,
local-file and manual-text outcomes, grouped rechecks and acknowledgement cleanup.
`recovery-reveal.test.js` covers deferred/missing/replaced targets, repeated Show,
new operations and teardown with a controlled layout clock. Native browser checks
exercise the same reveal lifecycle and repeated language changes.

## Validation and short manual checklist

Run `npm test`, `npm run build`, and all browser suites. The existing popup and
extension workflows cover settings save/cancel, dirty editors, import/drop,
readiness, URL collection and real project replacement. `npm run test:interactions`
adds three isolated scenarios in both Chromium and Firefox: modal/overlap/row
replacement and teardown; narrow/reduced-motion export/recovery; keyboard dialog
decisions and focus restoration. Select one by name or use `--list`.

Manual checks on the unmerged PR:

1. Recover a problem document while its editor is open. Close it; confirm the row
   is revealed once, briefly colored, with a concise outcome and usable keyboard focus.
2. Use Go to export twice, including in a narrow window / reduced-motion mode.
   Confirm only the small export area highlights and the button receives focus.
3. Open Settings; test Cancel, Escape and successful Save. Switch projects after
   recovery and confirm no old highlight, scroll or completion feedback reappears.

These checks supplement automation; they do not claim installed-store upgrade
coverage or evaluate language detection accuracy.
