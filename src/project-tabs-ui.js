import { beginWorkspaceNavigation } from './ui-effects.js';
import { openWorkspaceSection } from './workspace-sections.js';
import { getExtensionAPI } from './extension-api.js';
import { SEARCH_TABS_KEY } from './project-search-tabs.js';
export function initProjectTabsUI({ getProjectId, onState = () => {} }) {
  const ext = getExtensionAPI(), el = id => document.getElementById(id);
  const status = el('query-status');
  let collectingBatchId = null, opening = false, requesting = false, timer, stillCurrent = () => false;
  let lastBatchStatus, lastRefreshError;
  let destroyed = false, revision = 0, state = { count: 0, batch: null };
  function render() {
    const batch = state.batch;
    const loading = state.loading || 0, loaded = state.loaded ?? state.count;
    const collect = el('collect-project-tabs');
    collect.disabled = opening || requesting || !!batch?.running || !loaded || loading > 0;
    el('collect-project-tabs-label').textContent = batch?.running ? 'Collecting results…'
      : loading || opening ? 'Waiting for search tabs…' : 'Collect results and close search tabs';
    collect.title = state.blocked ? (state.tabs || []).find(tab => tab.challenge)?.reason || 'Open blocked search tabs to complete the check or sign-in.' : '';
    const skip = el('collect-loaded-tabs');
    skip.hidden = !loading || !(state.tabs || []).some(tab => tab.slow);
    skip.disabled = opening || requesting || !!batch?.running || !loaded;
    el('stop-project-tabs').hidden = !batch?.running;
    el('stop-project-tabs').disabled = !!batch?.stopping || requesting;
    if (!batch) return;
    const prefix = batch.interrupted ? 'Collection was interrupted. Saved results remain; click Collect again to continue. ' : batch.stopping ? 'Stopping… ' : batch.stopped ? 'Stopped. ' : batch.running ? 'Collecting… ' : 'Finished. ';
    const counts = `${batch.saved} result page${batch.saved === 1 ? '' : 's'} saved; ${batch.closed} tab${batch.closed === 1 ? '' : 's'} closed`;
    const remaining = [batch.leftOpen ? `${batch.leftOpen} left open` : '', batch.skipped ? `${batch.skipped} skipped` : ''].filter(Boolean);
    const reason = !batch.running && remaining.length ? (state.tabs || []).find(tab => tab.status === 'attention')?.reason : '';
    const message = `${prefix}${batch.running ? `${batch.processed} of ${batch.total} tabs processed. ` : ''}${counts}${remaining.length ? '; ' + remaining.join('; ') : ''}.${reason ? ` ${reason}` : ''}`;
    const stamp = JSON.stringify([batch.id, batch.running, batch.stopping, batch.stopped, batch.interrupted, batch.processed, batch.saved, batch.closed, batch.leftOpen, batch.skipped]);
    // Polling an unchanged batch must not replace feedback from a newer action.
    if (stamp !== lastBatchStatus && (lastBatchStatus || !status.textContent || batch.running || batch.interrupted || batch.id === collectingBatchId)) status.textContent = message;
    lastBatchStatus = stamp;
    if (collectingBatchId && batch.id === collectingBatchId && !batch.running) {
      collectingBatchId = null;
      if (stillCurrent() && !state.count && batch.total > 0 && batch.closed === batch.total && batch.saved === batch.total && batch.processed === batch.total && !batch.leftOpen && !batch.skipped && !batch.stopped && !batch.stopping && !batch.interrupted) {
        openWorkspaceSection('review-section', { scroll: true });
      }
    }

  }
  async function refresh() {
    const request = ++revision, projectId = getProjectId();
    if (!projectId || destroyed) return;
    try {
      const reply = await ext.runtime.sendMessage({ type: 'get-project-search-tabs', projectId });
      if (destroyed || request !== revision || getProjectId() !== projectId) return;
      if (!reply?.ok) throw new Error(reply?.error || 'Could not read project search tabs.');
      lastRefreshError = null; state = reply; onState(state); render();
      clearTimeout(timer);
      if (state.loading || state.blocked) timer = setTimeout(refresh, state.blocked ? 2000 : 1000);
    } catch (error) {
      if (!destroyed && request === revision) {
        if (error.message !== lastRefreshError) status.textContent = error.message;
        lastRefreshError = error.message;
        onState({ ...state, ready: false });
      }
    }
  }
  async function action(type, loadedOnly = false) {
    if (requesting) return;
    requesting = true;
    if (type === 'collect-project-search-tabs') {
      stillCurrent = beginWorkspaceNavigation();
      status.textContent = 'Collecting results…';
    } else collectingBatchId = null;
    render();
    try {
      const reply = await ext.runtime.sendMessage({ type, projectId: getProjectId(), ...(loadedOnly ? { loadedOnly: true } : {}) });
      if (destroyed) return;
      if (!reply?.ok) throw new Error(reply?.error || 'Could not collect project search tabs.');
      if (type === 'collect-project-search-tabs') collectingBatchId = reply.batch?.id || null;
      await refresh();
    } catch (error) {
      collectingBatchId = null;
      if (!destroyed) { revision++; status.textContent = error.message; }
    } finally { requesting = false; if (!destroyed) render(); }
  }
  el('collect-project-tabs').addEventListener('click', () => action('collect-project-search-tabs'));
  el('collect-loaded-tabs').addEventListener('click', () => action('collect-project-search-tabs', true));
  el('stop-project-tabs').addEventListener('click', () => action('stop-project-search-tabs'));
  ext.storage.onChanged.addListener((changes, area) => { if (!destroyed && ((area === 'session' && changes[SEARCH_TABS_KEY]) || (area === 'local' && changes.collections))) refresh(); });
  refresh();
  return { refresh, isCollecting: () => requesting || !!state.batch?.running, setOpening(value) { opening = value; if (!destroyed) render(); }, destroy() { destroyed = true; clearTimeout(timer); collectingBatchId = null; revision++; } };
}
