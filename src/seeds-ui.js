import { beginWorkspaceNavigation } from './ui-effects.js';
import { searchLanguageFilter } from './search-language.js';
import { DEFAULT_SETTINGS } from './settings.js';
import { queryKey, queryPlan } from './query-lifecycle.js';
import { getExtensionAPI } from './extension-api.js';
import { confirmAction } from './dialogs.js';
import { SEARCH_FILE_TYPES, DEFAULT_EXCLUDED_SITES, normalizeSearchFilters } from './search-filters.js';
import { openWorkspaceSection, scrollWorkspaceTarget } from './workspace-sections.js';
import { openProjectSearch } from './search-tabs-client.js';
import { ENGINES, searchURL, buildSearchQuery } from './engines.js';
import { parseSeeds, parseQueries, generateTuples, combinationCount } from './tuples.js';

export function initSeedsUI({ minimumSeeds = DEFAULT_SETTINGS.minimumSeeds, draft = {}, onChange = () => {}, getProjectId = () => null, onOpeningChange = () => {}, getLanguage = () => 'none' } = {}) {
  const el = id => document.getElementById(id), PAGE_SIZE = 100;
  const queryStatus = el('query-status');
  const editor = el('query-editor'), editorInput = el('query-editor-input');
  const tooltip = (element, label) => element.setAttribute('data-tooltip', label);
  function iconButton(label, file) {
    const button = document.createElement('button'), icon = document.createElement('img');
    button.type = 'button'; button.className = 'secondary corpus-icon-control query-tab-action';
    button.setAttribute('aria-label', label); tooltip(button, label);
    icon.src = `icons/${file}`; icon.alt = ''; icon.width = icon.height = 18;
    button.append(icon);
    return button;
  }
  let planMessage = '';
  // Add future advanced controls here: validation names, project draft keys,
  // restoration, busy state, and change handling share the same registry.
  const filterControls = [
    { id: 'search-filetype', key: 'searchFileType', name: 'fileType', event: 'change', initial: '' },
    { id: 'search-site', key: 'searchSite', name: 'site', event: 'input', initial: '' },
    { id: 'excluded-sites', key: 'excludedSites', name: 'excludedSites', event: 'input', initial: DEFAULT_EXCLUDED_SITES.join('\n'), format: value => value.join('\n') }
  ];
  const readFilters = () => normalizeSearchFilters(Object.fromEntries(filterControls.map(({ id, name }) => [name, el(id).value])));
  const markFilterError = error => {
    for (const { id, name } of filterControls) el(id).setAttribute?.('aria-invalid', String(error?.field === name));
  };
  let prepared = [], bases = null, preparedFilters = null, savingDefaults = false, page = 0, generating = false, opening = false, stopped = false, destroyed = false, controller;
  let pendingOpens = 0, confirming = false, queriesEdited = false;
  const notifyOpening = () => { if (!destroyed) onOpeningChange(opening || pendingOpens > 0); };
  let tabStateReady = false;
  let tabState = { tabs: [], history: [] }, queryRows = [], filterTimer, filterPending = false, filtersValid = true;
  const engineID = () => el('engine').value || ENGINES[0].id;
  const languageFilter = () => searchLanguageFilter(engineID(), getLanguage());
  const engineName = () => ENGINES.find(engine => engine.id === engineID())?.name || engineID();
  const busy = () => generating || opening || confirming;
  for (const format of [{ id: '', label: 'No restriction' }, ...SEARCH_FILE_TYPES]) {
    const option = document.createElement('option'); option.value = format.id; option.textContent = format.label; el('search-filetype').append(option);
  }
  const queryFiltersUnavailable = () => !queriesEdited && (filterPending || !filtersValid);
  function discardQueries(message, patch = {}) {
    if (queriesEdited) {
      onChange(patch);
      return;
    }
    prepared = []; bases = null; preparedFilters = null; page = 0;
    onChange({ ...patch, preparedQueries: [], preparedQueryBases: null, preparedFilters: null });
    queryStatus.textContent = message;
  }
  function rebuildQueries() {
    if (!queriesEdited && bases && preparedFilters) prepared = bases.map(query => buildSearchQuery(engineID(), query, preparedFilters));
  }
  function controls() {
    el('engine').dataset.engine = engineID();
    el('query-summary').dataset.engine = engineID();
    for (const id of ['seeds', 'tuple-length', 'tuple-count', ...filterControls.map(field => field.id)]) el(id).disabled = busy();
    el('tuples').disabled = false;
    el('save-site-defaults').disabled = busy() || savingDefaults;
    const tupleLength = Number(el('tuple-length').value);
    el('generate-tuples').disabled = busy() || !Number.isInteger(tupleLength) || tupleLength < 1 || tupleLength > 10 || parseSeeds(el('seeds').value).length < Math.max(minimumSeeds, tupleLength);
    el('prepare-queries').disabled = busy() || !el('tuples').value.trim();
    const plan = queryPlan(prepared, engineID(), tabState, languageFilter()), button = el('open-all-queries');
    button.disabled = busy() || tabState.batch?.running || pendingOpens > 0 || !tabStateReady || queryFiltersUnavailable() || !plan.missing.length;
    el('open-all-queries-label').textContent = opening ? 'Opening queries…' : prepared.length && !tabStateReady ? 'Checking query tabs…' : prepared.length && !plan.missing.length ? 'No queries to open' : plan.started ? `Run missing queries (${plan.missing.length.toLocaleString()})` : 'Run all queries';
    const previousMessage = planMessage;
    planMessage = prepared.length && tabStateReady && !plan.missing.length
      ? (plan.open ? 'All queries are open or completed.' : 'All queries are completed.') : '';
    if (queryStatus.textContent !== planMessage && (!queryStatus.textContent || queryStatus.textContent === previousMessage)) {
      queryStatus.textContent = planMessage;
    }
    el('stop-tuples').hidden = !generating; el('stop-query-tabs').hidden = !opening;
    el('engine').disabled = opening;
    el('edit-queries').disabled = busy();
    el('tuple-length').disabled = busy() || !parseSeeds(el('seeds').value).length;
  }
  function seedCount({ clamp = false } = {}) {
    const count = parseSeeds(el('seeds').value).length, maximum = Math.min(10, count);
    const length = el('tuple-length'), requested = el('tuple-count');
    length.max = String(maximum);
    if (clamp && count >= minimumSeeds && Number(length.value) > maximum) length.value = String(maximum);
    const k = Number(length.value), total = Number.isInteger(k) && k >= 1 && k <= maximum ? combinationCount(count, k) : 0n;
    requested.max = total.toString();
    if (clamp && count >= minimumSeeds && total > 0n && /^\d+$/.test(requested.value) && BigInt(requested.value) > total) requested.value = total.toString();
    el('tuple-length-hint').textContent = maximum ? `Choose 1–${maximum} seeds per tuple (up to 10).` : 'Add seeds to choose a tuple length (up to 10).';
    el('tuple-count-hint').textContent = `Maximum: ${total.toLocaleString()} unique tuples with these settings.`;
    el('seeds-counter').textContent = `${count.toLocaleString()} seed${count === 1 ? '' : 's'}`;
    const tuples = parseQueries(el('tuples').value).length;
    el('tuples-counter').textContent = `${tuples.toLocaleString()} tuple${tuples === 1 ? '' : 's'}`;
    el('seed-status').textContent = `${count.toLocaleString()} distinct seed${count === 1 ? '' : 's'}.${count < Math.max(minimumSeeds, k) ? ` At least ${Math.max(minimumSeeds, k)} are required to generate tuples.` : ''}`;
    el('tuple-warning').textContent = Number(requested.value) > 500 ? 'Large tuple lists may take longer to generate and review, and consume substantial browser storage. Generation can be stopped.' : '';
    controls();
  }
  function updateTabState(value, { authoritative = true } = {}) {
    if (authoritative && typeof value.revision === 'number' && typeof tabState.revision === 'number' && value.revision < tabState.revision) return;
    tabState = value;
    if (authoritative) tabStateReady = value.ready !== false;
    for (const row of queryRows) {
      const tabs = (value.tabs || []).filter(tab => queryKey(tab.engine, tab.query, tab.languageFilter) === queryKey(row.engine, row.query, row.languageFilter));
      const previous = (value.history || []).find(item => queryKey(item.engine, item.query, item.languageFilter) === queryKey(row.engine, row.query, row.languageFilter));
      const loading = tabs.filter(tab => tab.status === 'loading').length;
      const attention = tabs.filter(tab => tab.status === 'attention');
      const status = loading ? 'loading' : attention.length ? 'attention' : tabs.length ? (tabs.every(tab => tab.status === 'collected') ? 'collected' : 'loaded') : previous?.status || 'unopened';
      const icons = { unopened: '○', loading: '◌', loaded: '●', attention: '⚠', collected: '✓', 'no-results': '—', closed: '⊘' };
      const labels = { unopened: 'Not opened', loading: 'Loading…', loaded: 'Loaded', attention: 'Needs attention', collected: 'Collected', 'no-results': 'No results', closed: 'Closed without collecting' };
      const reason = attention[0]?.reason || tabs.find(tab => tab.status === status)?.reason || previous?.reason;
      const description = [labels[status], reason].filter(Boolean).join(' · ');
      row.badge.textContent = icons[status];
      row.badge.dataset.status = status;
      row.badge.setAttribute('aria-label', description); tooltip(row.badge, description);
      const emptyTab = attention.find(tab => tab.canMarkNoResults);
      row.mark.hidden = !emptyTab;
      row.markTab = emptyTab;
      row.collectTab = tabs.find(tab => tab.collectable);
      row.collect.disabled = !tabStateReady || !row.collectTab || !!value.batch?.running || !!row.collecting;
      tooltip(row.collectTip, row.collect.disabled && !row.collectTab ? 'No results available to collect' : 'Collect results and close');
    }
    controls();
  }
  async function refreshQueryState() {
    const projectId = getProjectId();
    const reply = await getExtensionAPI().runtime.sendMessage({ type: 'get-project-search-tabs', projectId });
    if (destroyed || getProjectId() !== projectId) return;
    if (!reply?.ok || !Array.isArray(reply.tabs) || !Array.isArray(reply.history)) throw new Error(reply?.error || 'Could not check query tabs. Reopen the workspace to try again.');
    updateTabState(reply);
  }
  function applyFilters({ persist = true } = {}) {
    clearTimeout(filterTimer); filterPending = false;
    try {
      const filters = readFilters();
      filtersValid = true; markFilterError();
      if (!queriesEdited && bases) {
        // A draft may have been saved during the typing pause, before its links.
        const needsSave = persist || JSON.stringify(preparedFilters) !== JSON.stringify(filters);
        preparedFilters = filters; rebuildQueries();
        if (needsSave) onChange({ preparedQueries: prepared, preparedQueryBases: bases, preparedFilters });
      }
      el('search-filter-status').textContent = queriesEdited
        ? 'Search filters apply when you create queries from tuples.'
        : prepared.length && bases ? 'Search queries updated.' : '';
      render();
    } catch (error) {
      filtersValid = false; markFilterError(error);
      el('search-filter-status').textContent = error.message; controls();
    }
  }
  function render() {
    el('queries-counter').textContent = `${prepared.length.toLocaleString()} ${prepared.length === 1 ? 'query' : 'queries'}`;
    const pages = Math.max(1, Math.ceil(prepared.length / PAGE_SIZE)); page = Math.min(page, pages - 1);
    const body = el('prepared-queries'), scroll = body.scrollTop; body.replaceChildren(); queryRows = []; body.start = page * PAGE_SIZE + 1;
    const start = page * PAGE_SIZE;
    for (const [index, query] of prepared.slice(start, start + PAGE_SIZE).entries()) {
      const item = document.createElement('li'), line = document.createElement('div');
      const number = document.createElement('span'), badge = document.createElement('span');
      const queryTip = document.createElement('span'), link = document.createElement('a');
      line.className = 'query-row';
      number.className = 'query-number corpus-icon-control'; number.textContent = String(start + index + 1);
      tooltip(number, `Query ${number.textContent}`);
      badge.className = 'query-tab-status corpus-icon-control'; badge.tabIndex = 0; badge.setAttribute('role', 'img');
      queryTip.className = 'query-text corpus-icon-control'; tooltip(queryTip, query);
      link.href = searchURL(engineID(), query, languageFilter()); link.textContent = query; link.target = '_blank'; link.rel = 'noopener noreferrer';
      queryTip.append(link);
      const engine = engineID(), filter = languageFilter();
      const open = async event => {
        if (event.type === 'auxclick' && event.button !== 1) return;
        if (event.type === 'click' && event.button > 0) return;
        event.preventDefault();
        if (destroyed) return;
        pendingOpens++; notifyOpening(); controls();
        try {
          await openProjectSearch({ projectId: getProjectId(), engine, query, languageFilter: filter, reuseExisting: true, active: !(event.button === 1 || event.ctrlKey || event.metaKey) });
          if (!destroyed) { await refreshQueryState(); queryStatus.textContent = ''; }
        } catch (error) { if (!destroyed) queryStatus.textContent = error.message; }
        finally { pendingOpens--; notifyOpening(); if (!destroyed) controls(); }
      };
      link.addEventListener('click', open); link.addEventListener('auxclick', open);
      const inspect = iconButton('Open search tab', 'open_source.svg');
      inspect.addEventListener('click', open);
      const collect = iconButton('Collect results and close', 'collect_search_results.svg');
      const collectTip = document.createElement('span');
      collectTip.className = 'query-collect-tip corpus-icon-control';
      collect.removeAttribute('data-tooltip'); collectTip.append(collect);
      const mark = document.createElement('button');
      mark.type = 'button'; mark.className = 'secondary query-tab-action query-mark-no-results';
      mark.textContent = 'Mark as no results';
      const row = { mark, query, engine, languageFilter: filter, badge, collect, collectTip };
      queryRows.push(row);
      collect.addEventListener('click', async () => {
        if (destroyed || collect.disabled) return;
        row.collecting = collect.disabled = true;
        try {
          const reply = await getExtensionAPI().runtime.sendMessage({ type: 'collect-project-search-tabs', projectId: getProjectId(), tabId: row.collectTab.tabId });
          if (!reply?.ok) throw new Error(reply?.error || 'Could not collect this search tab.');
          if (!destroyed) updateTabState(reply);
          await refreshQueryState();
        } catch (error) { if (!destroyed) queryStatus.textContent = error.message; }
        finally { row.collecting = false; if (!destroyed) updateTabState(tabState, { authoritative: false }); }
      });
      mark.addEventListener('click', async () => {
        if (destroyed || !row.markTab || mark.disabled) return;
        mark.disabled = true;
        try {
          const { tabId, pageURL } = row.markTab;
          const reply = await getExtensionAPI().runtime.sendMessage({ type: 'mark-search-no-results', projectId: getProjectId(), tabId, pageURL });
          if (!reply?.ok) throw new Error(reply?.error || 'Could not mark this query.');
          await refreshQueryState();
        } catch (error) { if (!destroyed) queryStatus.textContent = error.message; }
        finally { mark.disabled = false; }
      });
      line.append(number, badge, queryTip, inspect, collectTip);
      item.append(line, mark); body.append(item);
    }
    body.scrollTop = scroll; updateTabState(tabState, { authoritative: false });
    el('query-summary').textContent = prepared.length ? `${prepared.length.toLocaleString()} queries for ${engineName()}. Click a query to open or focus its search tab.` : 'No search queries prepared yet.';
    el('query-pagination').hidden = pages <= 1;
    el('query-page').textContent = `Queries ${page * PAGE_SIZE + 1}–${Math.min((page + 1) * PAGE_SIZE, prepared.length)} of ${prepared.length.toLocaleString()}`;
    el('previous-queries').disabled = page === 0; el('next-queries').disabled = page >= pages - 1;
    controls();
  }
  function restore(saved) {
    if (busy() || destroyed) return;
    el('seeds').value = saved.seeds ?? ''; el('tuple-length').value = saved.tupleLength ?? '3';
    el('tuple-count').value = saved.tupleCount ?? '10'; el('tuples').value = saved.tuples ?? '';
    for (const { id, key, initial } of filterControls) el(id).value = saved[key] ?? initial;
    prepared = Array.isArray(saved.preparedQueries) ? saved.preparedQueries : [];
    bases = Array.isArray(saved.preparedQueryBases) ? saved.preparedQueryBases : null;
    preparedFilters = saved.preparedFilters || null;
    queriesEdited = saved.queriesEdited === true;
    clearTimeout(filterTimer); filterPending = false; filtersValid = true;
    seedCount(); applyFilters({ persist: false });
  }
  for (const [id, key] of [['seeds', 'seeds'], ['tuple-length', 'tupleLength'], ['tuple-count', 'tupleCount']]) {
    el(id).addEventListener('input', () => { onChange({ [key]: el(id).value }); seedCount(); });
    el(id).addEventListener('change', () => { seedCount({ clamp: true }); onChange({ tupleLength: el('tuple-length').value, tupleCount: el('tuple-count').value }); });
  }
  el('tuples').addEventListener('input', () => {
    // Manual edits take priority over an in-progress generated replacement.
    controller?.abort();
    discardQueries('Tuples edited. Click Create search queries to update the query list.', { tuples: el('tuples').value });
    seedCount(); render();
  });
  el('generate-tuples').addEventListener('click', async () => {
    if (busy() || destroyed) return;
    seedCount({ clamp: true }); onChange({ tupleLength: el('tuple-length').value, tupleCount: el('tuple-count').value });
    const stillCurrent = beginWorkspaceNavigation();
    generating = true; controller = new AbortController(); controls();
    el('tuple-status').textContent = 'Generating unique tuples…';
    try {
      const result = await generateTuples(el('seeds').value, Number(el('tuple-length').value), Number(el('tuple-count').value), {
        minimumSeeds, signal: controller.signal,
        onProgress: (done, total) => { el('tuple-status').textContent = `Generated ${done.toLocaleString()} of ${total.toLocaleString()} tuples…`; }
      });
      if (destroyed) return;
      el('tuples').value = result.text; discardQueries('', { tuples: result.text });
      el('tuple-status').textContent = `${result.generated.toLocaleString()} unique tuples generated.${result.reduced ? ` Only ${BigInt(result.total).toLocaleString()} distinct combinations are possible with these settings.` : ''} Edit them below, then create search queries.`;
      seedCount(); render();
      if (stillCurrent()) {
        openWorkspaceSection('seeds-section'); scrollWorkspaceTarget('tuples-label');
      }
    } catch (error) {
      if (!destroyed) el('tuple-status').textContent = controller.signal.aborted ? 'Generation stopped. Previous tuples have been kept.' : error.message;
    } finally { generating = false; controller = null; if (!destroyed) controls(); }
  });
  el('stop-tuples').addEventListener('click', () => controller?.abort());
  el('prepare-queries').addEventListener('click', async () => {
    if (busy() || destroyed || !el('tuples').value.trim()) return;
    if (queriesEdited) {
      const projectId = getProjectId();
      confirming = true; controls();
      try {
        readFilters();
        const approved = await confirmAction({
          title: 'Re-create search queries?',
          message: 'Search queries will be re-created from the current tuples and filters. Your manual edits will be lost.',
          confirmLabel: 'Re-create queries',
          destructive: true
        });
        if (!approved || destroyed || getProjectId() !== projectId) return;
      } catch (error) {
        if (!destroyed) { applyFilters(); queryStatus.textContent = error.message; }
        return;
      } finally { confirming = false; if (!destroyed) controls(); }
    }
    clearTimeout(filterTimer); filterPending = false;
    try {
      const filters = readFilters();
      queriesEdited = false;
      bases = parseQueries(el('tuples').value); preparedFilters = filters; page = 0; rebuildQueries();
      const patch = {};
      for (const { id, key, name, format = value => value } of filterControls) {
        el(id).value = format(filters[name]); patch[key] = el(id).value;
      }
      onChange({ preparedQueries: prepared, preparedQueryBases: bases, preparedFilters, queriesEdited, ...patch });
      filtersValid = true; markFilterError(); el('search-filter-status').textContent = '';
    } catch (error) { applyFilters(); queryStatus.textContent = error.message; return; }
    queryStatus.textContent = prepared.length ? '' : 'Enter at least one tuple or query, one per line.';
    render();
    if (prepared.length) openWorkspaceSection('search-section', { scroll: true });
  });
  el('edit-queries').addEventListener('click', () => {
    if (destroyed || el('edit-queries').disabled) return;
    editorInput.value = prepared.join('\n');
    editor.showModal();
  });
  el('query-editor-form').addEventListener('submit', event => {
    event.preventDefault();
    if (destroyed) return;
    const edited = parseQueries(editorInput.value);
    editor.close();
    if (edited.length === prepared.length && edited.every((query, index) => query === prepared[index])) return;
    prepared = edited; bases = preparedFilters = null; queriesEdited = true; page = 0;
    onChange({ preparedQueries: prepared, preparedQueryBases: bases, preparedFilters, queriesEdited });
    queryStatus.textContent = 'Queries saved.';
    if (filtersValid && !filterPending) el('search-filter-status').textContent = 'Search filters apply when you create queries from tuples.';
    render();
  });
  el('cancel-query-edit').addEventListener('click', () => editor.close());
  el('engine').addEventListener('change', () => { applyFilters(); onChange({ preparedQueries: prepared }); });
  for (const { id, key, event } of filterControls) {
    el(id).addEventListener(event, () => {
      onChange({ [key]: el(id).value });
      clearTimeout(filterTimer);
      if (event === 'change') applyFilters();
      else {
        filterPending = true; el('search-filter-status').textContent = queriesEdited ? 'Checking search filters…' : 'Updating search queries…';
        controls();
        filterTimer = setTimeout(() => { if (!destroyed) applyFilters(); }, 400);
      }
    });
  }
  el('save-site-defaults').addEventListener('click', async () => {
    if (destroyed || savingDefaults || busy()) return;
    savingDefaults = true; controls();
    try {
      const filters = normalizeSearchFilters({ excludedSites: el('excluded-sites').value });
      const reply = await getExtensionAPI().runtime.sendMessage({ type: 'save-user-defaults', projectId: getProjectId(), patch: { excludedSites: filters.excludedSites } });
      if (!reply?.ok) throw new Error(reply?.error || 'Could not save your default exclusions.');
      if (!destroyed) el('site-default-status').textContent = 'Default exclusions saved for new projects in this browser. Existing projects keep their own lists.';
    } catch (error) { if (!destroyed) el('site-default-status').textContent = error.message; }
    finally { savingDefaults = false; if (!destroyed) controls(); }
  });
  el('previous-queries').addEventListener('click', () => { if (page > 0) { page--; render(); } });
  el('next-queries').addEventListener('click', () => { if ((page + 1) * PAGE_SIZE < prepared.length) { page++; render(); } });
  el('stop-query-tabs').addEventListener('click', () => { stopped = true; });
  el('open-all-queries').addEventListener('click', async () => {
    if (busy() || tabState.batch?.running || pendingOpens || destroyed || !tabStateReady || queryFiltersUnavailable() || !queryPlan(prepared, engineID(), tabState, languageFilter()).missing.length) return;
    const projectAtConfirmation = getProjectId(), engine = engineID(), filter = languageFilter();
    confirming = true; controls();
    let opened = 0, skipped = 0, queries = [], startedOpening = false;
    try {
      // Fresh state avoids stale confirmations; the serialized background check
      // still guards every individual opening against other workspace windows.
      await refreshQueryState();
      if (destroyed || getProjectId() !== projectAtConfirmation) return;
      const plan = queryPlan(prepared, engine, tabState, filter); queries = plan.missing;
      if (tabState.batch?.running || !queries.length) return;
      const label = plan.started ? 'Run missing queries' : 'Run all queries';
      const approved = await confirmAction({ title: `${label}?`, message: `Open ${queries.length.toLocaleString()} ${engineName()} search tab${queries.length === 1 ? '' : 's'}? The search engine may block requests or show CAPTCHAs.`, confirmLabel: label, confirmIcon: 'run_all_queries.svg' });
      if (!approved || destroyed || getProjectId() !== projectAtConfirmation) return;
      opening = startedOpening = true; confirming = false; stopped = false; notifyOpening(); controls();
      for (const query of queries) {
        if (stopped || destroyed || getProjectId() !== projectAtConfirmation) break;
        const result = await openProjectSearch({ projectId: projectAtConfirmation, engine, query, languageFilter: filter, active: false, onlyMissing: true });
        if (result.opened === false) skipped++; else opened++;
        if (!destroyed) {
          if (Array.isArray(result.tabs)) updateTabState(result);
          queryStatus.textContent = `Opening ${(opened + skipped).toLocaleString()} of ${queries.length.toLocaleString()} search tabs…`;
        }
      }
      if (!destroyed) queryStatus.textContent = `${stopped ? `Stopped. Opened ${opened.toLocaleString()} of ${queries.length.toLocaleString()} search tabs.` : `Opened ${opened.toLocaleString()} search tab${opened === 1 ? '' : 's'}.`}${skipped ? ` ${skipped.toLocaleString()} already open or collected queries skipped.` : ''}`;
    } catch (error) {
      if (!destroyed) queryStatus.textContent = `Opened ${opened.toLocaleString()} of ${queries.length.toLocaleString()} tabs before an error: ${error.message}. Missing queries can be retried once their tab state is checked.`;
    } finally {
      if (!destroyed && getProjectId() === projectAtConfirmation) {
        try { await refreshQueryState(); }
        catch (error) { tabStateReady = false; queryStatus.textContent = error.message; }
      }
      opening = confirming = false;
      if (startedOpening) notifyOpening();
      if (!destroyed) controls();
    }
  });
  restore(draft);
  return { restore, updateTabState, refreshLanguage: render, setMinimumSeeds(value) { minimumSeeds = value; seedCount(); }, isBusy: () => busy() || pendingOpens > 0 || savingDefaults || filterPending, destroy() { destroyed = true; if (editor.open) editor.close(); clearTimeout(filterTimer); stopped = true; controller?.abort(); } };
}
