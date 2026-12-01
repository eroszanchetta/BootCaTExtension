import { parseURLs } from './core.js';
import { hasCompletedDownload } from './download-plan.js';
import { needsAttention } from './document-assessment.js';

export function initURLListUI({ root, input, edit, canEdit, canRemove, change, undo, report }) {
  const get = (id) => root.getElementById(id);
  const list = get('url-items'),
    dialog = get('url-editor'),
    field = get('url-editor-input');
  const errors = get('url-editor-errors'),
    save = get('save-url-edit');
  const editButton = get('edit-urls'),
    undoButton = get('undo-url-removal');
  let baseline,
    timer,
    saving = false,
    previousList,
    previousStatuses;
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
    // Close before opening the shared destructive confirmation. Canceling the
    // confirmation returns to this draft if the underlying list is still current.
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
  undoButton.addEventListener('click', async () => {
    try {
      await undo();
      if (root.activeElement === root.body) editButton.focus({ preventScroll: true });
    } catch (error) {
      report(error);
    }
  });
  return {
    render(entries, undoAvailable) {
      const { urls, errors } = parseURLs(input.value);
      const byURL = new Map(entries.map((entry) => [entry.url, entry]));
      const statuses = urls.map((url) => {
        const entry = byURL.get(url);
        if (hasCompletedDownload(entry))
          return needsAttention(entry) ? 'Downloaded · needs review' : 'Downloaded';
        if (entry?.record.outcome === 'error') return 'Download failed';
        return canRemove(url) ? 'Pending' : 'Pending or processing';
      });
      editButton.disabled = !canEdit();
      undoButton.hidden = !undoAvailable;
      undoButton.disabled = !!undoAvailable && !canRemove(undoAvailable);
      if (undoAvailable) undoButton.setAttribute('aria-label', 'Undo removal of ' + undoAvailable);
      else undoButton.removeAttribute('aria-label');
      get('url-list-status').textContent = errors.length
        ? 'Open Edit URLs to fix invalid lines in the saved list.'
        : urls.length
          ? ''
          : 'Add URLs from search results or use Edit URLs.';
      const state = JSON.stringify(urls.map((url, i) => [url, statuses[i], canRemove(url)]));
      if (previousList === input.value && previousStatuses === state) return;
      previousList = input.value;
      previousStatuses = state;
      const focusedURL = root.activeElement?.dataset?.removeUrl;
      const fragment = root.createDocumentFragment();
      urls.forEach((url, index) => {
        const item = root.createElement('li'),
          contents = root.createElement('div');
        contents.className = 'url-item';
        const link = root.createElement('a');
        link.href = url;
        link.textContent = url;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        const status = root.createElement('span');
        status.textContent = statuses[index];
        status.className = 'hint';
        const remove = root.createElement('button');
        remove.type = 'button';
        remove.className = 'secondary';
        remove.textContent = 'Remove';
        remove.dataset.removeUrl = url;
        remove.setAttribute('aria-label', 'Remove URL ' + url);
        remove.disabled = !canRemove(url);
        remove.addEventListener('click', async () => {
          try {
            await change(url);
            if (root.activeElement === root.body) {
              const replacement = [...list.querySelectorAll('button')].find(
                (button) => button.dataset.removeUrl === url,
              );
              const target = replacement || (!undoButton.hidden ? undoButton : editButton);
              target.focus({ preventScroll: true });
            }
          } catch (error) {
            report(error);
          }
        });
        contents.append(link, status, remove);
        item.append(contents);
        fragment.append(item);
      });
      list.replaceChildren(fragment);
      if (focusedURL) {
        const target = [...list.querySelectorAll('button')].find(
          (button) => button.dataset.removeUrl === focusedURL && !button.disabled,
        );
        (target || (undoAvailable && !undoButton.disabled ? undoButton : editButton)).focus({
          preventScroll: true,
        });
      }
    },
  };
}
