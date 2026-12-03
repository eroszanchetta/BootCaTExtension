import { dialogDecision } from './dialog-session.js';
import { setDialogAction } from './dialogs.js';
import { prepareDownloadBlob } from './download-blob.js';
import { makeProjectArchive, openProjectArchive } from './portable-project.js';
import { stageProject, readStagedProject, removeStagedProject } from './project-transfer.js';
import { projectFilename } from './project-ui.js';
import { getExtensionAPI } from './extension-api.js';
export function initPortableUI({ getProject, isBusy, isDirty, flush, exclusive, onBusy, version, onStateChange = () => {} }) {
  const ext = getExtensionAPI(), el = id => document.getElementById(id);
  const picker = el('project-file-picker'), status = el('project-file-status');
  let busy = false, choosingId, saved = false, feedbackTimer;
  const feedback = el('project-save-feedback');
  const identity = () => getProject()?.id ?? null;
  function available() {
    if (isDirty()) throw new Error('Save or cancel the current text edit before saving or changing projects.');
    if (isBusy()) throw new Error('Stop or wait for active processing before saving or changing projects.');
  }
  function present() {
    feedback.classList.toggle('saved', saved && !busy);
    el('save-project').disabled = busy || isBusy() || !getProject() || saved;
    onStateChange();
  }
  function setBusy(value) { busy = value; onBusy(value); present(); }
  function clearSavedFeedback() {
    clearTimeout(feedbackTimer);
    saved = false;
  }
  function showSavedFeedback(filename, note) {
    const message = `Project saved as “${filename}”. You’ll find it in your Downloads folder.`;
    status.textContent = message;
    if (note) note.textContent = message;
    saved = true;
    feedbackTimer = setTimeout(() => {
      clearSavedFeedback();
      if (status.textContent === message) status.textContent = '';
      if (note?.textContent === message) note.textContent = '';
      present();
    }, 5000);
  }
  async function download(blob, filename) {
    status.textContent = 'Preparing project download…';
    const independent = await prepareDownloadBlob(blob);
    const url = URL.createObjectURL(independent), link = document.createElement('a');
    link.href = url; link.download = filename; document.body.append(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }
  async function save({ nested = false, note } = {}) {
    if ((busy && !nested) || (saved && !nested)) return false;
    available(); const project = getProject(); if (!project) throw new Error('Open or create a project first.');
    const previousBusy = busy; clearSavedFeedback(); setBusy(true); status.textContent = 'Preparing complete project…';
    let token;
    try {
      await flush();
      const result = await exclusive(async () => {
        if (identity() !== project.id) throw new Error('The project changed. Save it again.');
        const reply = await ext.runtime.sendMessage({ type: 'prepare-project-save', projectId: project.id });
        if (!reply?.ok) throw new Error(reply?.error || 'Could not prepare the project.');
        token = reply.token; const snapshot = await readStagedProject(token);
        if (!snapshot) throw new Error('The project snapshot is no longer available. Try again.');
        const archive = await makeProjectArchive(snapshot, { appVersion: version });
        if (identity() !== project.id) throw new Error('The project changed. Save it again.');
        const filename = `${projectFilename(project.name)}.bootcat`;
        await download(archive, filename);
        showSavedFeedback(filename, note);
        return true;
      });
      if (!result) throw new Error('Another BootCaT window is processing this project. Wait for it to finish.');
      return true;
    } catch (error) { clearSavedFeedback(); status.textContent = `Could not save project: ${error.message}`; throw error; }
    finally { if (token) await removeStagedProject(token).catch(() => {}); setBusy(previousBusy); }
  }
  async function confirmReplacement({ title, message, confirmLabel = 'Continue', confirmIcon }) {
    available(); await flush();
    const dialog = el('project-replace-dialog'); if (dialog.open) return false;
    el('project-replace-title').textContent = title; el('project-replace-message').textContent = message;
    const note = el('project-replace-status'), saveButton = el('project-replace-save'), proceed = el('project-replace-continue');
    note.textContent = ''; setDialogAction('project-replace-continue', confirmLabel, confirmIcon); saveButton.disabled = false;
    const saveFirst = async () => {
      saveButton.disabled = proceed.disabled = true;
      try { await save({ nested: true, note }); }
      catch (error) { note.textContent = error.message; }
      finally { saveButton.disabled = proceed.disabled = false; }
    };
    saveButton.addEventListener('click', saveFirst);
    return dialogDecision(dialog, { focus: dialog.querySelector('button[value=cancel]'), cleanup: () => saveButton.removeEventListener('click', saveFirst) });
  }

  function choose() {
    if (busy) return;
    choosingId = identity(); picker.value = ''; picker.click();
  }
  picker.addEventListener('change', async () => {
    const file = picker.files?.[0]; if (!file || busy) return;
    let token; const expected = choosingId;
    try {
      available(); clearSavedFeedback(); setBusy(true); status.textContent = 'Checking project file…';
      const snapshot = await openProjectArchive(file);
      if (identity() !== expected) throw new Error('The project changed. Open the file again.');
      if (getProject() && !await confirmReplacement({ title: 'Open another project?', message: 'Opening this project replaces the current one. Save the current project first if you want to keep it.', confirmLabel: 'Open project', confirmIcon: 'project_open.svg' })) { status.textContent = 'Open cancelled. The current project is unchanged.'; return; }
      await flush(); token = await stageProject(snapshot);
      const result = await exclusive(async () => {
        const reply = await ext.runtime.sendMessage({ type: 'open-portable-project', projectId: expected, token });
        if (!reply?.ok) throw new Error(reply?.error || 'Could not open project.');
        // Normally the background project notification reloads every workspace.
        // Also reload if that notification arrived before this view subscribed.
        window.location.reload(); return true;
      });
      if (!result) throw new Error('Another BootCaT window is processing this project. Wait for it to finish.');
    } catch (error) {
      clearSavedFeedback();
      status.textContent = `Could not open project: ${error.message}`;
      el('project-choice-error').textContent = status.textContent;
    } finally { if (token) await removeStagedProject(token).catch(() => {}); setBusy(false); picker.value = ''; }
  });
  return { save, choose, confirmReplacement, isSaved: () => saved };
}
