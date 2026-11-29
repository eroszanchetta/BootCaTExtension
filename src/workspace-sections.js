import { createUIEffects, revealTarget } from './ui-effects.js';

const controllers = new WeakMap();
function effectsFor(root) {
  if (!controllers.has(root)) controllers.set(root, createUIEffects());
  return controllers.get(root);
}
const sectionIds = ['project-section', 'seeds-section', 'search-section', 'urls-section', 'review-section'];
export function openWorkspaceSection(id, { scroll = false } = {}) {
  const section = document.getElementById(id);
  const panel = section?.querySelector('details.workspace-panel');
  if (panel) {
    panel.open = true;
    if (scroll) {
      // Let disclosure layout and the sticky menu's ResizeObserver settle first.
      // Automatic collection navigation must not be interrupted by another
      // smooth scroll when closed tabs restore focus to the workspace.
      effectsFor(document).afterLayout(() => { if (panel.open) revealTarget(section); });
    }
  }
}
export function initWorkspaceSections() {
  controllers.get(document)?.destroy();
  const root = document, effects = createUIEffects(); controllers.set(root, effects);
  // The icon menu can wrap; keep anchored sections below its actual height.
  if (typeof ResizeObserver === 'function') {
    const bar = document.querySelector('.workspace-header') || document.querySelector('.topbar');
    if (bar) {
      const observer = new ResizeObserver(() => root.documentElement.style.setProperty('--workspace-nav-offset', `${Math.ceil(bar.getBoundingClientRect().height) + 16}px`));
      observer.observe(bar); effects.own(() => observer.disconnect());
    }
  }
  for (const id of sectionIds) {
    const panel = document.getElementById(id)?.querySelector('details.workspace-panel');
    if (panel) panel.open = id === 'project-section';
  }
  for (const panel of document.querySelectorAll('details[data-default-collapsed]')) panel.open = false;
  for (const link of document.querySelectorAll('a[href^="#"]')) {
    effects.listen(link, 'click', () => openWorkspaceSection(link.getAttribute('href').slice(1)));
  }
  return { destroy() { effects.destroy(); if (controllers.get(root) === effects) controllers.delete(root); } };
}

export function setProjectSectionState(active) {
  const panel = document.getElementById('project-section')?.querySelector('details.workspace-panel');
  if (panel) panel.open = true;
}

export function scrollWorkspaceTarget(id) {
  const target = document.getElementById(id);
  effectsFor(document).afterLayout(() => revealTarget(target));
}
