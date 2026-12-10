import { createTrashIcon } from './trash-icon.js';
import { corpusItemStatus, corpusStatuses } from './corpus-items.js';
import { bindImportFileDrop } from './import-file-drop.js';
import { recoveredTextOutcome } from './operation-feedback.js';
import { pendingReviewCriteria } from './document-assessment.js';
import { DEFAULT_SETTINGS } from './settings.js';
import * as storage from './project-store.js';
import { checkLanguage, hasLanguageWarning } from './language-detection.js';
import { fileWarnings } from './pdf-recovery.js';

export const EDIT_TEXT_LIMIT = DEFAULT_SETTINGS.editCharacters;
export async function checkEditedText(extraction, text, language, settings = DEFAULT_SETTINGS, strategy = 'franc') {
  if (!text.trim()) throw new Error('Enter some text before saving.');
  if (text.length > settings.editCharacters) throw new Error(`Edited text exceeds the ${settings.editCharacters.toLocaleString()} character limit. Your changes have not been saved.`);
  let characters = 0; for (const char of text) characters++;
  const recovering = extraction.status !== 'ok';
  const { text: ignoredText, rawText: ignoredRaw, ...previousExtraction } = extraction;
  const warnings = recovering ? [] : [...extraction.warnings];
  if (recovering && characters < 200) warnings.push('Very little text entered (under 200 characters). Review the supplied text.');
  return checkLanguage({ ...extraction, languageCheck: undefined, status: 'ok', textSource: 'manual', text, characters, warnings,
    ...(recovering ? { recovery: { method: 'manual-text', recoveredAt: new Date().toISOString(), previousExtraction } } : {}) }, language, { strategy });
}

export function initTextReview({ root = document, confirm, run, getProjectId, getLanguage, isRunning, onSaved, onSelect = () => {}, onClosed = () => {}, getSettings = async () => DEFAULT_SETTINGS, getDetectorStrategy = async () => 'franc', getFeedback = () => null, onImportError, onRetry, canRetry = () => true, onImport, onDelete }) {
  const el = id => root.getElementById(id), dialog = el('text-review-dialog'), text = el('preview-text');
  const edit = el('text-review-edit'), save = el('text-review-save'), close = el('text-review-close'), status = el('text-review-status');
  const retry = el('item-retry'), importFile = el('item-import'), openSource = el('preview-open-source');
  const cancelEdit = el('text-review-cancel-edit'), editLabel = el('text-review-edit-label');
  const confirmLanguage = el('confirm-preview-language'), deleteItem = el('preview-delete');
  deleteItem.append(createTrashIcon(root));
  const assessment = el('preview-assessment-status'), meta = el('preview-meta');
  let current = null, baseText = '', editing = false, loading = false, saving = false, opened = false, generation = 0, confirming = false;
  const dirty = () => editing && text.value !== baseText;
  function controls() {
    const item = current?.entry, available = !!item?.doc;
    const label = !available ? 'Add text manually' : item.doc.extraction.status !== 'ok' ? 'Paste replacement text' : 'Edit text';
    editLabel.textContent = label;
    edit.setAttribute('aria-label', label);
    edit.hidden = !item || !!item?.deleted || editing;
    save.hidden = cancelEdit.hidden = !editing;
    close.hidden = editing;
    cancelEdit.disabled = saving;
    text.hidden = !editing && item?.doc?.extraction.status !== 'ok';
    dialog.setAttribute('data-has-text', String(available || editing));
    const failed = !item?.deleted && item?.record.outcome === 'error';
    openSource.hidden = !item || !corpusStatuses[corpusItemStatus(item)].attention;
    retry.hidden = !failed || editing;
    importFile.hidden = retry.hidden || item.record.errorCode === 'DOWNLOAD_TOO_LARGE';
    retry.disabled = !failed || !canRetry();
    importFile.disabled = importFile.hidden || isRunning(item?.url);
    confirmLanguage.hidden = !!item?.deleted || item?.doc?.extraction.status !== 'ok' || !hasLanguageWarning(item?.doc?.extraction) || getLanguage() === 'none';
    confirmLanguage.disabled = editing || loading || saving || isRunning(item?.url);
    deleteItem.hidden = !item || !onDelete || editing;
    const deleteLabel = item?.deleted ? 'Restore item' : 'Delete item';
    deleteItem.setAttribute('aria-label', deleteLabel);
    deleteItem.setAttribute('data-tooltip', deleteLabel);
    deleteItem.classList.toggle('restore-button', !!item?.deleted);
    deleteItem.disabled = editing || loading || saving || isRunning(item?.url);
    edit.disabled = !item || !!item.deleted || loading || saving || isRunning(item.url);
    save.disabled = loading || saving || isRunning(current?.entry.url) || !dirty(); close.disabled = saving || confirming;
    text.readOnly = !editing || saving;
    dialog.setAttribute('aria-busy', String(loading || saving));
  }
  function metadata() {
    const item = current.entry, doc = item.doc, extraction = doc?.extraction;
    const label = corpusStatuses[corpusItemStatus(item)].label;
    el('preview-title').textContent = extraction?.title || 'Corpus item';
    el('preview-source').href = item.url; el('preview-source').textContent = item.url;
    openSource.href = item.url;
    assessment.textContent = doc ? label : '';
    meta.setAttribute('data-attention', String(!!corpusStatuses[corpusItemStatus(item)].attention));
    if (!doc) {
      const guidance = !item.deleted && item.record.outcome === 'error' && item.record.errorCode !== 'DOWNLOAD_TOO_LARGE'
        ? 'If the page opens in your browser, use “Add this page to corpus” to recover it.' : '';
      meta.textContent = [label, item.record.error, guidance].filter(Boolean).join('\n');
      return;
    }
    const issues = pendingReviewCriteria(extraction).map(criterion => criterion.message(extraction));
    meta.textContent = [...issues, ...fileWarnings(extraction)].filter(Boolean).join('\n');
  }

  function clear() {
    const wasOpen = opened, url = current?.entry.url;
    generation++; opened = loading = editing = saving = false; current = null; baseText = ''; text.value = ''; text.readOnly = true;
    if (dialog.open) dialog.close();
    status.textContent = ''; controls(); onSelect(null);
    if (wasOpen) onClosed(url);
  }
  async function requestClose() {
    if (saving || confirming) return false;
    if (dirty()) {
      confirming = true; controls();
      let discard;
      try { discard = await confirm({ title: 'Discard text changes?', message: 'Your unsaved edits will be lost. Choose Cancel to return to the text and save your changes.', confirmLabel: 'Discard changes', destructive: true }); }
      finally { confirming = false; controls(); }
      if (!discard) return false;
    }
    clear(); return true;
  }
  async function open(url) {
    if (opened && !await requestClose()) return;
    const id = getProjectId(); if (!id) return;
    const request = ++generation;
    opened = loading = true; editing = false; text.value = ''; status.textContent = 'Loading text…';
    el('preview-title').textContent = 'Corpus item'; meta.textContent = ''; assessment.textContent = '';
    el('preview-source').textContent = ''; el('preview-source').removeAttribute('href');
    if (!dialog.open) dialog.showModal(); controls(); close.focus();
    try {
      const snapshot = await storage.readTextSnapshot(id, url);
      const value = snapshot.blob ? await snapshot.blob.text() : '';
      if (request !== generation || id !== getProjectId()) return;
      if (!snapshot.entry) throw new Error('This item is no longer in the project.');
      if (snapshot.entry.doc?.extraction.status === 'ok' && !snapshot.blob) throw new Error('The saved document text is missing.');
      current = { id, entry: snapshot.entry }; baseText = value; text.value = value; metadata(); onSelect(snapshot.entry);
      showFeedback(getFeedback(url));
    } catch (error) { if (request === generation) status.textContent = `Could not open text: ${error.message}`; }
    finally { if (request === generation) { loading = false; controls(); } }
  }
  edit.addEventListener('click', () => {
    if (edit.disabled || edit.hidden) return;
    editing = true;
    status.textContent = 'Save to use this text in your corpus.';
    controls(); text.focus();
  });
  cancelEdit.addEventListener('click', () => {
    if (!editing || cancelEdit.disabled) return;
    text.value = baseText; editing = false;
    showFeedback(getFeedback(current.entry.url));
    controls(); edit.focus();
  });
  text.addEventListener('input', () => {
    if (!editing || saving) return;
    status.textContent = dirty() ? 'Unsaved changes. Save to update this project’s corpus text.' : 'No changes to save.'; controls();
  });
  save.addEventListener('click', async () => {
    if (save.disabled || !current) return;
    const selected = current, request = generation, value = text.value;
    saving = true; status.textContent = 'Saving text and checking language…'; controls();
    let committed = false, failed = false;
    try {
      const settings = await getSettings();
      const ran = await run(async () => {
        try {
          const latest = await storage.readTextSnapshot(selected.id, selected.entry.url), doc = latest.entry?.doc;
          if (!latest.entry || latest.entry.deleted || doc?.filename !== selected.entry.doc?.filename || (doc?.editRevision || 0) !== (selected.entry.doc?.editRevision || 0)) throw new Error('This document changed in another window. Copy your edits before closing, then reopen the document.');
          const recovered = doc?.extraction.status !== 'ok';
          const language = getLanguage(), extraction = await checkEditedText(doc?.extraction || { status: 'failed', warnings: [] }, value, language, settings, await getDetectorStrategy());
          if (request !== generation || selected.id !== getProjectId()) return;
          if (getLanguage() !== language) throw new Error('The project language changed. Please try Save again.');
          const { text: ignored, ...metadata } = extraction;
          const entry = doc
            ? await storage.saveEditedText(selected.id, selected.entry.url, { filename: doc.filename, revision: doc.editRevision || 0 }, value, metadata)
            : await storage.saveManualText(selected.id, selected.entry.url, selected.entry.record, value, metadata);
          if (request !== generation) return;
          current = { id: selected.id, entry }; baseText = value; editing = false; committed = true;
          onSaved(entry, { recovered }); onSelect(entry); metadataView(recovered);
        } catch (error) { failed = true; if (request === generation) status.textContent = `Text not saved: ${error.message}`; }
      }, { url: selected.entry.url });
      if (request === generation && !committed && !failed && !ran) status.textContent = 'Could not save now. Another BootCaT window may be processing this project. Try Save again.';
    } catch (error) {
      if (request === generation) status.textContent = `Text not saved: ${error.message}`;
    } finally { if (request === generation) { saving = false; controls(); if (committed) close.focus(); } }
  });
  function showFeedback(message) {
    if (editing || saving) return;
    const doc = current?.entry.doc;
    status.textContent = message || (!doc ? '' : current.entry.deleted ? 'Restore this item to edit its text.' : doc.extraction.status === 'ok'
      ? 'Read only.'
      : 'No usable text was extracted. Paste text from the original page or document.');
  }
  async function refreshItem(url) {
    if (!current || current.entry.url !== url || editing) return;
    const { id } = current;
    const request = generation;
    try {
      const snapshot = await storage.readTextSnapshot(id, url);
      const value = snapshot.blob ? await snapshot.blob.text() : '';
      if (request !== generation || editing || id !== getProjectId()) return;
      if (!snapshot.entry) { clear(); return; }
      current = { id, entry: snapshot.entry };
      baseText = text.value = value;
      onSelect(snapshot.entry);
      metadata();
      controls();
    } catch (error) {
      if (request === generation) status.textContent = `Could not refresh item: ${error.message}`;
    }
  }
  function metadataView(recovered = false) { metadata(); status.textContent = recovered ? recoveredTextOutcome(current.entry.doc.extraction).message : 'Text saved in this project. Save corpus to download the updated corpus.'; }
  confirmLanguage.addEventListener('click', async () => {
    if (confirmLanguage.hidden || confirmLanguage.disabled || !current) return;
    const { id, entry: { url, doc } } = current;
    const request = generation, target = getLanguage();
    saving = true;
    controls();
    try {
      const ran = await run(async () => {
        const result = await checkLanguage({
          ...doc.extraction,
          languageCheck: { confirmedLanguage: target },
        }, target, { strategy: await getDetectorStrategy() });
        if (request !== generation || id !== getProjectId()) return;
        if (getLanguage() !== target) throw new Error('The project language changed. Review the item again.');
        const entry = await storage.saveLanguageCheck(id, url, doc.filename, result.languageCheck, { revision: doc.editRevision || 0 });
        if (request !== generation) return;
        current = { id, entry };
        onSaved(entry);
        metadata();
        status.textContent = 'Corpus language confirmed.';
      }, { url });
      if (!ran && request === generation) status.textContent = 'Could not confirm the corpus language. Try again.';
    } catch (error) {
      if (request === generation) status.textContent = error.message;
    } finally {
      if (request === generation) { saving = false; controls(); }
    }
  });
  deleteItem.addEventListener('click', async () => {
    if (deleteItem.disabled || !current) return;
    const { url, deleted } = current.entry;
    if (await requestClose()) await onDelete?.(url, !!deleted);
  });
  retry.addEventListener('click', async () => {
    if (retry.disabled || !current) return;
    const url = current.entry.url;
    const request = generation;
    status.textContent = 'Retrying download…';
    await onRetry?.(url);
    if (request !== generation) return;
    await refreshItem(url);
    if (request === generation && status.textContent === 'Retrying download…') {
      status.textContent = current?.entry.doc ? 'Download recovered.' : 'Download retry finished. See the item status above.';
    }
  });
  importFile.addEventListener('click', () => {
    if (!importFile.disabled && current) onImport?.(current.entry);
  });
  bindImportFileDrop({
    button: importFile,
    canImport: () => !importFile.disabled,
    onFile: file => current && onImport?.(current.entry, file),
    onError: (message, tone) => { if (current) onImportError?.(current.entry.url, message, tone); },
  });
  close.addEventListener('click', requestClose);
  dialog.addEventListener('cancel', event => { event.preventDefault(); requestClose(); });
  dialog.addEventListener('close', () => { if (opened) clear(); });
  controls();
  return { open, clear, requestClose, refreshItem, isDirty: dirty, isOpen: () => opened, refreshControls: controls, showFeedback };
}
