export { preserveRecoveryInclusion } from './document-assessment.js';
import { openWorkspaceSection } from './workspace-sections.js';
import { createUIEffects, createHighlights, revealTarget } from './ui-effects.js';

// Keep the public recovery API used by existing callers.
export { importedFileOutcome as recoveryOutcome } from './operation-feedback.js';

export function initRecoveryFeedback({ getRow, isBlocked }) {
  const showButton = document.getElementById('show-imported-document');
  const effects = createUIEffects();
  const highlights = createHighlights({ getTarget: getRow, classes: ['recovery-success', 'recovery-attention'], effects,
    durationProperty: '--recovery-highlight-duration', restart: true });
  let latest = null, pending = null, destroyed = false, revision = 0;
  const apply = (row, url) => highlights.apply(row, url);
  function flush() {
    if (destroyed || !pending || isBlocked()) return;
    const item = pending, token = ++revision;
    const row = getRow(item.url);
    if (!row) { pending = null; return; }
    openWorkspaceSection('review-section');
    const panel = document.getElementById(row.parentNode.id === 'results' ? 'documents-section' : 'attention-section');
    panel.hidden = false; panel.open = true;
    // Find the current row after disclosures, focus restoration and metadata
    // refreshes have settled; a saved row may already have been replaced.
    const reveal = () => {
      if (destroyed || token !== revision || isBlocked()) return;
      const target = getRow(item.url);
      if (!target || target.isConnected === false) return;
      pending = null;
      revealTarget(target, { scroll: { block: 'center', inline: 'nearest', behavior: 'instant' }, belowHeader: true });
      for (const url of new Set(item.urls || [item.url])) {
        if (getRow(url)) highlights.show(url, item.tone === 'success' ? 'recovery-success' : 'recovery-attention');
      }
    };
    effects.afterLayout(reveal);
  }
  function show(item) { if (destroyed) return; latest = item; pending = item; showButton.hidden = false; showButton.textContent = item.urls?.length > 1 ? 'Show documents' : 'Show document'; flush(); }
  effects.listen(showButton, 'click', () => { if (latest) { pending = latest; flush(); } });
  effects.listen(document, 'close', flush, true);
  return { show, apply, flush, forget(url) { highlights.forget(url); if (latest?.url === url) { latest = pending = null; revision++; showButton.hidden = true; } }, begin() { latest = pending = null; revision++; showButton.hidden = true; },
    destroy() { destroyed = true; revision++; latest = pending = null; effects.destroy(); highlights.destroy(); showButton.hidden = true; } };
}
