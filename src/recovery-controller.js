import { filenameFor, parseURLs } from './core.js';
import { fileLimit } from './settings.js';
import { recoveryOutcome, preserveRecoveryInclusion } from './recovery-feedback.js';
import { capturedPageOutcome } from './operation-feedback.js';

// Picker/drop imports and captured pages use the same document locks and queue
// as network batches; recovery retains priority before the next extraction.
export function createRecoveryController(
  session,
  {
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
  },
) {
  // Picker selections and dropped Files share validation, locking and feedback.
  async function importRecoveryFile(target, file) {
    if (!target || !file || session.resetting || target.projectId !== session.projectId) return;
    session.recoveryFeedback?.begin();
    let started = false;
    await documentWork(
      target.url,
      async () => {
        started = true;
        try {
          const settings = await readSettings(ext.storage.local);
          ui['saved-status'].textContent = '';
          documentImportMessage(
            target.url,
            `Importing file… Reading and extracting text may take up to ${settings.extractionSeconds} seconds.`,
          );
          await flushWrites();
          const { bytes, format } = await readImportedDocument(file, fileLimit(settings));
          const entry = await storeCapture({
            ...target,
            settings,
            bytes,
            contentType: format.mime,
            source: 'local-file',
            capturedAt: new Date().toISOString(),
          });
          if (session.resetting) return;
          const outcome = recoveryOutcome(entry, format.label);
          documentImportMessage(target.url, outcome.message, outcome.tone);
          session.recoveryFeedback?.show({ url: target.url, tone: outcome.tone });
        } catch (error) {
          if (session.resetting) return;
          documentImportMessage(target.url, `File not imported: ${error.message}`, 'error');
          session.recoveryFeedback?.show({ url: target.url, tone: 'error' });
        }
      },
      { wait: true },
    );
    if (!started && !session.resetting)
      documentImportMessage(
        target.url,
        'File not imported: another operation is running. Choose the file again when it finishes.',
        'warning',
      );
  }
  async function storeCapture({
    url,
    finalURL,
    bytes,
    contentType,
    source,
    capturedAt,
    captureId,
    settings,
  }) {
    const captureOptions = (await storage.loadWorkspace(session.projectId)).draft;
    const index = await storage.allocateFileIndex(session.projectId),
      filename = filenameFor(url, contentType, index);
    const active = new AbortController();
    operationControllers.add(active);
    try {
      const extraction = await extractionQueue.run(
        async () => {
          active.signal.throwIfAborted();
          return extractCapturedDocument(bytes, contentType, {
            settings,
            extractor: captureOptions.extractor,
            sourceURL: finalURL,
            signal: active.signal,
          });
        },
        { priority: true },
      );
      if (session.resetting) return;
      const previous =
        source === 'local-file'
          ? (await storage.readDownloadTarget(session.projectId, url)).entry?.doc?.extraction
          : null;
      const checkedExtraction = await checkLanguage(
        preserveRecoveryInclusion(extraction, previous),
        getProject().language || 'none',
        { strategy: captureOptions.languageDetector || 'franc' },
      );
      const doc = {
        url,
        filename,
        textFilename: filename.replace(/^pages\//, 'corpus/').replace(/\.[^.]+$/, '.txt'),
        extraction: checkedExtraction,
        captureId,
        source,
        capturedAt,
      };
      const record = {
        url,
        finalURL,
        outcome: 'captured',
        source,
        capturedAt,
        captureId,
        filename,
        contentType,
        bytes: bytes.length,
      };
      if (!session.state.batch.startedAt) {
        const startedAt = new Date().toISOString();
        await storage.saveBatch(session.projectId, { startedAt }, await readCollections());
        session.state.batch.startedAt = startedAt;
      }
      const saved = await storage.saveDocument(session.projectId, record, doc, bytes, {
        addToURLList: source !== 'local-file',
      });
      remember(saved, { feedback: source !== 'local-file' });
      return saved;
    } finally {
      operationControllers.delete(active);
    }
  }
  async function importSavedPages() {
    if (!session.ready || session.resetting) return;
    const signal = ++session.captureSignal;
    if (session.portableBusy || session.running || session.importing) {
      session.capturesPending = true;
      return;
    }
    session.importing = true;
    session.capturesPending = false;
    updateControls();
    try {
      const pending = await listSavedPages();
      if (!pending.length) return;
      ui['saved-status'].textContent = 'Captured page received. Recovery is queued for processing…';
      let count = 0;
      for (const item of pending) {
        if (session.resetting) return;
        const latest = await storage.loadWorkspace(session.projectId);
        const previous =
          latest.entries.find((entry) => entry.url === item.url) ||
          latest.entries.find(
            (entry) => parseURLs(entry.record.finalURL || '').urls[0] === item.url,
          );
        const url = previous?.url || item.url;
        if (session.previewURL === url && session.textReview?.isDirty()) {
          session.capturesPending = true;
          ui['saved-status'].textContent =
            'Captured page is waiting until you finish reviewing its unsaved text edits.';
          continue;
        }
        const processed = await documentWork(
          url,
          async () => {
            const page = await readSavedPage(item.url);
            if (!page || page.id !== item.id) return;
            const current = (await storage.readDownloadTarget(session.projectId, url)).entry;
            if (current?.doc?.captureId === page.id || current?.doc?.editRevision > 0) {
              await removeSavedPage(page);
              return;
            }
            ui['saved-status'].textContent = 'Processing captured page…';
            const settings = await readSettings(ext.storage.local);
            const bytes =
              page.kind === 'pdf'
                ? await readPDFFile(page.blob, fileLimit(settings))
                : new TextEncoder().encode(page.html);
            const entry = await storeCapture({
              settings,
              url,
              finalURL: page.finalURL || page.url,
              bytes,
              contentType: page.kind === 'pdf' ? 'application/pdf' : 'text/html; charset=utf-8',
              source: page.source || 'browser-tab',
              capturedAt: page.capturedAt,
              captureId: page.id,
            });
            if (session.resetting) return;
            // Publish this committed capture before waiting on another capture
            // or the unrelated network batch. Resolved issues keep their label.
            if (!flushResolutions({ duringImport: true, onlyURL: url })) {
              const outcome = capturedPageOutcome(entry);
              documentImportMessage(url, outcome.message, outcome.tone);
              session.recoveryFeedback?.show({ url, tone: outcome.tone });
            }
            // Another workspace can own the capture lock. Deliver this committed
            // outcome there too, without replaying it on later metadata refreshes.
            await notifyWorkspace({
              captureFeedback: {
                url,
                captureId: entry.doc.captureId,
                filename: entry.doc.filename,
                editRevision: entry.doc.editRevision || 0,
                checkedAt: entry.doc.extraction.languageCheck?.checkedAt,
                message: session.documentImportStatus.message,
                tone: session.documentImportStatus.tone,
              },
            });
            await removeSavedPage(page);
            count++;
          },
          { wait: true },
        );
        if (!processed && !session.resetting)
          ui['saved-status'].textContent =
            'Captured page could not be processed. It remains saved for another attempt.';
      }
      if (count && !session.resetting)
        ui['saved-status'].textContent =
          `${count} saved page${count === 1 ? '' : 's'} added to the review list. Review the text before saving your corpus.`;
    } catch (error) {
      report(error);
    } finally {
      session.importing = false;
      if (!session.resetting) {
        updateControls();
        await notifyWorkspace();
        refreshActivity();
        flushResolutions();
        if (session.captureSignal !== signal) queueMicrotask(importSavedPages);
      }
    }
  }

  return { importRecoveryFile, importSavedPages };
}
