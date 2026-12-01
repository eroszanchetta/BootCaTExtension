import { createUIEffects, createHighlights, queueWorkspaceReveal } from './ui-effects.js';

export function initExportReveal({ root = document, canReveal, openSection }) {
  const effects = createUIEffects();
  let destroyed = false, cancelReveal = () => {};
  const highlights = createHighlights({ getTarget: () => root.getElementById('export-focus-area'), classes: ['export-highlight'], effects });
  return {
    show() {
      if (destroyed || !canReveal()) return;
      openSection('project-section');
      cancelReveal = queueWorkspaceReveal(() => canReveal() && root.getElementById('export'), {
        root, block: 'center', focus: true,
        onReveal: () => highlights.show('export', 'export-highlight'),
      }).cancel;
    },
    destroy() { destroyed = true; cancelReveal(); effects.destroy(); highlights.destroy(); }
  };
}
