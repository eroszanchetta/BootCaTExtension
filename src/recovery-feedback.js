export { preserveRecoveryInclusion } from './document-assessment.js';
import { openWorkspaceSection } from './workspace-sections.js';
import { createUIEffects, createHighlights, queueWorkspaceReveal } from './ui-effects.js';

// Keep the public recovery API used by existing callers.
export { importedFileOutcome as recoveryOutcome } from './operation-feedback.js';

export function initRecoveryFeedback({
  getRow,
  isBlocked,
  onAcknowledged = () => {},
  clock = globalThis,
}) {
  const showButton = document.getElementById('show-imported-document');
  const effects = createUIEffects({ clock });
  const highlights = createHighlights({
    getTarget: getRow,
    classes: ['recovery-success', 'recovery-attention'],
    effects,
    durationProperty: '--recovery-highlight-duration',
    restart: true,
  });
  let latest = null,
    pending = null,
    destroyed = false,
    cancelReveal = () => {};
  const apply = (row, url) => highlights.apply(row, url);
  function flush() {
    if (destroyed || !pending) return;
    const request = pending,
      { item } = request;
    if (request.navigation) {
      request.navigation.flush();
      return;
    }
    function getTarget() {
      const row = getRow(item.url);
      if (!row || row.isConnected === false) return null;
      const panel = document.getElementById(
        row.parentNode.id === 'results' ? 'documents-section' : 'attention-section',
      );
      panel.hidden = false;
      panel.open = true;
      return row;
    }
    openWorkspaceSection('review-section');
    if (!isBlocked()) getTarget();
    request.navigation = queueWorkspaceReveal(getTarget, {
      clock,
      block: 'center',
      isBlocked,
      onReveal() {
        pending = null;
        for (const url of new Set(item.urls || [item.url])) {
          if (getRow(url))
            highlights.show(
              url,
              item.tone === 'success' ? 'recovery-success' : 'recovery-attention',
            );
        }
        if (request.acknowledge && latest === item) {
          latest = null;
          showButton.hidden = true;
          onAcknowledged(item);
        }
      },
    });
    cancelReveal = request.navigation.cancel;
  }
  function begin({ clearHighlights = false } = {}) {
    latest = pending = null;
    cancelReveal();
    if (clearHighlights) highlights.clear();
    showButton.hidden = true;
  }
  function show(item) {
    if (destroyed) return;
    begin();
    latest = item;
    pending = { item, acknowledge: false };
    showButton.hidden = false;
    showButton.textContent = item.urls?.length > 1 ? 'Show documents' : 'Show document';
    flush();
  }
  effects.listen(showButton, 'click', () => {
    if (latest) {
      cancelReveal();
      pending = { item: latest, acknowledge: true };
      flush();
    }
  });
  effects.listen(document, 'close', flush, true);
  return {
    show,
    apply,
    flush,
    begin,
    forget(url) {
      highlights.forget(url);
      if (latest?.url === url || latest?.urls?.includes(url)) begin();
    },
    destroy() {
      destroyed = true;
      begin();
      effects.destroy();
      highlights.destroy();
    },
  };
}
