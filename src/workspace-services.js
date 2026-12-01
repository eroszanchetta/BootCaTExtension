import { initURLListUI } from './url-list-ui.js';
import { initExportReveal } from './export-reveal.js';
import { createManualIndicator } from './manual-intervention.js';
import { initRecoveryFeedback } from './recovery-feedback.js';
import { initDownloadFeedbackUI } from './download-feedback-ui.js';
import { initEngineDefaultUI } from './engine-default-ui.js';
import { initPortableUI } from './portable-ui.js';
import { initTextReview } from './text-review.js';
import { initCorpusExportUI } from './corpus-export-ui.js';
import { confirmAction } from './dialogs.js';
import {
  initWorkspaceSections,
  openWorkspaceSection,
  setProjectSectionState,
} from './workspace-sections.js';
import {
  extractDownloadedDocument,
  extractCapturedDocument,
  extractionContentType,
} from './binary-extraction.js';
import { initProjectUI } from './project-ui.js';
import { listSavedPages, readSavedPage, removeSavedPage } from './page-store.js';
import * as storage from './project-store.js';
import { getExtensionAPI } from './extension-api.js';
import { fetchFile } from './core.js';
import { initVersionBadge } from './version.js';
import { initSearchUI, readCollections } from './search-ui.js';
import { initSeedsUI } from './seeds-ui.js';
import { initProjectTabsUI } from './project-tabs-ui.js';

export const workspaceServices = {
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
};
