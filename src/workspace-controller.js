import { createUIEffects, revealTarget } from './ui-effects.js';
import { planDownloads } from './download-plan.js';
import { presentOperationFeedback, recoveredTextOutcome } from './operation-feedback.js';
import { needsAttention, resolutionMessage } from './document-assessment.js';
import { updateManualIndicator } from './manual-intervention.js';
import { bindImportFileDrop, guardFileDropNavigation } from './import-file-drop.js';
import { DEFAULT_SETTINGS, SETTINGS_KEY, readSettings } from './settings.js';
import { createProjectWork, createExtractionQueue } from './project-work.js';
import { checkLanguage } from './language-detection.js';
import { readPDFFile } from './pdf-recovery.js';
import { readImportedDocument } from './document-formats.js';
import { parseURLs, urlListWarning } from './core.js';
import { createDocumentRenderer } from './document-renderer.js';
import { createDownloadController } from './download-controller.js';
import { createRecoveryController } from './recovery-controller.js';

// Explicit browser boundaries allow the real controller to run in tests without
// source rewriting. Each instance owns one project session until page reload.
export function initWorkspace({
  root = document,
  view = window,
  browserNavigator = navigator,
  urlAPI = URL,
  clock = globalThis,
  services,
} = {}) {
  const document = root,
    window = view,
    navigator = browserNavigator,
    URL = urlAPI;
  const setTimeout = (fn, delay) => clock.setTimeout(fn, delay),
    clearTimeout = (id) => clock.clearTimeout(id);
  const {
    storage,
    getExtensionAPI,
    initVersionBadge,
    initURLListUI,
    initWorkspaceSections,
    openWorkspaceSection,
    setProjectSectionState,
    initProjectUI,
    initTextReview,
    initCorpusExportUI,
    initExportReveal,
    initSearchUI,
    initSeedsUI,
    initProjectTabsUI,
    initEngineDefaultUI,
    initDownloadFeedbackUI,
    initRecoveryFeedback,
    initPortableUI,
    createManualIndicator,
    extractDownloadedDocument,
    extractCapturedDocument,
    extractionContentType,
    fetchFile,
    readCollections,
    listSavedPages,
    readSavedPage,
    removeSavedPage,
    confirmAction,
  } = services;
  const session = {
    currentSettings: DEFAULT_SETTINGS,
    portableBusy: false,
    portableUI: undefined,
    ready: false,
    running: false,
    downloading: false,
    importing: false,
    stopping: false,
    rechecking: false,
    resetting: false,
    controller: null,
    projectId: undefined,
    state: undefined,
    entries: [],
    searchUI: undefined,
    seedsUI: undefined,
    projectTabsUI: undefined,
    previewURL: null,
    previewFilename: null,
    textReview: undefined,
    corpusExportUI: undefined,
    writes: Promise.resolve(),
    pendingWrites: 0,
    writeError: null,
    capturesPending: false,
    refreshing: false,
    pickingDocument: false,
    documentImportTarget: null,
    documentImportStatus: { url: null, message: '' },
    metadataRevision: 0,
    captureSignal: 0,
    remoteActivity: { batch: false, exclusive: false, documents: new Set() },
    activityTimer: undefined,
    activityRefreshing: false,
    metadataRefreshing: false,
    engineDefaultUI: undefined,
    downloadFeedbackUI: undefined,
    recoveryFeedback: undefined,
    removeFileDropGuard: undefined,
  };
  const workspaceSections = initWorkspaceSections();
  const ext = getExtensionAPI(),
    VERSION = initVersionBadge();
  const ui = Object.fromEntries(
    [
      'urls',
      'start',
      'stop',
      'export',
      'status',
      'progress',
      'results',
      'problem-results',
      'attention-section',
      'attention-count',
      'project-language',
      'recheck-language',
      'language-status',
      'corpus-status',
      'urls-warning',
      'saved-status',
      'engine',
      'import-document-picker',
      'document-import-status',
      'export-status',
    ].map((id) => [id, document.getElementById(id)]),
  );

  let lastURLRemoval;
  let cancelDocumentJump = () => {};
  const urlListEffects = createUIEffects({ clock });
  const urlList = initURLListUI?.({
    root: document,
    input: ui.urls,
    edit: editURLList,
    canEdit: () => !ui.urls.disabled && !session.importing && !hasDocumentWork(),
    canRemove: (url) => session.ready && !session.resetting && !isDocumentBusy(url),
    change: removeURL,
    undo: undoURLRemoval,
    showDocument: showURLDocument,
    report,
  });

  async function loadSettings() {
    session.currentSettings = await readSettings(ext.storage.local);
    warnURLs();
    updateLimitHints();
    session.seedsUI?.setMinimumSeeds?.(session.currentSettings.minimumSeeds);
    return session.currentSettings;
  }
  function updateLimitHints() {
    const hint = document.getElementById('download-limit-hint');
    hint.textContent = `Maximum file size: ${session.currentSettings.fileMiB} MiB.`;
  }

  const isCorpusExportSaved = () => !!session.corpusExportUI?.isSaved();

  const documentImportMessages = new Map(),
    pendingResolutions = new Map();
  const feedbackSender = crypto.randomUUID(),
    seenCaptureFeedback = new Set();
  let feedbackRevision = 0;
  const rows = new Map(),
    controls = new Map(),
    documentJobs = new Map(),
    inclusionJobs = new Set(),
    operationControllers = new Set();
  const coordinator = createProjectWork({
    locks: navigator.locks,
    getProjectId: () => session.projectId,
  });
  const extractionQueue = createExtractionQueue(navigator.locks);

  const isDocumentBusy = (url) =>
    session.portableBusy ||
    session.running ||
    session.remoteActivity.exclusive ||
    documentJobs.has(url) ||
    session.remoteActivity.documents.has(url);
  const isBatchActive = () => session.downloading || session.remoteActivity.batch;
  const hasDocumentWork = () => documentJobs.size > 0 || session.remoteActivity.documents.size > 0;

  ui.start.disabled = ui.export.disabled = true;

  const projectUI = initProjectUI({
    onRename: () => {
      invalidateArchive();
      session.seedsUI?.refreshLanguage?.();
    },
    onSaveProject: () => session.portableUI.save(),
    onOpenProject: () => session.portableUI.choose(),
    getBusy: () =>
      session.portableBusy ||
      session.running ||
      isBatchActive() ||
      session.importing ||
      hasDocumentWork() ||
      session.remoteActivity.exclusive,
    confirmReplacement: (options) => session.portableUI.confirmReplacement(options),
    onReset: () => {
      session.resetting = true;
      session.ready = false;
      session.stopping = true;
      clearTimeout(session.activityTimer);
      session.controller?.abort();
      for (const active of operationControllers) active.abort();
      session.seedsUI?.destroy();
      session.searchUI?.destroy();
      session.projectTabsUI?.destroy();
      session.engineDefaultUI?.destroy();
      session.downloadFeedbackUI?.destroy();
      session.recoveryFeedback?.destroy();
      exportReveal.destroy();
      workspaceSections?.destroy();
      session.removeFileDropGuard?.();
      documentImportMessages.clear();
      pendingResolutions.clear();
      session.running = session.downloading = session.importing = false;
      updateControls();
      invalidateArchive();
      urlListEffects.destroy();
      lastURLRemoval = undefined;
      ui.urls.value = '';
      urlList?.render([], undefined);
      clearPreview();
      document.getElementById('project-name').value = '';
      session.entries = [];
      session.state = null;
      session.documentImportTarget = null;
      ui['import-document-picker'].value = '';
      renderEntries();
      window.location.reload();
    },
  });
  session.textReview = initTextReview({
    root: document,
    confirm: confirmAction,
    run: (task, { url }) => documentWork(url, task),
    getSettings: () => readSettings(ext.storage.local),
    getDetectorStrategy: async () =>
      (await storage.loadWorkspace(session.projectId)).draft.languageDetector || 'franc',
    getProjectId: () => session.projectId,
    getLanguage: () => projectUI.snapshot()?.language || 'none',
    isRunning: (url) => isDocumentBusy(url),
    onSaved: (entry, { recovered = false } = {}) => {
      remember(entry, { keepPreview: true });
      if (recovered && needsAttention(entry)) {
        const outcome = recoveredTextOutcome(entry.doc.extraction);
        documentImportMessage(entry.url, outcome.message, outcome.tone);
        session.recoveryFeedback?.show({ url: entry.url, tone: 'warning' });
      }
    },
    onSelect: (doc) => {
      session.previewURL = doc?.url || null;
      session.previewFilename = doc?.filename || null;
      updatePreviewSelection();
    },
    onClosed: (url) => {
      rows.get(url)?.querySelector('.preview-button')?.focus();
      if (session.capturesPending && !session.resetting && !session.running) {
        session.capturesPending = false;
        queueMicrotask(importSavedPages);
      }
    },
  });

  const getProject = () => projectUI.snapshot();
  const { importRecoveryFile, importSavedPages } = createRecoveryController(session, {
    ui,
    ext,
    storage,
    extractionQueue,
    operationControllers,
    documentWork,
    remember,
    getProject,
    flushWrites,
    documentImportMessage,
    updateControls,
    notifyWorkspace,
    refreshActivity,
    flushResolutions,
    report,
    listSavedPages,
    readSavedPage,
    removeSavedPage,
    readSettings,
    readCollections,
    readPDFFile,
    readImportedDocument,
    extractCapturedDocument,
    checkLanguage,
    queueMicrotask,
  });
  const { renderRow, renderEntries, updatePreviewSelection } = createDocumentRenderer(session, {
    document,
    ui,
    rows,
    controls,
    documentImportMessages,
    documentWork,
    remember,
    updateControls,
    preview,
    documentImportMessage,
    importRecoveryFile,
    getProject,
    isDocumentBusy,
    confirmAction,
    deleteDocument,
    storage,
    createManualIndicator,
    updateManualIndicator,
    bindImportFileDrop,
    presentOperationFeedback,
  });
  const downloads = createDownloadController(session, {
    ui,
    ext,
    coordinator,
    extractionQueue,
    storage,
    readSettings,
    readCollections,
    notifyWorkspace,
    refreshActivity,
    updateControls,
    openWorkspaceSection,
    flushWrites,
    documentWork,
    remember,
    getProject,
    refreshMetadata,
    completionMessage,
    report,
    flushResolutions,
    fetchFile,
    extractDownloadedDocument,
    extractionContentType,
    checkLanguage,
    setTimeout,
    clearTimeout,
  });
  ui.start.addEventListener('click', downloads.start);

  window.addEventListener('beforeunload', (event) => {
    if (
      !session.resetting &&
      (session.portableBusy ||
        session.running ||
        session.downloading ||
        session.importing ||
        documentJobs.size ||
        session.seedsUI?.isBusy() ||
        session.pendingWrites ||
        session.textReview?.isDirty() ||
        projectUI.isSaving?.())
    ) {
      event.preventDefault();
      event.returnValue = '';
    }
  });
  function revokeArchive() {
    session.corpusExportUI?.revoke();
  }
  function invalidateArchive() {
    session.portableUI?.refresh?.();
    session.corpusExportUI?.invalidate();
  }
  async function refreshExportState(saved) {
    await session.corpusExportUI.refresh(saved);
  }
  function report(error) {
    if (session.resetting) return;
    const full = error?.name === 'QuotaExceededError' || /quota/i.test(error?.message || '');
    ui.status.textContent = full
      ? 'Browser storage is full. Completed pages remain saved. Export your corpus and free space before continuing.'
      : `Could not complete the operation: ${error.message}`;
  }
  function warnURLs() {
    const count = parseURLs(ui.urls.value).urls.length;
    document.getElementById('urls-counter').textContent =
      `${count.toLocaleString()} URL${count === 1 ? '' : 's'}`;
    ui['urls-warning'].textContent = urlListWarning(count, session.currentSettings.urlWarning);
  }
  function showURLDocument(url) {
    cancelDocumentJump();
    if (session.resetting || !rows.get(url)) return;
    openWorkspaceSection('review-section');
    const openList = (row) => {
      const panel = document.getElementById(
        row.parentNode.id === 'results' ? 'documents-section' : 'attention-section',
      );
      panel.hidden = false;
      panel.open = true;
    };
    openList(rows.get(url));
    cancelDocumentJump = urlListEffects.afterLayout(() => {
      const row = rows.get(url);
      if (!row?.isConnected || session.resetting || document.querySelector('dialog[open]')) return;
      openList(row);
      revealTarget(row, {
        scroll: { block: 'center', inline: 'nearest', behavior: 'instant' },
        belowHeader: true,
        root: document,
        viewport: window,
      });
      row.querySelector('.preview-button')?.focus({ preventScroll: true });
    });
  }
  function applyURLChange({ urls, removed }) {
    if (session.resetting) return;
    session.metadataRevision++;
    session.state.draft.urls = ui.urls.value = urls;
    const deleted = new Set(removed);
    for (const url of deleted) {
      forgetDocumentFeedback(url);
      rows.get(url)?.remove();
      rows.delete(url);
      controls.delete(url);
    }
    session.entries = session.entries.filter((entry) => !deleted.has(entry.url));
    if (deleted.has(session.previewURL)) clearPreview();
    invalidateArchive();
    updateCounts();
    warnURLs();
    updateControls();
  }
  async function deleteDocument(url) {
    await flushWrites();
    applyURLChange(await storage.removeDocument(session.projectId, url));
    lastURLRemoval = undefined;
    updateControls();
  }
  async function confirmURLRemoval(entries) {
    const saved = entries.filter((entry) => entry.doc);
    if (!saved.length) return new Map();
    const single = saved.length === 1;
    const downloaded = single && ['downloaded', 'captured'].includes(saved[0].record.outcome);
    const accepted = await confirmAction({
      title: single ? 'Remove URL and document?' : 'Remove URLs and documents?',
      message: single
        ? `This URL ${downloaded ? 'has already been downloaded' : 'has a saved document'}. Removing the URL will also delete the document from this project.`
        : `These URLs have ${saved.length} saved documents. Removing the URLs will also delete those documents from this project.`,
      confirmLabel: single ? 'Remove URL and document' : 'Remove URLs and documents',
      destructive: true,
    });
    return accepted ? new Map(saved.map((entry) => [entry.url, entry.doc.filename])) : null;
  }
  async function editURLList(expected, next) {
    let saved = false;
    await work(async () => {
      await flushWrites();
      const current = await storage.loadWorkspace(session.projectId);
      if (current.draft.urls !== expected)
        throw new Error('The URL list changed. Reopen Edit URLs and try again.');
      const kept = new Set(parseURLs(next).urls);
      const previouslyListed = new Set(parseURLs(expected).urls);
      const confirmed = await confirmURLRemoval(
        current.entries.filter((entry) => previouslyListed.has(entry.url) && !kept.has(entry.url)),
      );
      if (!confirmed || session.resetting) return;
      lastURLRemoval = undefined;
      applyURLChange(
        await storage.replaceProjectURLs(session.projectId, expected, next, confirmed),
      );
      saved = true;
    });
    return saved;
  }
  async function removeURL(url) {
    await documentWork(url, async () => {
      await flushWrites();
      const { draft, entries } = await storage.loadWorkspace(session.projectId);
      const lines = draft.urls.split(/\r?\n/);
      const urls = parseURLs(draft.urls).urls;
      const index = urls.indexOf(url);
      if (index < 0) return;
      const confirmed = await confirmURLRemoval(entries.filter((entry) => entry.url === url));
      if (!confirmed || session.resetting) return;
      const next = lines.filter((line) => parseURLs(line).urls[0] !== url).join('\n');
      const result = await storage.replaceProjectURLs(
        session.projectId,
        draft.urls,
        next,
        confirmed,
      );
      lastURLRemoval = confirmed.size
        ? undefined
        : { url, index, before: urls[index - 1], after: urls[index + 1] };
      applyURLChange(result);
    });
  }
  async function undoURLRemoval() {
    const removed = lastURLRemoval;
    if (!removed) return;
    await documentWork(removed.url, async () => {
      if (lastURLRemoval !== removed) return;
      await flushWrites();
      const { draft } = await storage.loadWorkspace(session.projectId);
      const urls = parseURLs(draft.urls).urls;
      if (!urls.includes(removed.url)) {
        const lines = draft.urls ? draft.urls.split(/\r?\n/) : [];
        const following = lines.findIndex(
          (line) => parseURLs(line).urls[0] === removed.after && removed.after,
        );
        const preceding = lines.findIndex(
          (line) => parseURLs(line).urls[0] === removed.before && removed.before,
        );
        const index =
          following >= 0
            ? following
            : preceding >= 0
              ? preceding + 1
              : Math.min(removed.index, lines.length);
        lines.splice(index, 0, removed.url);
        applyURLChange(
          await storage.replaceProjectURLs(session.projectId, draft.urls, lines.join('\n')),
        );
      }
      lastURLRemoval = undefined;
      updateControls();
    });
  }
  function revealAddedURLs(previous, next) {
    if (!session.ready) return;
    const existing = new Set(parseURLs(previous).urls);
    if (parseURLs(next).urls.some((url) => !existing.has(url)))
      openWorkspaceSection('urls-section');
  }
  function revealAddedDocument(previous, next) {
    if (session.ready && !previous?.doc && next.doc) openWorkspaceSection('review-section');
  }
  function queueDraft(patch, { appendURLs } = {}) {
    if (!session.ready || session.resetting) return session.writes;
    if (Object.hasOwn(patch, 'urls')) revealAddedURLs(session.state.draft.urls, patch.urls);
    invalidateArchive();
    Object.assign(session.state.draft, patch);
    session.pendingWrites++;
    if (Object.hasOwn(patch, 'urls')) updateControls();
    session.writes = session.writes
      .then(() => storage.saveDraft(session.projectId, patch, { appendURLs }))
      .then(
        (saved) => {
          session.writeError = null;
          if (
            appendURLs &&
            saved &&
            !session.resetting &&
            session.state.draft.urls === patch.urls
          ) {
            session.state.draft.urls = ui.urls.value = saved.urls;
            warnURLs();
            updateControls();
          }
        },
        (error) => {
          session.writeError = error;
          report(error);
        },
      )
      .finally(() => {
        session.pendingWrites--;
        renderExportGuidance();
        session.portableUI?.refresh?.();
      });
    return session.writes;
  }
  async function flushWrites() {
    await session.writes;
    if (session.writeError) throw session.writeError;
  }
  function downloadPlan() {
    return planDownloads(parseURLs(ui.urls.value).urls, session.entries);
  }
  function updateControls() {
    projectUI.refreshControls?.();
    if (session.portableUI?.isSaved?.()) document.getElementById('save-project').disabled = true;
    renderExportGuidance();

    const batch = isBatchActive(),
      exclusive = session.running || session.remoteActivity.exclusive || session.portableBusy;
    const idle = session.ready && !exclusive && !batch && !session.importing && !hasDocumentWork();
    const plan = idle ? downloadPlan() : null;
    const pending = plan?.pending.length || 0;
    const parsed = idle ? parseURLs(ui.urls.value) : null;
    ui.start.disabled = !idle || !pending || !!parsed?.errors.length;
    if (!inclusionJobs.size)
      document.getElementById('download-readiness').textContent = !idle
        ? ''
        : parsed.errors.length
          ? ''
          : pending
            ? ''
            : parsed.urls.length
              ? 'All listed URLs have been downloaded. Add more URLs to download additional documents.'
              : 'Add URLs in the URLs section to start building your corpus.';
    ui.export.disabled =
      !session.ready ||
      exclusive ||
      batch ||
      session.importing ||
      hasDocumentWork() ||
      isCorpusExportSaved() ||
      !session.entries.length;
    ui.urls.disabled = !session.ready || exclusive || batch;
    if (lastURLRemoval && parseURLs(ui.urls.value).urls.includes(lastURLRemoval.url))
      lastURLRemoval = undefined;
    urlList?.render(session.entries, lastURLRemoval?.url);
    ui['project-language'].disabled = !session.ready || exclusive || batch || hasDocumentWork();
    ui['recheck-language'].disabled =
      !session.ready ||
      exclusive ||
      batch ||
      hasDocumentWork() ||
      !session.entries.some((entry) => entry.doc?.extraction.status === 'ok');
    const startLabel =
      idle && plan.retryOnly
        ? 'Retry failed downloads'
        : !exclusive &&
            !batch &&
            session.ready &&
            ['running', 'stopped'].includes(session.state.batch.state) &&
            pending
          ? 'Resume downloads'
          : 'Download URLs';
    // The full label remains available in the workspace; the floating
    // controls use the same guarded actions.
    document.getElementById('download-start-label').textContent = startLabel;
    document.getElementById('download-resume-icon').hidden = startLabel !== 'Resume downloads';
    document.getElementById('download-stop-label').textContent = session.rechecking
      ? 'Stop recheck'
      : 'Pause';
    document.getElementById('download-pause-icon').hidden = session.rechecking;
    ui.stop.disabled = session.rechecking ? session.stopping : !downloads.canPause();
    if (session.downloadFeedbackUI?.refresh) session.downloadFeedbackUI.refresh();
    else renderDownloadProgress();
    session.textReview?.refreshControls();
    for (const [url, items] of controls) {
      const busy = !session.ready || isDocumentBusy(url);
      items.activity.textContent =
        busy && !inclusionJobs.has(url) ? 'Processing this document…' : '';
      items.trash.disabled = busy;
      if (items.importDocument) items.importDocument.disabled = busy;
      if (items.acceptLanguage) items.acceptLanguage.disabled = busy;
      if (items.checkbox) items.checkbox.disabled = busy || items.failed;
    }
    const activity = document.getElementById('download-activity');
    activity.textContent =
      session.remoteActivity.batch && !session.downloading
        ? 'Downloads are running in another BootCaT window. You can work on completed documents here.'
        : '';
  }
  function getDownloadView() {
    const { urls } = parseURLs(ui.urls.value);
    const plan = planDownloads(urls, session.entries);
    return {
      total: urls.length,
      hasHistory: !!session.state?.batch.startedAt,
      downloaded: urls.length - plan.pending.length,
      failed: plan.failed.length,
      active: isBatchActive(),
      localURL: downloads.currentURL(),
      canPause: downloads.canPause,
      canResume: !ui.start.disabled && plan.unfinished.length > 0,
    };
  }
  function renderDownloadProgress(remoteURL = '') {
    const { total, hasHistory, downloaded, failed, active, localURL } = getDownloadView();
    const count = document.getElementById('download-list-count');
    const label =
      total || hasHistory
        ? `${downloaded}/${total} downloaded${failed ? ` · ${failed} failed` : ''}`
        : '';
    if (count.textContent !== label) count.textContent = label;
    const url = document.getElementById('download-current-url');
    url.textContent = localURL || remoteURL;
    url.hidden = !url.textContent;
    ui.progress.max = Math.max(1, total);
    ui.progress.value = downloaded;
    ui.progress.hidden = !active || !total;
  }
  function updateCounts() {
    const problems = session.entries.filter(needsAttention).length;
    ui['attention-section'].hidden = !problems;
    if (!problems) ui['attention-section'].open = false;
    ui['attention-count'].textContent =
      `${problems.toLocaleString()} document${problems === 1 ? '' : 's'}`;
    const listed = session.entries.filter((entry) => !needsAttention(entry));
    document.getElementById('documents-count').textContent =
      `${listed.length.toLocaleString()} document${listed.length === 1 ? '' : 's'}`;
    const documents = session.entries.filter((entry) => entry.doc?.extraction.status === 'ok');
    const included = documents.filter((entry) => entry.doc.extraction.included);
    document.getElementById('included-count').textContent =
      `${included.length.toLocaleString()} included`;
    document.getElementById('build-counter').textContent =
      `${included.length.toLocaleString()} included`;
    ui['corpus-status'].textContent = included.length
      ? `${included.reduce((sum, entry) => sum + entry.doc.extraction.characters, 0).toLocaleString()} characters included.`
      : '';
    renderExportGuidance();
    if (!isBatchActive() && /^Finished\./.test(ui.status.textContent))
      ui.status.textContent = completionMessage(false);
  }
  function renderExportGuidance() {
    session.downloadFeedbackUI?.refresh?.();
    const banner = document.getElementById('export-guidance');
    const busy =
      !session.ready ||
      session.resetting ||
      session.running ||
      isBatchActive() ||
      session.importing ||
      hasDocumentWork() ||
      session.remoteActivity.exclusive ||
      session.portableBusy ||
      session.pendingWrites ||
      session.capturesPending ||
      session.writeError;
    if (busy) {
      // A brief inclusion save does not change the corpus's readiness until committed.
      const inclusionOnly =
        inclusionJobs.size &&
        session.ready &&
        !session.resetting &&
        !session.running &&
        !isBatchActive() &&
        !session.importing &&
        !session.remoteActivity.exclusive &&
        !session.portableBusy &&
        !session.pendingWrites &&
        !session.capturesPending &&
        !session.writeError &&
        [...documentJobs.keys(), ...session.remoteActivity.documents].every((url) =>
          inclusionJobs.has(url),
        );
      if (!inclusionOnly) banner.hidden = true;
      return;
    }
    const included = session.entries.filter(
      (entry) => !needsAttention(entry) && entry.doc.extraction.included,
    ).length;
    banner.hidden = !included || downloadPlan().unfinished.length > 0;
    if (banner.hidden) return;
    document.getElementById('export-guidance-title').textContent = isCorpusExportSaved()
      ? 'Your corpus download has started.'
      : 'Your corpus is ready to export.';
    document.getElementById('export-guidance-detail').textContent = isCorpusExportSaved()
      ? 'Check your browser’s downloads for the corpus ZIP file.'
      : `${included.toLocaleString()} document${included === 1 ? ' is' : 's are'} included.`;
    document.getElementById('export-guidance-issues').hidden =
      isCorpusExportSaved() || !session.entries.some(needsAttention);
    document.getElementById('go-to-export').hidden = isCorpusExportSaved();
  }
  const exportReveal = initExportReveal({
    root: document,
    canReveal: () =>
      !session.resetting &&
      !document.getElementById('export-guidance').hidden &&
      !ui.export.disabled,
    openSection: openWorkspaceSection,
  });
  function goToExport() {
    exportReveal.show();
  }
  document.getElementById('go-to-export').addEventListener('click', (event) => {
    event.preventDefault();
    goToExport();
  });

  function completionMessage(stopped) {
    return stopped ? 'Paused. You can resume downloads.' : 'Finished.';
  }
  function clearPreview() {
    session.textReview?.clear();
  }
  async function preview(doc) {
    await session.textReview.open(doc.url);
  }
  function documentImportMessage(url, message, tone = 'hint') {
    if (session.resetting) return;
    feedbackRevision++;
    // A new message replaces the previous operation's reveal action, including
    // one deferred behind an editor or native file picker.
    session.recoveryFeedback?.begin();
    pendingResolutions.delete(url);
    session.documentImportStatus = { url, message, tone };
    documentImportMessages.set(url, session.documentImportStatus);
    const banner = document.getElementById('document-import-feedback');
    banner.hidden = false;
    presentOperationFeedback(banner, session.documentImportStatus, ui['document-import-status']);
    // Keep the outcome available even if a dialog defers the row reveal.
    // Opening this disclosure does not scroll or change keyboard focus.
    openWorkspaceSection('review-section');
    const control = controls.get(url);
    if (control && !control.importFeedback) {
      const hint = document.createElement('p');
      hint.className = 'hint document-import-feedback';
      rows.get(url)?.children[1]?.append(hint);
      control.importFeedback = hint;
    }
    const feedback = control?.importFeedback;
    if (feedback) presentOperationFeedback(feedback, session.documentImportStatus);
  }
  function clearDocumentFeedback(urls) {
    const targets = urls || [...documentImportMessages.keys()];
    for (const url of targets) {
      documentImportMessages.delete(url);
      pendingResolutions.delete(url);
      const control = controls.get(url);
      control?.importFeedback?.remove();
      if (control) control.importFeedback = null;
    }
    if (!urls || targets.includes(session.documentImportStatus.url)) {
      session.documentImportStatus = { url: null, message: '' };
      const banner = document.getElementById('document-import-feedback');
      banner.hidden = true;
      banner.removeAttribute('data-state');
      ui['document-import-status'].textContent = '';
    }
  }
  function forgetDocumentFeedback(url) {
    clearDocumentFeedback([url]);
    session.recoveryFeedback?.forget(url);
  }
  function clearChangedDocumentFeedback(previous, entry) {
    if (
      previous &&
      (previous.doc?.filename !== entry.doc?.filename ||
        (previous.doc?.editRevision || 0) !== (entry.doc?.editRevision || 0) ||
        JSON.stringify(previous.doc?.extraction.languageCheck) !==
          JSON.stringify(entry.doc?.extraction.languageCheck) ||
        needsAttention(previous) !== needsAttention(entry))
    )
      forgetDocumentFeedback(entry.url);
  }
  ui['import-document-picker'].addEventListener('cancel', () => {
    session.pickingDocument = false;
    session.recoveryFeedback?.begin();
    if (session.documentImportTarget)
      documentImportMessage(session.documentImportTarget.url, 'File selection cancelled.');
    session.documentImportTarget = null;
  });
  ui['import-document-picker'].addEventListener('change', async () => {
    const target = session.documentImportTarget,
      file = ui['import-document-picker'].files?.[0];
    session.pickingDocument = false;
    try {
      await importRecoveryFile(target, file);
    } finally {
      if (session.documentImportTarget === target) {
        session.documentImportTarget = null;
        ui['import-document-picker'].value = '';
      }
    }
  });
  function remember(
    entry,
    { keepPreview = false, updateRow = true, feedback = true, resolution } = {},
  ) {
    session.metadataRevision++;
    const index = session.entries.findIndex((item) => item.url === entry.url);
    const previous = session.entries[index];
    clearChangedDocumentFeedback(previous, entry);
    if (needsAttention(entry)) {
      pendingResolutions.delete(entry.url);
    }
    if (feedback && previous && needsAttention(previous) && !needsAttention(entry)) {
      const message = resolution || resolutionMessage(previous, entry);
      pendingResolutions.set(entry.url, message);
    }
    revealAddedDocument(previous, entry);
    if (index < 0) session.entries.push(entry);
    else session.entries[index] = entry;
    session.entries.sort((a, b) => a.listPosition - b.listPosition);
    if (session.previewURL === entry.url && !keepPreview && !session.textReview?.isDirty())
      clearPreview();
    if (updateRow) renderRow(entry);
    else updateManualIndicator(controls.get(entry.url)?.manualIndicator, entry);
    invalidateArchive();
    updateCounts();
  }
  function flushResolutions({ duringImport = false, onlyURL } = {}) {
    if (
      session.resetting ||
      session.running ||
      (session.importing && !duringImport) ||
      !pendingResolutions.size
    )
      return false;
    const candidates = [...pendingResolutions].filter(([url]) => !onlyURL || url === onlyURL);
    const items = candidates.filter(([url]) => {
      const entry = session.entries.find((item) => item.url === url);
      return entry && !needsAttention(entry);
    });
    for (const [url] of candidates) pendingResolutions.delete(url);
    if (!items.length) return false;
    const [url, message] = items[0];
    const same = items.every(([, value]) => value === message);
    documentImportMessage(
      url,
      items.length === 1
        ? message
        : same
          ? `${message} (${items.length} documents)`
          : `${items.length} issues resolved`,
      'success',
    );
    session.recoveryFeedback?.show({ url, urls: items.map(([url]) => url), tone: 'success' });
    return true;
  }
  async function restore({ draft = true } = {}) {
    if (session.resetting) return;
    const saved = await storage.loadWorkspace(session.projectId);
    if (session.resetting) return;
    if (session.ready) {
      revealAddedURLs(session.state.draft.urls, saved.draft.urls);
      const previous = new Map(session.entries.map((entry) => [entry.url, entry]));
      for (const entry of saved.entries) {
        const old = previous.get(entry.url);
        revealAddedDocument(old, entry);
        clearChangedDocumentFeedback(old, entry);
        previous.delete(entry.url);
      }
      for (const url of previous.keys()) forgetDocumentFeedback(url);
    }
    revokeArchive();
    session.state = saved;
    session.entries = saved.entries;
    if (draft) {
      ui.urls.value = saved.draft.urls;
      if (saved.draft.engine) ui.engine.value = saved.draft.engine;
      session.seedsUI?.restore(saved.draft);
      session.engineDefaultUI?.refreshSelection();
    }
    renderEntries();
    const selected = session.entries.find((entry) => entry.url === session.previewURL)?.doc;
    if (session.previewURL && selected?.filename !== session.previewFilename) clearPreview();
    ui.status.textContent =
      session.state.batch.state === 'running'
        ? 'Saved project restored. An interrupted download can be resumed with Resume downloads. Completed pages will be skipped.'
        : session.state.batch.state === 'idle'
          ? ''
          : session.state.batch.state === 'stopped'
            ? completionMessage(true)
            : session.state.batch.lastStatus;
    await refreshExportState(saved);
    updateCounts();
    warnURLs();
    updateControls();
    session.projectTabsUI?.refresh();
    session.portableUI?.refresh?.();
  }
  async function notifyWorkspace({ captureFeedback } = {}) {
    if (session.resetting || !ext.storage.local?.set) return;
    try {
      await ext.storage.local.set({
        workspaceRevision: {
          projectId: session.projectId,
          revision: crypto.randomUUID(),
          sender: feedbackSender,
          ...(captureFeedback ? { captureFeedback } : {}),
        },
      });
    } catch {}
  }
  async function receiveCaptureFeedback(outcome) {
    if (
      !outcome?.captureId ||
      seenCaptureFeedback.has(outcome.captureId) ||
      !session.ready ||
      session.running ||
      session.resetting
    )
      return;
    if (!['success', 'warning'].includes(outcome.tone) || typeof outcome.message !== 'string')
      return;
    const revision = ++feedbackRevision;
    const { entry } = await storage.readDownloadTarget(session.projectId, outcome.url);
    if (
      session.resetting ||
      revision !== feedbackRevision ||
      !entry?.doc ||
      entry.doc.captureId !== outcome.captureId ||
      entry.doc.filename !== outcome.filename ||
      (entry.doc.editRevision || 0) !== outcome.editRevision ||
      entry.doc.extraction.languageCheck?.checkedAt !== outcome.checkedAt ||
      needsAttention(entry) !== (outcome.tone === 'warning')
    )
      return;
    seenCaptureFeedback.add(outcome.captureId);
    remember(entry, { keepPreview: true, feedback: false });
    documentImportMessage(entry.url, outcome.message, outcome.tone);
    session.recoveryFeedback?.show({ url: entry.url, tone: outcome.tone });
  }
  async function applyProjectOptionsFeedback() {
    const saved = await storage.loadWorkspace(session.projectId);
    if (session.resetting) return;
    for (const key of [
      'extractor',
      'minimumCharacters',
      'maximumCharacters',
      'optionsRevision',
      'languageDetector',
    ])
      session.state.draft[key] = saved.draft[key];
    for (const entry of saved.entries) remember(entry);
    flushResolutions();
    updateControls();
    await refreshActivity();
  }
  async function refreshMetadata() {
    if (!session.ready || session.resetting || session.metadataRefreshing) return;
    session.metadataRefreshing = true;
    const revision = session.metadataRevision;
    try {
      const saved = await storage.loadWorkspace(session.projectId);
      if (session.resetting || revision !== session.metadataRevision) return;
      let changed = false;
      const previous = new Map(session.entries.map((entry) => [entry.url, entry]));
      for (const entry of saved.entries) {
        revealAddedDocument(previous.get(entry.url), entry);
        if (JSON.stringify(previous.get(entry.url)) !== JSON.stringify(entry)) {
          clearChangedDocumentFeedback(previous.get(entry.url), entry);
          if (!inclusionJobs.has(entry.url)) renderRow(entry);
          changed = true;
        }
        previous.delete(entry.url);
      }
      for (const url of previous.keys()) {
        forgetDocumentFeedback(url);
        rows.get(url)?.remove();
        rows.delete(url);
        controls.delete(url);
        changed = true;
      }
      session.entries = saved.entries;
      session.state.batch = saved.batch;
      session.state.deleteRevision = saved.deleteRevision;
      if (!session.pendingWrites) {
        revealAddedURLs(session.state.draft.urls, saved.draft.urls);
        session.state.draft.urls = saved.draft.urls;
        ui.urls.value = saved.draft.urls;
        warnURLs();
      }
      if (changed) invalidateArchive();
      updateCounts();
      updateControls();
      session.portableUI?.refresh?.();
    } catch (error) {
      report(error);
    } finally {
      session.metadataRefreshing = false;
    }
  }
  async function refreshActivity() {
    if (!session.ready || session.resetting || session.activityRefreshing) return;
    session.activityRefreshing = true;
    clearTimeout(session.activityTimer);
    try {
      session.remoteActivity = await coordinator.activity();
      await refreshMetadata();
      updateControls();
    } catch (error) {
      report(error);
    } finally {
      session.activityRefreshing = false;
      if (
        !session.resetting &&
        (isBatchActive() || session.remoteActivity.exclusive || hasDocumentWork())
      ) {
        session.activityTimer = setTimeout(refreshActivity, 1000);
        session.activityTimer?.unref?.();
      }
    }
  }
  async function documentWork(
    url,
    task,
    { wait = false, propagate = false, inclusion = false, signal } = {},
  ) {
    if (!session.ready || session.resetting || session.running || (!wait && isDocumentBusy(url)))
      return false;
    if (inclusion) inclusionJobs.add(url);
    documentJobs.set(url, (documentJobs.get(url) || 0) + 1);
    updateControls();
    let executed = false,
      succeeded = false;
    try {
      await coordinator.document(
        url,
        async () => {
          if (session.resetting || !session.ready) return;
          executed = true;
          await notifyWorkspace();
          await task();
          succeeded = true;
        },
        { wait, signal },
      );
      if (!executed && !session.resetting && !signal?.aborted)
        ui['saved-status'].textContent =
          'This document is being processed in another BootCaT window. Please try again when it finishes.';
    } catch (error) {
      if (signal?.aborted && error === signal.reason) return false;
      if (propagate) throw error;
      report(error);
    } finally {
      const remaining = (documentJobs.get(url) || 1) - 1;
      if (remaining) documentJobs.set(url, remaining);
      else documentJobs.delete(url);
      if (inclusion) {
        // Clear our released lock from the activity snapshot before unfreezing feedback.
        try {
          session.remoteActivity = await coordinator.activity();
        } catch (error) {
          report(error);
        }
        inclusionJobs.delete(url);
      }
      if (!session.resetting) {
        updateControls();
        await notifyWorkspace();
        refreshActivity();
        flushResolutions();
      }
    }
    return executed && succeeded;
  }
  async function work(task) {
    if (
      !session.ready ||
      session.running ||
      isBatchActive() ||
      session.importing ||
      hasDocumentWork() ||
      session.resetting
    )
      return false;
    session.running = true;
    updateControls();
    let executed = false;
    try {
      await coordinator.exclusive(async () => {
        if (session.resetting || !session.ready) return;
        executed = true;
        await notifyWorkspace();
        await task();
      });
      if (!executed && !session.resetting)
        ui.status.textContent =
          'Another BootCaT window is processing this project. Return here when it finishes.';
    } catch (error) {
      report(error);
    } finally {
      session.controller = null;
      session.running = false;
      if (!session.resetting) {
        updateControls();
        session.searchUI?.flush();
        await notifyWorkspace();
        refreshActivity();
        flushResolutions();
      }
    }
    if (session.capturesPending && !session.resetting) {
      session.capturesPending = false;
      queueMicrotask(importSavedPages);
    }
    return executed;
  }
  ui.stop.addEventListener('click', () => {
    if (!session.rechecking) {
      downloads.pause();
      return;
    }
    session.stopping = true;
    updateControls();
    ui['language-status'].textContent = 'Stopping recheck…';
  });
  ui['project-language'].addEventListener('change', () =>
    work(async () => {
      const value = ui['project-language'].value;
      await projectUI.setLanguage(value);
      invalidateArchive();
      ui['language-status'].textContent =
        'Language setting saved. Click Recheck saved texts to apply it to existing documents. Manual overrides and exclusions are preserved.';
    }),
  );
  ui['recheck-language'].addEventListener('click', () =>
    work(async () => {
      pendingResolutions.clear();
      feedbackRevision++;
      session.recoveryFeedback?.begin({ clearHighlights: true });
      clearDocumentFeedback();
      await flushWrites();
      const target = projectUI.snapshot().language || 'none';
      const saved = await storage.loadWorkspace(session.projectId),
        documents = saved.entries.filter((entry) => entry.doc?.extraction.status === 'ok');
      session.stopping = false;
      session.rechecking = true;
      updateControls();
      let checked = 0;
      try {
        for (const entry of documents) {
          if (session.resetting || session.stopping) break;
          const blob = await storage.readText(session.projectId, entry.url);
          const result = await checkLanguage(
            { ...entry.doc.extraction, text: blob ? await blob.text() : '' },
            target,
            { strategy: saved.draft.languageDetector || 'franc' },
          );
          if (session.resetting) return;
          remember(
            await storage.saveLanguageCheck(
              session.projectId,
              entry.url,
              entry.doc.filename,
              result.languageCheck,
              result.included,
              { manualRecheck: true },
            ),
          );
          checked++;
          ui['language-status'].textContent =
            `Rechecked ${checked} of ${documents.length} saved texts…`;
          await new Promise((resolve) => setTimeout(resolve, 0));
        }
        ui['language-status'].textContent =
          `${session.stopping ? 'Stopped. ' : ''}${checked} of ${documents.length} saved texts rechecked. No documents were downloaded again.`;
      } finally {
        session.rechecking = false;
        updateControls();
      }
    }),
  );
  for (const [id, key, type] of [
    ['urls', 'urls', 'input'],
    ['engine', 'engine', 'change'],
  ]) {
    ui[id].addEventListener(type, () => {
      queueDraft({ [key]: ui[id].value });
      if (id === 'urls') warnURLs();
    });
  }
  ext.storage.onChanged.addListener(async (changes, area) => {
    if (area !== 'local' || session.resetting) return;
    if (changes[SETTINGS_KEY]) loadSettings().catch(report);
    if (changes.captureRevision) importSavedPages();
    const update = changes.workspaceRevision?.newValue;
    if (update?.projectId && update.projectId === session.projectId) {
      if (update.captureFeedback && update.sender !== feedbackSender)
        await receiveCaptureFeedback(update.captureFeedback).catch(report);
      if (update.reason === 'corpus-options') applyProjectOptionsFeedback().catch(report);
      else refreshActivity();
    }
  });
  window.addEventListener('focus', async () => {
    if (
      !session.ready ||
      session.running ||
      session.seedsUI?.isBusy() ||
      session.pickingDocument ||
      session.pendingWrites ||
      session.refreshing ||
      session.resetting
    )
      return;
    session.refreshing = true;
    try {
      if (session.downloading || session.textReview?.isOpen() || hasDocumentWork())
        await refreshActivity();
      else {
        await restore();
        await refreshActivity();
      }
      await importSavedPages();
    } catch (error) {
      report(error);
    } finally {
      session.refreshing = false;
    }
  });

  session.corpusExportUI = initCorpusExportUI({
    root: document,
    urlAPI: URL,
    store: storage,
    getProject: () => projectUI.snapshot(),
    getProjectId: () => session.projectId,
    readCollections,
    listPendingCaptures: listSavedPages,
    run: work,
    flush: flushWrites,
    beforeExport: () => openWorkspaceSection('project-section', { scroll: true }),
    onPendingCaptures: () => {
      session.capturesPending = true;
    },
    isResetting: () => session.resetting,
    onController: (value) => {
      session.controller = value;
    },
    onStateChange: updateControls,
    onInvalidate: invalidateArchive,
    version: VERSION,
  });

  session.portableUI = initPortableUI({
    getProject: () => projectUI.snapshot(),
    isBusy: () =>
      (!session.ready && !!projectUI.snapshot()) ||
      session.running ||
      isBatchActive() ||
      session.importing ||
      hasDocumentWork() ||
      session.remoteActivity.exclusive ||
      session.seedsUI?.isBusy(),
    isDirty: () => session.textReview?.isDirty(),
    flush: flushWrites,
    exclusive: (task) => coordinator.exclusive(task),
    onBusy: (value) => {
      session.portableBusy = value;
      updateControls();
      if (!value && session.capturesPending) queueMicrotask(importSavedPages);
    },
    version: VERSION,
    onStateChange: updateControls,
  });

  const startup = (async () => {
    try {
      await projectUI.ready;
      session.projectId = projectUI.snapshot()?.id;
      if (!session.projectId) {
        setProjectSectionState(false);
        ui.export.disabled = true;
        for (const id of ['seeds-section', 'search-section', 'urls-section', 'review-section']) {
          for (const control of document
            .getElementById(id)
            .querySelectorAll('button, input, select, textarea'))
            control.disabled = true;
        }
        ui.status.textContent =
          'No active project. Create a project to download and extract documents.';
        document.getElementById('collection-status').textContent = 'No active project.';
        document.getElementById('project-tab-count').textContent = 'No active project.';
        return;
      }
      await storage.ensureStoredProject(session.projectId);
      await storage.includeSavedCapturesInURLList(session.projectId);
      await restore();
      await loadSettings();
      session.ready = true;
      session.searchUI = initSearchUI({
        onCollectionsChange: invalidateArchive,
        isRunning: () => session.running || session.downloading,
        seenCollectionIds: session.state.draft.seenCollections,
        getProjectId: () => session.projectId,
        onChange: (patch, additions) => {
          queueDraft(patch, { appendURLs: additions });
          warnURLs();
        },
      });
      if (session.state.draft.engine) ui.engine.value = session.state.draft.engine;
      session.seedsUI = initSeedsUI({
        minimumSeeds: session.currentSettings.minimumSeeds,
        draft: session.state.draft,
        onChange: queueDraft,
        getLanguage: () => projectUI.snapshot()?.language || 'none',
        getProjectId: () => session.projectId,
        onOpeningChange: (value) => session.projectTabsUI?.setOpening(value),
      });
      session.removeFileDropGuard = guardFileDropNavigation({
        root: window,
        onOutsideDrop: (event) => {
          if (session.resetting) return;
          session.recoveryFeedback?.begin();
          const banner = document.getElementById('document-import-feedback');
          banner.hidden = false;
          banner.setAttribute('data-state', 'warning');
          ui['document-import-status'].textContent = event.target?.closest?.(
            '.import-document-button',
          )
            ? 'Wait for this document to finish processing.'
            : 'Drop the file on an Import downloaded file button.';
        },
      });
      session.recoveryFeedback = initRecoveryFeedback({
        getRow: (url) => rows.get(url),
        onAcknowledged: ({ url, urls }) => clearDocumentFeedback(urls || [url]),
        isBlocked: () =>
          session.resetting || session.pickingDocument || !!document.querySelector('dialog[open]'),
      });
      session.downloadFeedbackUI = initDownloadFeedbackUI({
        getProjectId: () => session.projectId,
        onExport: goToExport,
        getDownloadView,
        onCurrentURL: renderDownloadProgress,
        onPause: downloads.pause,
        onResume: downloads.start,
        getCorpusState: () => ({
          included: session.entries.filter(
            (entry) => !needsAttention(entry) && entry.doc.extraction.included,
          ).length,
          exportSaved: isCorpusExportSaved(),
          exportReady: !ui.export.disabled && !downloadPlan().unfinished.length,
        }),
      });
      session.engineDefaultUI = initEngineDefaultUI({ getProjectId: () => session.projectId });
      session.projectTabsUI = initProjectTabsUI({
        getProjectId: () => session.projectId,
        onState: (value) => session.seedsUI?.updateTabState(value),
      });
      updateControls();
      await refreshActivity();
      await importSavedPages();
    } catch (error) {
      report(error);
    }
  })();

  function reviewCollectedURLs() {
    openWorkspaceSection('review-section');
    openWorkspaceSection('urls-section', { scroll: true });
  }
  ext.runtime?.onMessage?.addListener((message, sender) => {
    if (sender.id === ext.runtime.id && message.type === 'bootcat-review-urls')
      ext.tabs
        .getCurrent()
        .then((tab) => {
          if (tab?.id === message.tabId) reviewCollectedURLs();
        })
        .catch(() => {});
  });
  if (globalThis.location?.hash === '#urls-section')
    projectUI.ready.then(() => requestAnimationFrame(reviewCollectedURLs));

  return {
    ready: startup,
    snapshot: () =>
      structuredClone({
        entries: session.entries,
        ready: session.ready,
        running: session.running,
        downloading: session.downloading,
        importing: session.importing,
        jobs: documentJobs.size,
        pendingWrites: session.pendingWrites,
        state: session.state,
      }),
  };
}
