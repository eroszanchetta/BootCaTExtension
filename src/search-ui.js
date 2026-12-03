import { openWorkspaceSection } from './workspace-sections.js';
import { collectionLinkWarning, collectionSummary } from './search-feedback.js';
import { getExtensionAPI } from './extension-api.js';
const ext = getExtensionAPI();
import { ENGINES } from "./engines.js";
import { parseURLs } from "./core.js";

export async function readCollections() {
  const { collections = [] } = await ext.storage.local.get("collections");
  return collections;
}
export function initSearchUI({ isRunning, seenCollectionIds = [], onChange = () => {}, onCollectionsChange = () => {}, isCollecting = () => false, getProjectId = () => null }) {
  const el = id => document.getElementById(id);
  let collections = [];
  let changed = false, destroyed = false;
  let deferredFeedback = null;
  const seenCollections = new Set(seenCollectionIds), pending = new Set(), pendingCollections = new Set();
  const status = el("query-status");
  for (const engine of ENGINES) {
    const option = document.createElement("option");
    option.value = engine.id; option.textContent = engine.name + (engine.experimental ? " (experimental)" : "");
    el("engine").append(option);
  }
  function render({ showFeedback = false } = {}) {
    el('collection-choices').hidden = !collections.some(item => item.unresolved && !item.acceptedPartial);
    if (showFeedback && !isCollecting()) {
      const latest = collections.at(-1);
      const warning = latest?.acceptedPartial ? '' : collectionLinkWarning(latest);
      const summary = [latest ? collectionSummary(latest) : '', warning].filter(Boolean).join(' ');
      if (isRunning() && (pending.size || pendingCollections.size)) {
        const message = 'New URLs will be added after the current batch finishes.';
        deferredFeedback = { message, summary };
        status.textContent = message;
      } else {
        deferredFeedback = null;
        status.textContent = summary;
      }
    }
  }
  function flush() {
    if (destroyed || (!pending.size && !pendingCollections.size)) return;
    if (isRunning()) return;
    const input = el('urls');
    const current = parseURLs(input.value);
    const existing = new Set(current.urls);
    const additions = [...pending].filter(url => !existing.has(url));
    // Preserve manual edits, including invalid lines which the downloader will flag.
    if (additions.length) input.value = input.value.trimEnd() + (input.value.trim() ? '\n' : '') + additions.join('\n');
    for (const id of pendingCollections) seenCollections.add(id);
    pending.clear(); pendingCollections.clear();
    if (deferredFeedback && status.textContent === deferredFeedback.message) status.textContent = deferredFeedback.summary;
    deferredFeedback = null;
    onChange({ urls: input.value, seenCollections: [...seenCollections] }, additions);
  }
  function receive(saved, notify = false) {
    if (destroyed) return;
    const updated = JSON.stringify(saved) !== JSON.stringify(collections);
    if (notify && updated) onCollectionsChange();
    collections = saved;
    if (!saved.length) { pending.clear(); pendingCollections.clear(); }
    for (const collection of collections) {
      if (seenCollections.has(collection.id) || pendingCollections.has(collection.id)) continue;
      pendingCollections.add(collection.id);
      for (const item of collection.results) pending.add(item.url);
    }
    render({ showFeedback: updated }); flush();
  }
  el('continue-collected').addEventListener('click', async () => {
    try {
      const reply = await ext.runtime.sendMessage({ type: 'accept-collected-results', projectId: getProjectId() });
      if (!reply?.ok) throw new Error(reply?.error || 'Could not keep the collected URLs.');
      openWorkspaceSection('review-section', { scroll: true });
    } catch (error) { status.textContent = error.message; }
  });
  el('review-search-tabs').addEventListener('click', async () => {
    try {
      const reply = await ext.runtime.sendMessage({ type: 'get-project-search-tabs', projectId: getProjectId() });
      const tab = reply.tabs?.find(item => item.status === 'attention');
      if (!tab) { status.textContent = 'Open the search tab to review its remaining links.'; return; }
      const focused = await ext.runtime.sendMessage({ type: 'focus-project-search-tab', projectId: getProjectId(), tabId: tab.tabId });
      if (!focused?.ok) throw new Error(focused?.error || 'Could not open the search tab.');
    } catch (error) { status.textContent = error.message; }
  });
  el('urls').addEventListener('input', flush);
  ext.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && changes.collections) { changed = true; receive(changes.collections.newValue || [], true); }
  });
  readCollections().then(saved => { if (!changed) receive(saved); }, error => { status.textContent = `Could not load saved searches: ${error.message}`; });
  return { flush, destroy() { destroyed = true; pending.clear(); pendingCollections.clear(); collections = []; } };
}
