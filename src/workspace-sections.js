import { createUIEffects, beginWorkspaceNavigation, queueWorkspaceReveal } from './ui-effects.js';

const controllers = new WeakMap();
const sectionIds = ['project-section', 'seeds-section', 'search-section', 'review-section'];
export function openWorkspaceSection(id, { scroll = false } = {}) {
  const section = document.getElementById(id);
  const panel = section?.querySelector('details.workspace-panel');
  if (panel) {
    panel.open = true;
    if (scroll) queueWorkspaceReveal(() => panel.open && section);
  }
}
export function initWorkspaceSections() {
  controllers.get(document)?.destroy();
  beginWorkspaceNavigation();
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
    if (!panel) continue;
    panel.open = id === 'project-section';
    const summary = panel.querySelector?.(':scope > summary');
    if (summary) effects.listen(summary, 'click', event => {
      if (event.defaultPrevented) return;
      if (panel.open) { beginWorkspaceNavigation(root); return; }
      event.preventDefault();
      openWorkspaceSection(id, { scroll: true });
    });
  }
  for (const panel of document.querySelectorAll('details[data-default-collapsed]')) panel.open = false;
  for (const link of document.querySelectorAll('a[href^="#"]')) {
    if (!sectionIds.includes(link.getAttribute('href').slice(1)) || link.id === 'download-feedback-export') continue;
    effects.listen(link, 'click', event => {
      const id = link.getAttribute('href').slice(1);
      if (id === 'project-section' && link.id === 'download-feedback-link') return;
      if (event?.defaultPrevented || event?.metaKey || event?.ctrlKey || event?.altKey || event?.shiftKey) return;
      const target = root.getElementById(id);
      if (!target) return;
      event?.preventDefault();
      if (root.defaultView?.location.hash !== '#' + id) root.defaultView?.history.pushState(null, '', '#' + id);
      openWorkspaceSection(id);
      queueWorkspaceReveal(() => target, { focus: link.classList?.contains('skip-link') });
    });
  }
  if (root.defaultView) effects.listen(root.defaultView, 'hashchange', () => {
    const id = root.defaultView.location.hash.slice(1);
    if (sectionIds.includes(id)) openWorkspaceSection(id, { scroll: true });
    else beginWorkspaceNavigation(root);
  });
  return { destroy() { effects.destroy(); if (controllers.get(root) === effects) { beginWorkspaceNavigation(root); controllers.delete(root); } } };
}

export function setProjectSectionState(active) {
  const panel = document.getElementById('project-section')?.querySelector('details.workspace-panel');
  if (panel) panel.open = true;
}

export function scrollWorkspaceTarget(id) {
  queueWorkspaceReveal(() => document.getElementById(id));
}
