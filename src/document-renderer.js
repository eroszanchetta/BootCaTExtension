import {
  needsAttention,
  hasDocumentWarning,
  documentReviewMessages,
  acceptanceMessage,
} from './document-assessment.js';
import { fileWarnings } from './pdf-recovery.js';
import { formatByMIME } from './document-formats.js';
import { parseURLs } from './core.js';

// DOM only: persistence and document locks are supplied by the workspace.
export function createDocumentRenderer(
  session,
  {
    document,
    ui,
    rows,
    controls,
    documentImportMessages,
    pendingResolutions,
    documentWork,
    remember,
    updateControls,
    preview,
    documentImportMessage,
    importRecoveryFile,
    queueDraft,
    flushWrites,
    clearPreview,
    invalidateArchive,
    updateCounts,
    warnURLs,
    getProject,
    isDocumentBusy,
    confirmAction,
    storage,
    createManualIndicator,
    updateManualIndicator,
    bindImportFileDrop,
    presentOperationFeedback,
  },
) {
  function errorTip(record) {
    if (record.errorCode === 'DOWNLOAD_TOO_LARGE') return record.error;
    if (record.outcome === 'cancelled')
      return 'Stopped by user. Click Resume downloads to try again.';
    return 'Could not download page. Open it manually, then use “Add this page to corpus” in the BootCaT popup, or download the file and choose “Import downloaded file”.';
  }
  function markPreviewRow(url, row) {
    const selected = url === session.previewURL;
    row.classList.toggle('preview-selected', selected);
    row.setAttribute('aria-current', selected ? 'true' : 'false');
  }
  function updatePreviewSelection() {
    for (const [url, row] of rows) markPreviewRow(url, row);
  }
  function renderRow(entry) {
    const { url, record, doc } = entry;
    const tr = document.createElement('tr');
    const manualIndicator = createManualIndicator(entry),
      manualSlot = document.createElement('span');
    manualSlot.className = 'manual-indicator-space';
    manualSlot.append(manualIndicator);
    const selection = document.createElement('td'),
      source = document.createElement('td'),
      result = document.createElement('td'),
      actions = document.createElement('td');
    const link = document.createElement('a');
    link.href = url;
    link.textContent = url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    source.append(link, manualSlot);
    let checkbox;
    if (!doc) {
      selection.textContent = '—';
      result.textContent = errorTip(record);
      tr.className = 'error';
      const details = document.createElement('details');
      details.className = 'download-error-details';
      const summary = document.createElement('summary');
      summary.textContent = 'Details';
      const reason = document.createElement('p');
      reason.textContent =
        record.error || (record.httpStatus ? `HTTP ${record.httpStatus}` : 'Download interrupted');
      details.append(summary, reason);
      result.append(details);
    } else {
      const e = doc.extraction;
      checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.checked =
        session.entries.find((entry) => entry.url === url)?.doc?.extraction.included || false;
      checkbox.setAttribute('aria-label', `Include ${e.title || url} in corpus`);
      checkbox.addEventListener('change', async () => {
        const value = checkbox.checked,
          hadFocus = document.activeElement === checkbox;
        await documentWork(
          url,
          async () => {
            await storage.setIncluded(session.projectId, url, value);
            const latest = await storage.readDownloadTarget(session.projectId, url);
            if (latest.entry) remember(latest.entry, { keepPreview: true, updateRow: false });
          },
          { inclusion: true },
        );
        checkbox.checked =
          session.entries.find((entry) => entry.url === url)?.doc?.extraction.included || false;
        if (hadFocus && document.activeElement === document.body)
          checkbox.focus({ preventScroll: true });
      });
      selection.append(checkbox);
      const origin =
        record.source === 'local-file'
          ? `Imported ${formatByMIME(record.contentType)?.label || 'document'}`
          : record.source === 'browser-session'
            ? 'PDF saved using browser session'
            : record.outcome === 'captured'
              ? 'Saved from browser tab'
              : 'Downloaded';
      result.append(
        document.createTextNode(
          `${origin}${e.recovery ? ' · Manually recovered' : ''} · ${e.status === 'ok' ? `${e.characters.toLocaleString()} characters` : e.status === 'unsupported' ? 'Unsupported extraction format' : 'Extraction failed'}`,
        ),
      );
      const button = document.createElement('button');
      button.className = 'secondary preview-button';
      button.textContent = e.status === 'ok' ? 'Preview text' : 'Details';
      button.addEventListener('click', () => preview(doc));
      result.append(button);
      const warnings = fileWarnings(e);
      // Preserve the existing length-before-language display; new criteria follow.
      const priority = (id) => (id === 'length' ? 0 : id === 'language' ? 1 : 2);
      for (const { id, message } of documentReviewMessages(e).sort(
        (a, b) => priority(a.id) - priority(b.id),
      )) {
        const hint = document.createElement('p');
        hint.className = id === 'length' ? 'hint length-status' : 'hint';
        hint.textContent = message;
        result.append(hint);
      }
      if (warnings.length) {
        const warning = document.createElement('p');
        warning.className = 'hint';
        warning.textContent = warnings.join(' ');
        result.append(warning);
      }
    }
    let acceptLanguage;
    if (doc && hasDocumentWarning(doc.extraction)) {
      acceptLanguage = document.createElement('button');
      acceptLanguage.type = 'button';
      acceptLanguage.className = 'secondary accept-language';
      acceptLanguage.textContent = 'Include anyway';
      acceptLanguage.addEventListener('click', async () => {
        const hadFocus = document.activeElement === acceptLanguage;
        await documentWork(url, async () => {
          const current = (await storage.loadWorkspace(session.projectId)).entries.find(
            (entry) => entry.url === url,
          );
          if (!current?.doc || current.doc.extraction.status !== 'ok') return;
          const label = acceptanceMessage(current.doc.extraction);
          remember(await storage.acceptDocumentIssues(session.projectId, url), {
            resolution: label,
          });
          updateControls();
        });
        if (hadFocus && document.activeElement === document.body)
          rows.get(url)?.querySelector('.preview-button')?.focus({ preventScroll: true });
      });
      acceptLanguage.disabled = isDocumentBusy(url);
      result.append(acceptLanguage);
    }
    // A failed request cannot establish the format: inspect only selected file bytes.
    let importDocument, importFeedback;
    if (!doc && record.outcome === 'error' && record.errorCode !== 'DOWNLOAD_TOO_LARGE') {
      importDocument = document.createElement('button');
      importDocument.type = 'button';
      importDocument.className = 'secondary import-document-button';
      importDocument.textContent = 'Import downloaded file';
      const importTarget = { url, finalURL: record.finalURL || url, projectId: session.projectId };
      const canImport = () =>
        !session.resetting &&
        !session.pickingDocument &&
        importTarget.projectId === session.projectId &&
        !isDocumentBusy(url) &&
        controls.get(url)?.importDocument === importDocument;
      importDocument.addEventListener('click', () => {
        if (!canImport()) return;
        session.recoveryFeedback?.begin();
        session.documentImportTarget = { ...importTarget };
        session.pickingDocument = true;
        documentImportMessage(
          url,
          `Choose the file downloaded for this URL (up to ${session.currentSettings.fileMiB} MiB).`,
        );
        // Keep the input outside the table: focus/storage updates may rebuild rows
        // while the native file chooser is open, before its change event arrives.
        ui['import-document-picker'].accept = '';
        ui['import-document-picker'].value = '';
        ui['import-document-picker'].click();
      });
      const dropHint = document.createElement('span');
      dropHint.className = 'file-drop-hint';
      dropHint.textContent = 'or drop here';
      dropHint.id = 'import-file-hint-' + encodeURIComponent(url);
      importDocument.setAttribute('aria-describedby', dropHint.id);
      bindImportFileDrop({
        button: importDocument,
        canImport,
        onFile: (file) => importRecoveryFile(importTarget, file),
        onError: (message, tone = 'error') => {
          if (
            session.resetting ||
            importTarget.projectId !== session.projectId ||
            controls.get(url)?.importDocument !== importDocument
          )
            return;
          session.recoveryFeedback?.begin();
          documentImportMessage(url, message, tone);
        },
      });
      source.append(importDocument, dropHint);
    }
    if (importDocument || documentImportMessages.has(url)) {
      importFeedback = document.createElement('p');
      importFeedback.className = 'hint document-import-feedback';
      const message = documentImportMessages.get(url);
      presentOperationFeedback(importFeedback, message || { message: '', tone: 'hint' });
      source.append(importFeedback);
    }
    const trash = document.createElement('button');
    trash.type = 'button';
    trash.className = 'delete-button';
    trash.title = 'Delete page';
    trash.setAttribute('aria-label', `Delete ${doc?.extraction.title || url}`);
    const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    for (const [name, value] of Object.entries({
      viewBox: '0 0 24 24',
      'aria-hidden': 'true',
      fill: 'none',
      stroke: 'currentColor',
      'stroke-width': '2',
    }))
      icon.setAttribute(name, value);
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', 'M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7');
    icon.append(path);
    trash.append(icon);
    trash.addEventListener('click', () =>
      documentWork(url, async () => {
        if (
          !(await confirmAction({
            title: 'Delete document?',
            message: 'This removes the document and its text from the project.',
            confirmLabel: 'Delete document',
            destructive: true,
          }))
        )
          return;
        ui.urls.value = ui.urls.value
          .split(/\r?\n/)
          .filter((line) => parseURLs(line).urls[0] !== url)
          .join('\n');
        await queueDraft({ urls: ui.urls.value });
        await flushWrites();
        await storage.removeDocument(session.projectId, url);
        session.metadataRevision++;
        documentImportMessages.delete(url);
        pendingResolutions.delete(url);
        session.recoveryFeedback?.forget(url);
        if (session.documentImportStatus.url === url)
          document.getElementById('document-import-feedback').hidden = true;
        session.entries = session.entries.filter((item) => item.url !== url);
        rows.get(url)?.remove();
        rows.delete(url);
        controls.delete(url);
        ui.urls.value = ui.urls.value
          .split(/\r?\n/)
          .filter((line) => parseURLs(line).urls[0] !== url)
          .join('\n');
        session.state.draft.urls = ui.urls.value;
        if (session.previewURL === url) clearPreview();
        invalidateArchive();
        updateCounts();
        warnURLs();
        ui['saved-status'].textContent = 'Page deleted from the saved project and future exports.';
      }),
    );
    actions.append(trash);
    tr.append(selection, source, result, actions);
    const target = needsAttention(entry) ? ui['problem-results'] : ui.results;
    tr.setAttribute('data-document-position', entry.listPosition);
    const old = rows.get(url);
    if (old?.parentNode === target) old.replaceWith(tr);
    else {
      old?.remove();
      const next = [...target.children].find(
        (row) => Number(row.getAttribute('data-document-position')) > entry.listPosition,
      );
      target.insertBefore(tr, next || null);
    }
    const activity = document.createElement('p');
    activity.className = 'hint document-activity';
    activity.setAttribute('role', 'status');
    result.append(activity);
    rows.set(url, tr);
    session.recoveryFeedback?.apply(tr, url);
    markPreviewRow(url, tr);
    controls.set(url, {
      manualIndicator,
      activity,
      trash,
      checkbox,
      acceptLanguage,
      importDocument,
      importFeedback,
      failed: doc?.extraction.status !== 'ok' || hasDocumentWarning(doc?.extraction),
    });
    if (importDocument) importDocument.disabled = isDocumentBusy(url);
    trash.disabled = isDocumentBusy(url);
    if (checkbox)
      checkbox.disabled =
        isDocumentBusy(url) || doc.extraction.status !== 'ok' || hasDocumentWarning(doc.extraction);
  }
  function renderEntries() {
    ui.results.replaceChildren();
    ui['problem-results'].replaceChildren();
    rows.clear();
    controls.clear();
    for (const entry of session.entries) renderRow(entry);
  }

  return { renderRow, renderEntries, updatePreviewSelection };
}
