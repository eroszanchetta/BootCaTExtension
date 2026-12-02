import { createUIEffects } from './ui-effects.js';
import { DOWNLOAD_FEEDBACK_KEY, downloadSummary, feedbackAppearance } from './download-feedback.js';
import { getExtensionAPI } from './extension-api.js';
export function initDownloadFeedbackUI({
  getProjectId,
  getCorpusState = () => null,
  getDownloadView = () => null,
  onExport,
  onCurrentURL,
  onPause,
  onResume,
}) {
  const ext = getExtensionAPI(),
    el = (id) => document.getElementById(id);
  const strip = el('download-feedback-strip'),
    summary = el('download-feedback-summary');
  const floating = el('download-floating-controls'),
    count = el('header-download-count'),
    url = el('header-download-url');
  const pause = el('floating-pause'),
    resume = el('floating-resume'),
    exportLink = el('download-feedback-export');
  const details = el('download-run-details');
  const link = el('download-feedback-link');
  const receipt = el('download-completion-summary'),
    dismiss = el('dismiss-download-feedback');
  const effects = createUIEffects();
  let current = null,
    destroyed = false,
    changed = false,
    checkingResume = false;
  function render(value) {
    if (destroyed) return;
    current = value?.projectId === getProjectId() ? value : null;
    const look = feedbackAppearance(current);
    document.title = look.tabTitle;
    strip.hidden = !current || !!current.acknowledged;
    strip.setAttribute('data-state', look.tone);
    const view = getDownloadView();
    const running = current?.state === 'running';
    const starting = view?.active && current?.state === 'stopped';
    const paused = current?.state === 'stopped' && !starting;
    const compact = running || paused;
    const activeURL = running ? view?.localURL || current.currentURL || '' : '';
    onCurrentURL?.(activeURL);
    floating.hidden = !compact && !view?.total && !view?.hasHistory;
    const downloaded = view?.downloaded ?? current?.usable ?? 0;
    const total = view?.total ?? current?.total ?? 0;
    const progress = el('header-download-progress');
    progress.max = Math.max(1, total);
    progress.value = downloaded;
    progress.hidden = !running || !total;
    const label = `${downloaded}/${total}`;
    count.textContent = current || view ? (running ? `Downloading ${label}` : label) : '';
    count.setAttribute('aria-label', label + ' URLs downloaded');
    url.textContent = url.title = activeURL;
    pause.hidden = !running;
    pause.disabled = current?.phase === 'stopping' || !view?.canPause(current?.runId);
    pause.setAttribute(
      'aria-label',
      current?.phase === 'stopping' ? 'Pausing build' : 'Pause build',
    );
    pause.title = pause.getAttribute('aria-label');
    resume.hidden = !paused || !view?.canResume;
    resume.disabled = resume.hidden || checkingResume;
    el('download-feedback-content').hidden = running;
    summary.textContent = current ? downloadSummary(current) : '';
    if (paused) summary.textContent = 'Build paused.';
    if (current?.state === 'finished' && current.remainingIssues > 0) {
      const { remainingIssues } = current;
      summary.textContent = `Finished with issues. ${remainingIssues} document${remainingIssues === 1 ? '' : 's'} need${remainingIssues === 1 ? 's' : ''} attention.`;
    }
    const corpus = current?.state === 'finished' ? getCorpusState() : null;
    const exportReady = !!corpus?.available && (corpus.exportReady ?? true) && !corpus.exportSaved;
    if (corpus && look.tone === 'finished') {
      summary.textContent = !corpus.available
        ? 'No text available to export.'
        : corpus.exportSaved
          ? 'Your corpus download has started.'
          : exportReady
            ? 'Your corpus is ready to export.'
            : summary.textContent;
    }
    const clean = look.tone === 'finished' && !!corpus;
    link.textContent = clean && exportReady ? 'Go to export' : 'View Corpus Builder';
    link.href = clean && exportReady ? '#project-section' : '#review-section';
    link.hidden = running || (clean && (!corpus.available || corpus.exportSaved));
    exportLink.hidden = !exportReady || clean;
    dismiss.hidden = !current || running;
    receipt.hidden = !current || current.state === 'running';
    details.hidden = receipt.hidden;
    receipt.textContent = receipt.hidden
      ? ''
      : 'Original download: ' + downloadSummary({ ...current, remainingIssues: undefined });
  }
  effects.listen(pause, 'click', () => {
    if (!pause.disabled && current?.state === 'running') onPause?.(current.runId);
  });
  effects.listen(resume, 'click', async () => {
    if (checkingResume || resume.disabled || current?.state !== 'stopped' || !onResume) return;
    const { runId, projectId } = current;
    checkingResume = true;
    resume.disabled = true;
    try {
      const reply = await ext.runtime.sendMessage({ type: 'get-download-feedback' });
      const latest = reply?.feedback;
      if (
        !destroyed &&
        getProjectId() === projectId &&
        latest?.projectId === projectId &&
        latest.runId === runId &&
        latest.state === 'stopped' &&
        !latest.acknowledged &&
        current?.runId === runId &&
        getDownloadView()?.canResume
      )
        onResume();
    } catch {
      /* Leave the main Resume control available if the receipt cannot be checked. */
    } finally {
      checkingResume = false;
      render(current);
    }
  });
  effects.listen(exportLink, 'click', (event) => {
    if (onExport) {
      event.preventDefault();
      onExport();
    }
  });
  effects.listen(link, 'click', (event) => {
    if (link.getAttribute('href') === '#project-section' && onExport) {
      event.preventDefault();
      onExport();
    }
  });
  effects.listen(dismiss, 'click', async () => {
    if (!current || current.state === 'running') return;
    const runId = current.runId;
    dismiss.disabled = true;
    try {
      const reply = await ext.runtime.sendMessage({
        type: 'download-feedback-dismiss',
        projectId: getProjectId(),
        runId,
      });
      if (!reply?.ok) throw new Error(reply?.error || 'Could not dismiss feedback.');
      if (!destroyed && current?.runId === runId) {
        render(reply.feedback);
        document.querySelector('nav a[href="#review-section"]')?.focus({ preventScroll: true });
      }
    } catch (error) {
      if (!destroyed) summary.textContent = error.message;
    } finally {
      if (!destroyed) dismiss.disabled = false;
    }
  });
  const storageChanged = (changes, area) => {
    if (destroyed) return;
    if (area === 'local' && changes[DOWNLOAD_FEEDBACK_KEY]) {
      changed = true;
      render(changes[DOWNLOAD_FEEDBACK_KEY].newValue);
    }
  };
  ext.storage.onChanged.addListener(storageChanged);
  effects.own(() => ext.storage.onChanged.removeListener?.(storageChanged));
  ext.runtime
    .sendMessage({ type: 'get-download-feedback' })
    .then((reply) => {
      if (!changed && reply?.ok) render(reply.feedback);
    })
    .catch(() => {});
  return {
    refresh() {
      render(current);
    },
    destroy() {
      render(null);
      destroyed = true;
      effects.destroy();
      dismiss.disabled = false;
    },
  };
}
