// @ts-check
import { parseURLs, filenameFor } from './core.js';
import { fileLimit } from './settings.js';
import { hasLanguageWarning } from './language-detection.js';

// Own the batch loop and optional run receipt. Workspace owns the session,
// project/document locks and extraction queue shared with recovery.
export function createDownloadController(
  session,
  {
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
  },
) {
  let activeFeedback = null;
  /** @param {import('./contracts.js').DownloadFeedbackMessage['type']} type
   * @param {Partial<import('./contracts.js').DownloadFeedbackMessage>} patch */
  async function publishDownloadFeedback(type, patch = {}) {
    if (!activeFeedback || session.resetting) return;
    const { runId, total, visited, ownerTabId } = activeFeedback;
    const selected = session.entries.filter((entry) => visited.has(entry.url));
    const wasCancelled = (entry) =>
      entry.record.outcome === 'cancelled' ||
      (entry.record.processingIncomplete && !entry.doc?.editRevision);
    const cancelled = selected.filter(wasCancelled).length;
    const usable = selected.filter(
      (entry) => !wasCancelled(entry) && entry.doc?.extraction.status === 'ok',
    ).length;
    const failed = selected.length - usable - cancelled;
    const flagged = selected.filter(
      (entry) =>
        !wasCancelled(entry) &&
        entry.doc?.extraction.status === 'ok' &&
        hasLanguageWarning(entry.doc.extraction),
    ).length;
    const processed = visited.size;
    try {
      /** @type {import('./contracts.js').DownloadFeedbackMessage} */
      const message = {
        type,
        projectId: session.projectId,
        runId,
        ownerTabId,
        total,
        processed,
        usable,
        failed,
        cancelled,
        flagged,
        skipped: processed - selected.length,
        ...patch,
      };
      await ext.runtime?.sendMessage?.(message);
    } catch {
      /* Optional attention feedback never changes the download result. */
    }
  }
  async function start() {
    if (!session.ready || session.running || session.downloading || session.resetting) return;
    session.downloading = true;
    updateControls();
    let acquired = false;
    try {
      await coordinator.batch(async () => {
        const settings = await readSettings(ext.storage.local);
        acquired = true;
        await notifyWorkspace();
        refreshActivity();
        openWorkspaceSection('review-section', { scroll: true });
        await flushWrites();
        const parsed = parseURLs(ui.urls.value);
        if (parsed.errors.length || !parsed.urls.length) {
          ui.status.textContent = parsed.errors.join(' · ') || 'Please enter at least one URL.';
          return;
        }
        const saved = await storage.loadWorkspace(session.projectId);
        session.state.batch = saved.batch;
        const complete = new Set(
          saved.entries
            .filter(
              (entry) =>
                entry.doc &&
                ['downloaded', 'captured'].includes(entry.record.outcome) &&
                (entry.doc?.editRevision > 0 || !entry.record.processingIncomplete),
            )
            .map((entry) => entry.url),
        );
        const queueRevision = saved.deleteRevision?.value || 0,
          urls = parsed.urls.filter((url) => !complete.has(url)),
          extractor = saved.draft.extractor;
        if (!urls.length) {
          ui.status.textContent =
            'All listed pages are already saved. Add URLs to download more pages.';
          return;
        }
        session.stopping = false;
        ui.stop.disabled = false;
        const startedAt = session.state.batch.startedAt || new Date().toISOString();
        await storage.saveBatch(
          session.projectId,
          { startedAt, state: 'running', processed: 0, total: urls.length },
          await readCollections(),
        );
        session.metadataRevision++;
        session.state.batch = {
          ...session.state.batch,
          startedAt,
          state: 'running',
          total: urls.length,
          processed: 0,
        };
        ui.progress.max = urls.length;
        ui.progress.value = 0;
        let processed = 0;
        let owner;
        try {
          owner = await ext.tabs?.getCurrent?.();
        } catch {
          /* Optional ownership hint. */
        }
        activeFeedback = {
          runId: crypto.randomUUID(),
          ownerTabId: owner?.id,
          total: urls.length,
          visited: new Set(),
        };
        await publishDownloadFeedback('download-feedback-start');
        for (const url of urls) {
          if (session.stopping || session.resetting) break;
          const completed = await documentWork(
            url,
            async () => {
              if (session.stopping || session.resetting) return;
              const target = await storage.readDownloadTarget(session.projectId, url);
              if (
                target.deletedVersion > queueRevision ||
                (target.entry?.doc &&
                  ['downloaded', 'captured'].includes(target.entry.record.outcome) &&
                  (target.entry.doc.editRevision > 0 || !target.entry.record.processingIncomplete))
              ) {
                if (target.entry) remember(target.entry, { keepPreview: true });
                return;
              }
              ui.status.textContent = `Downloading ${processed + 1} of ${urls.length}…`;
              await publishDownloadFeedback('download-feedback-progress', { phase: 'downloading' });
              const active = (session.controller = new AbortController());
              let timedOut = false,
                downloaded = false;
              const timer = setTimeout(() => {
                timedOut = true;
                active.abort();
              }, settings.downloadSeconds * 1000);
              try {
                const response = await fetchFile(url, active.signal, fileLimit(settings));
                downloaded = true;
                clearTimeout(timer);
                if (session.resetting) return;
                const index = await storage.allocateFileIndex(session.projectId);
                const filename = filenameFor(
                  url,
                  extractionContentType(response.bytes, response.contentType),
                  index,
                );
                await publishDownloadFeedback('download-feedback-progress', {
                  phase: 'extracting',
                });
                const extraction = await extractionQueue.run(async () => {
                  if (session.resetting) return;
                  return extractDownloadedDocument(response.bytes, response.contentType, {
                    settings,
                    extractor,
                    sourceURL: response.finalURL || url,
                    signal: active.signal,
                  });
                });
                if (session.resetting) return;
                const record = {
                  url,
                  finalURL: response.finalURL,
                  outcome: 'downloaded',
                  httpStatus: response.status,
                  contentType: response.contentType,
                  bytes: response.bytes.length,
                  filename,
                  processingIncomplete: active.signal.aborted,
                  downloadedAt: new Date().toISOString(),
                };
                const checkedExtraction = await checkLanguage(
                  extraction,
                  getProject().language || 'none',
                  { strategy: saved.draft.languageDetector || 'franc' },
                );
                const doc = {
                  url,
                  filename,
                  textFilename: filename.replace(/^pages\//, 'corpus/').replace(/\.[^.]+$/, '.txt'),
                  extraction: checkedExtraction,
                };
                remember(
                  await storage.saveDocument(session.projectId, record, doc, response.bytes),
                );
              } catch (error) {
                if (session.resetting) return;
                if (downloaded || error.name === 'QuotaExceededError') throw error;
                const message = session.stopping
                  ? 'Stopped by user'
                  : timedOut
                    ? `Timed out after ${settings.downloadSeconds} seconds`
                    : error.message;
                remember(
                  await storage.saveFailure(
                    session.projectId,
                    {
                      url,
                      outcome: session.stopping ? 'cancelled' : 'error',
                      error: message,
                      ...(error.httpStatus ? { httpStatus: error.httpStatus } : {}),
                      ...(error.contentType ? { contentType: error.contentType } : {}),
                      ...(error.finalURL ? { finalURL: error.finalURL } : {}),
                      ...(error.code === 'DOWNLOAD_TOO_LARGE'
                        ? { errorCode: error.code, limitBytes: error.limitBytes }
                        : {}),
                    },
                    { advance: false },
                  ),
                );
              } finally {
                clearTimeout(timer);
                if (session.controller === active) session.controller = null;
              }
            },
            { wait: true, propagate: true },
          );
          if (session.resetting) return;
          activeFeedback.visited.add(url);
          processed++;
          ui.progress.value = processed;
          await storage.saveBatch(session.projectId, { processed });
          session.metadataRevision++;
          session.state.batch.processed = processed;
          await publishDownloadFeedback('download-feedback-progress', {
            phase: session.stopping ? 'stopping' : 'downloading',
          });
          if (!completed) {
            session.stopping = true;
            break;
          }
          if (!session.stopping) await new Promise((resolve) => setTimeout(resolve, 500));
        }
        if (!session.resetting) {
          await refreshMetadata();
          const message = completionMessage(session.stopping);
          await storage.saveBatch(session.projectId, {
            state: session.stopping ? 'stopped' : 'idle',
            processed,
            lastStatus: message,
          });
          session.metadataRevision++;
          session.state.batch.state = session.stopping ? 'stopped' : 'idle';
          ui.status.textContent = message;
          await publishDownloadFeedback('download-feedback-finish', {
            state: session.stopping ? 'stopped' : 'finished',
          });
        }
      });
      if (!acquired && !session.resetting)
        ui.status.textContent =
          'Another BootCaT window is already downloading or processing this project.';
    } catch (error) {
      report(error);
      await publishDownloadFeedback('download-feedback-finish', { state: 'interrupted' });
    } finally {
      activeFeedback = null;
      session.downloading = false;
      ui.stop.disabled = true;
      if (!session.resetting) {
        await notifyWorkspace();
        await refreshActivity();
        updateControls();
        session.searchUI?.flush();
        flushResolutions();
      }
    }
  }

  return { start, publish: publishDownloadFeedback };
}
