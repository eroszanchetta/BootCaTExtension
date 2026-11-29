import { corpusFingerprint, corpusSavedMessage } from './export-state.js';
import { prepareCorpusExportView } from './corpus-export/view.js';
import { corpusStorageReaders } from './corpus-export/storage.js';
import { corpusExportFilename, exportCorpus } from './corpus-export/registry.js';

// Own the export action, receipt display and object URL lifetime. The workspace
// supplies exclusive work, draft flushing and project/reset coordination.
export function initCorpusExportUI({ root = document, urlAPI = URL, store, getProject, getProjectId,
  readCollections, listPendingCaptures, run, flush, beforeExport, onPendingCaptures,
  isResetting, onController, onStateChange, onInvalidate, version, build = exportCorpus }) {
  const el = id => root.getElementById(id), button = el('export'), label = el('export-label');
  const status = el('export-status'), workspaceStatus = el('status');
  let saved = false, revision = 0, archiveURL = null;
  const matchesReceipt = (workspace, fingerprint, project) => workspace.corpusExport?.fingerprint === fingerprint
    && workspace.corpusExport.filename === corpusExportFilename(project);
  function revoke() {
    if (archiveURL) { urlAPI.revokeObjectURL(archiveURL); archiveURL = null; }
  }
  function invalidate() {
    revision++; revoke();
    if (saved) status.textContent = 'Project changed. Export your corpus again to download an updated ZIP.';
    saved = false; status.classList.toggle('saved', false); label.textContent = 'Export Corpus';
    onStateChange();
  }
  async function refresh(workspace) {
    const token = revision, id = getProjectId();
    const fingerprint = await corpusFingerprint(workspace, getProject(), await readCollections());
    if (isResetting() || id !== getProjectId() || token !== revision) return;
    saved = matchesReceipt(workspace, fingerprint, getProject());
    status.textContent = saved ? corpusSavedMessage(workspace.corpusExport.filename) : 'Export your corpus as a ZIP file to your computer.';
    status.classList.toggle('saved', saved); label.textContent = saved ? 'Corpus exported' : 'Export Corpus';
    onStateChange();
  }
  button.addEventListener('click', () => {
    if (button.disabled) return;
    return run(async () => {
      beforeExport();
      if ((await listPendingCaptures()).length) {
        onPendingCaptures(); status.textContent = 'Captured pages are waiting to be processed. Save your corpus after recovery finishes.'; return;
      }
      await flush();
      const id = getProjectId(), workspace = await store.loadWorkspace(id), project = getProject();
      const collections = await readCollections(), fingerprint = await corpusFingerprint(workspace, project, collections);
      // A second window may already have exported this snapshot.
      if (matchesReceipt(workspace, fingerprint, project)) { await refresh(workspace); return; }
      if (isResetting()) return;
      const exportedAt = new Date().toISOString();
      const view = prepareCorpusExportView({ workspace, project, collections, version, exportedAt }, corpusStorageReaders(store, id));
      const controller = new AbortController(), signal = controller.signal;
      onController(controller);
      workspaceStatus.textContent = 'Preparing ZIP from saved pages… Your project remains saved if export fails.';
      try {
        onInvalidate();
        label.textContent = 'Saving corpus…'; status.textContent = 'Preparing your corpus ZIP…';
        const archive = await build(view, { signal });
        if (isResetting() || signal.aborted) return;
        archiveURL = urlAPI.createObjectURL(archive);
        const link = root.createElement('a'); link.href = archiveURL; link.download = corpusExportFilename(project);
        root.body.append(link); link.click(); link.remove();
        const receipt = { fingerprint, filename: link.download, exportedAt };
        await store.saveCorpusExport(id, receipt);
        if (isResetting()) return;
        await flush();
        await refresh({ ...(await store.loadWorkspace(id)), corpusExport: receipt });
        workspaceStatus.textContent = 'Corpus ZIP sent to your browser. Your project is still saved in this browser.';
      } catch (error) {
        if (!isResetting()) { label.textContent = 'Export Corpus'; status.textContent = `Could not export corpus: ${error.message}. Please try again.`; }
        throw error;
      } finally { onController(null); }
    });
  });
  return { isSaved: () => saved, invalidate, refresh, revoke };
}
