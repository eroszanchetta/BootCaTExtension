import { manualActions } from './manual-intervention.js';
import { createTrashIcon } from './trash-icon.js';
import { parseURLs } from './core.js';
import { storedTokenCount } from './token-count.js';
import { corpusItemStatus, corpusStatuses, filterCorpusItems } from './corpus-items.js';

export function initURLListUI({
  root,
  input,
  edit,
  canEdit,
  canRemove,
  change,
  showDocument,
  rows,
  isProcessing,
  createManualIndicator,
  onRow,
  report,
}) {
  const get = (id) => root.getElementById(id);
  const scrollArea = get('url-list-scroll');
  const list = get('url-items'),
    dialog = get('url-editor'),
    field = get('url-editor-input');
  const errors = get('url-editor-errors'),
    save = get('save-url-edit');
  const editButton = get('edit-urls');
  const urlFilter = get('corpus-url-filter'),
    statusFilter = get('corpus-status-filter');
  const resetFilters = get('reset-corpus-filters');
  const filterIcon = get('corpus-filter-icon');
  const detailsButtons = new Map(),
    removeButtons = new Map(),
    sourceLinks = new Map();
  let selectedURL;
  let baseline,
    timer,
    saving = false,
    previousState,
    entries = [];
  const renderValidation = () => {
    clearTimeout(timer);
    const messages = parseURLs(field.value).errors;
    field.setAttribute('aria-invalid', String(messages.length > 0));
    errors.textContent = messages.join('\n');
    save.disabled = saving || messages.length > 0;
  };
  field.addEventListener('input', () => {
    clearTimeout(timer);
    save.disabled = true;
    timer = setTimeout(renderValidation, 250);
  });
  editButton.addEventListener('click', () => {
    if (editButton.disabled || dialog.open) return;
    baseline = input.value;
    field.value = baseline;
    renderValidation();
    dialog.showModal();
    field.focus();
  });
  get('cancel-url-edit').addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => clearTimeout(timer));
  get('url-editor-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    if (saving || parseURLs(field.value).errors.length) return;
    saving = true;
    save.disabled = true;
    const next = parseURLs(field.value).urls.join('\n');
    dialog.close();
    try {
      if (!(await edit(baseline, next)) && input.value === baseline && !editButton.disabled) {
        dialog.showModal();
        field.focus();
      }
    } catch (error) {
      report(error);
    } finally {
      saving = false;
      if (dialog.open) renderValidation();
    }
  });
  function iconControl(node, label, icon) {
    node.className = 'corpus-icon-control';
    node.dataset.tooltip = label;
    node.setAttribute('aria-label', label);
    if (icon) {
      const symbol = root.createElement('span');
      symbol.setAttribute('aria-hidden', 'true');
      symbol.textContent = icon;
      node.append(symbol);
    }
    return node;
  }

  function render({ updateOptions = root.activeElement !== statusFilter } = {}) {
    const { errors } = parseURLs(input.value);
    const items = entries.filter((item) =>
      statusFilter.value === 'deleted' ? item.deleted : !item.deleted,
    );
    const activeCount =
      statusFilter.value === 'deleted' ? entries.length - items.length : items.length;
    const visible = filterCorpusItems(items, urlFilter.value, statusFilter.value, isProcessing);
    const query = urlFilter.value.trim().toLowerCase();
    // Keep the native menu stable while the user is choosing a status.
    if (updateOptions) {
      const counts = { '': 0, attention: 0 };
      for (const item of entries) {
        if (!item.url.toLowerCase().includes(query)) continue;
        const status = corpusItemStatus(item, isProcessing(item.url));
        counts[status] = (counts[status] || 0) + 1;
        if (status !== 'deleted') counts['']++;
        if (corpusStatuses[status].attention) counts.attention++;
      }
      for (const option of statusFilter.options || []) {
        const status = corpusStatuses[option.value];
        const label =
          status?.label || (option.value === 'attention' ? 'Needs attention' : 'All statuses');
        const text = `${label} (${(counts[option.value] || 0).toLocaleString()})`;
        if (option.textContent !== text) option.textContent = text;
      }
    }
    const filtering = !!(query || statusFilter.value);
    resetFilters.disabled = !filtering;
    resetFilters.setAttribute('data-tooltip', filtering ? 'Reset filters' : 'No active filters');
    filterIcon.setAttribute('src', filtering ? 'icons/filter_off.svg' : 'icons/filter.svg');
    editButton.disabled = !canEdit();
    get('urls-counter').textContent =
      `${visible.length.toLocaleString()} of ${items.length.toLocaleString()} item${items.length === 1 ? '' : 's'}`;
    get('build-counter').textContent =
      `${activeCount.toLocaleString()} item${activeCount === 1 ? '' : 's'}`;
    get('url-list-status').textContent = errors.length
      ? 'Open Edit URLs to fix invalid lines in the saved list.'
      : !items.length
        ? statusFilter.value === 'deleted'
          ? 'No deleted items.'
          : 'Add URLs from search results or use Edit URLs.'
        : !visible.length
          ? 'No items match these filters.'
          : '';
    scrollArea.hidden = !visible.length;
    const state = JSON.stringify(
      visible.map((item) => [
        item.url,
        item.doc?.extraction.title,
        item.doc?.extraction.tokens,
        manualActions(item),
        corpusItemStatus(item, isProcessing(item.url)),
        canRemove(item.url),
      ]),
    );
    if (state === previousState) return;
    previousState = state;
    const focused = root.activeElement;
    const focusMap = [detailsButtons, sourceLinks, removeButtons].find((map) =>
      [...map.values()].includes(focused),
    );
    const focusedURL = focusMap && [...focusMap].find(([, node]) => node === focused)?.[0];
    rows.clear();
    detailsButtons.clear();
    sourceLinks.clear();
    removeButtons.clear();
    list.replaceChildren();
    for (const item of visible) {
      const { url } = item;
      const row = root.createElement('li'),
        contents = root.createElement('div');
      contents.className = 'url-item';
      const status = corpusItemStatus(item, isProcessing(url));
      row.dataset.status = status;
      row.classList.toggle('preview-selected', url === selectedURL);
      row.setAttribute('aria-current', String(url === selectedURL));
      const badge = iconControl(
        root.createElement('span'),
        corpusStatuses[status].label,
        status === 'pending' ? null : corpusStatuses[status].icon,
      );
      if (status === 'pending') {
        const icon = root.createElement('img');
        icon.src = 'icons/pending.svg';
        icon.alt = '';
        icon.width = icon.height = 18;
        badge.append(icon);
      }
      badge.dataset.status = status;
      badge.setAttribute('role', 'img');
      badge.tabIndex = 0;
      const title = root.createElement('button');
      title.type = 'button';
      title.className = 'corpus-item-title preview-button';
      title.textContent = item.doc?.extraction.title || url;
      title.addEventListener('click', () => showDocument(url));
      const identity = root.createElement('div');
      identity.append(title);
      if (title.textContent !== url) {
        const address = root.createElement('div');
        address.className = 'hint corpus-item-address';
        address.textContent = url;
        identity.append(address);
      }
      const manual = createManualIndicator?.(item);
      if (manual) identity.append(manual);
      const source = iconControl(root.createElement('a'), 'Open source');
      source.classList.toggle('corpus-source-button', true);
      const sourceIcon = root.createElement('img');
      sourceIcon.src = 'icons/open_source.svg';
      sourceIcon.alt = '';
      sourceIcon.width = sourceIcon.height = 18;
      source.append(sourceIcon);
      source.href = url;
      source.target = '_blank';
      source.rel = 'noopener noreferrer';
      const remove = iconControl(
        root.createElement('button'),
        item.deleted ? 'Restore item' : 'Delete item',
      );
      remove.type = 'button';
      remove.classList.toggle('delete-button', !item.deleted);
      if (item.deleted) {
        remove.classList.toggle('restore-button', true);
        const icon = root.createElement('img');
        icon.src = 'icons/restore_item.svg';
        icon.alt = '';
        icon.width = icon.height = 20;
        remove.append(icon);
      } else remove.append(createTrashIcon(root));
      remove.disabled = !canRemove(url);
      remove.addEventListener('click', async () => {
        try {
          await change(url, !!item.deleted);
          if (root.activeElement === root.body) focusAfterRemoval(url);
        } catch (error) {
          report(error);
        }
      });
      const actions = root.createElement('div');
      actions.className = 'url-item-actions';
      const extraction = item.doc?.extraction;
      const tokens = extraction?.status === 'ok' ? storedTokenCount(extraction) : null;
      if (tokens !== null) {
        const count = root.createElement('span');
        count.className = 'hint corpus-item-token-count';
        count.textContent = `${tokens.toLocaleString()} ${tokens === 1 ? 'token' : 'tokens'}`;
        actions.append(count);
      }
      actions.append(source, remove);
      contents.append(badge, identity, actions);
      row.append(contents);
      row.addEventListener('click', (event) => {
        if (!event.target.closest('button, a')) showDocument(url);
      });
      list.append(row);
      rows.set(url, row);
      onRow?.(row, url);
      detailsButtons.set(url, title);
      sourceLinks.set(url, source);
      removeButtons.set(url, remove);
    }
    if (focusedURL) {
      const target = focusMap.get(focusedURL);
      if (target && !target.disabled) target.focus({ preventScroll: true });
      else if (!detailsButtons.has(focusedURL)) focusAfterRemoval(focusedURL);
    }
  }

  function focusAfterRemoval(url) {
    (removeButtons.get(url) || statusFilter).focus({
      preventScroll: true,
    });
  }
  resetFilters.addEventListener('click', () => {
    if (resetFilters.disabled) return;
    urlFilter.value = statusFilter.value = '';
    render();
    urlFilter.focus();
  });
  urlFilter.addEventListener('input', render);
  statusFilter.addEventListener('change', render);
  statusFilter.addEventListener('blur', () => render({ updateOptions: true }));
  return {
    render(items) {
      entries = items;
      render();
    },
    animateRemoval(urls) {
      if (root.defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
      return Promise.all(
        urls.map((url) =>
          rows
            .get(url)
            ?.animate?.([{ opacity: 1 }, { opacity: 0, transform: 'translateX(-1rem)' }], {
              duration: 180,
              easing: 'ease-in',
              fill: 'forwards',
            })
            .finished.catch(() => {}),
        ),
      );
    },
    select(url) {
      selectedURL = url;
      for (const [key, row] of rows) {
        row.classList.toggle('preview-selected', key === url);
        row.setAttribute('aria-current', String(key === url));
      }
    },
    focus(url) {
      if (url) (detailsButtons.get(url) || urlFilter).focus({ preventScroll: true });
    },
    reveal(url) {
      if (!rows.has(url)) {
        urlFilter.value = statusFilter.value = '';
        render();
      }
      return rows.get(url);
    },
  };
}
