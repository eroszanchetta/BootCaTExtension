import { createUIEffects, createHighlights, revealTarget } from './ui-effects.js';

export function initExportReveal({ root = document, canReveal, openSection }) {
  const effects = createUIEffects();
  let destroyed = false;
  const highlights = createHighlights({ getTarget: () => root.getElementById('export-focus-area'), classes: ['export-highlight'], effects });
  return {
    show() {
      if (destroyed || !canReveal()) return;
      openSection('project-section');
      revealTarget(root.getElementById('export'), { scroll: { block: 'center' }, focus: true });
      highlights.show('export', 'export-highlight');
    },
    destroy() { destroyed = true; effects.destroy(); highlights.destroy(); }
  };
}
