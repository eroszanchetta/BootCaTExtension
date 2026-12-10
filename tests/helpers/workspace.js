import { initWorkspace } from '../../src/workspace-controller.js';
import { presentOperationFeedback, recoveredTextOutcome } from '../../src/operation-feedback.js';
import { initExportReveal } from '../../src/export-reveal.js';
import { initCorpusExportUI } from '../../src/corpus-export-ui.js';
import { documentReviewMessages, resolutionMessage } from '../../src/document-assessment.js';
import { hasDocumentWarning, hasLengthWarning, lengthMessage } from '../../src/corpus-options.js';
import { updateManualIndicator } from '../../src/manual-intervention.js';
import { bindImportFileDrop, guardFileDropNavigation } from '../../src/import-file-drop.js';
import { recoveryOutcome } from '../../src/recovery-feedback.js';
import { DEFAULT_SETTINGS, SETTINGS_KEY, readSettings, fileLimit } from '../../src/settings.js';
import { createProjectWork, createExtractionQueue } from '../../src/project-work.js';
import { initURLListUI } from '../../src/url-list-ui.js';
import { initTextReview } from '../../src/text-review.js';
import {
  checkLanguage,
  hasLanguageWarning,
  languageMessage,
} from '../../src/language-detection.js';
import * as storage from '../../src/project-store.js';
import * as pages from '../../src/page-store.js';
import { parseURLs, filenameFor, FILE_LIMIT, urlListWarning } from '../../src/core.js';
import { fileWarnings, readPDFFile } from '../../src/pdf-recovery.js';
import { formatByMIME, readImportedDocument } from '../../src/document-formats.js';
class Element {
  constructor() {
    this.value = '';
    this.textContent = '';
    this.children = [];
    this.handlers = {};
    this.dataset = {};
    this.disabled = false;
    this.attributes = {};
    this.classList = {
      toggle: (name, enabled) => {
        const classes = new Set((this.className || '').split(/\s+/).filter(Boolean));
        if (enabled) classes.add(name);
        else classes.delete(name);
        this.className = [...classes].join(' ');
      },
      contains: (name) => (this.className || '').split(/\s+/).includes(name),
    };
  }
  showModal() {
    this.open = true;
  }
  close() {
    this.open = false;
    this.handlers.close?.();
  }
  focus() {}
  removeAttribute(name) {
    delete this.attributes[name];
  }
  querySelector() {
    return new Element();
  }
  querySelectorAll() {
    return [];
  }
  addEventListener(type, fn) {
    this.handlers[type] = fn;
  }
  setAttribute(name, value) {
    this.attributes[name] = value;
  }
  getAttribute(name) {
    return this.attributes[name];
  }
  get parentNode() {
    return this.parent;
  }
  append(...nodes) {
    for (const node of nodes) {
      node.parent = this;
      this.children.push(node);
    }
  }
  insertBefore(node, next) {
    node.remove();
    node.parent = this;
    const index = next ? this.children.indexOf(next) : this.children.length;
    this.children.splice(index, 0, node);
  }
  replaceChildren() {
    this.children = [];
  }
  replaceWith(node) {
    const index = this.parent.children.indexOf(this);
    this.parent.children[index] = node;
    node.parent = this.parent;
  }
  remove() {
    if (this.parent) this.parent.children = this.parent.children.filter((node) => node !== this);
  }
  click() {}
}
export async function waitFor(predicate) {
  for (let i = 0; i < 500; i++) {
    if (await predicate()) return;
    await new Promise((resolve) => setTimeout(resolve, 2));
  }
  throw new Error('Workspace did not reach expected state');
}
export const extracted = (text) => ({
  status: 'ok',
  text,
  characters: Array.from(text).length,
  warnings: [],
  title: 'Test page',
  extractor: 'test',
});
export async function workspace(projectId, options = {}) {
  const elements = new Map(),
    listeners = [],
    windowListeners = {};
  const get = (id) => elements.get(id) || (elements.set(id, new Element()), elements.get(id));
  let archive,
    lastFilename,
    downloads = 0,
    confirm = true,
    reset,
    fetched = [],
    language = options.language || 'none';
  const local = options.local || {
    [SETTINGS_KEY]: { version: 1, revision: 0, values: options.settings || {} },
  };
  const createManualIndicatorForTest = (entry) => {
    const node = new Element();
    updateManualIndicator(node, entry);
    return node;
  };
  const optionsExtractor = options.extractor || (async () => extracted('Downloaded corpus text'));
  const bindings = {
    presentOperationFeedback,
    recoveredTextOutcome,
    initExportReveal,
    documentReviewMessages,
    resolutionMessage,
    hasDocumentWarning,
    hasLengthWarning,
    lengthMessage,
    createManualIndicator: (entry) => createManualIndicatorForTest(entry),
    updateManualIndicator,
    DEFAULT_SETTINGS,
    SETTINGS_KEY,
    readSettings,
    fileLimit,
    console,
    navigator: options.navigator || {},
    Blob,
    URL: {
      createObjectURL: (value) => {
        archive = value;
        downloads++;
        return 'blob:test';
      },
      revokeObjectURL() {},
    },
    AbortController,
    TextEncoder,
    Date,
    crypto,
    queueMicrotask,
    initCorpusExportUI: (config) =>
      initCorpusExportUI({
        ...config,
        ...(options.buildCorpusExport ? { build: options.buildCorpusExport } : {}),
      }),
    initTextReview,
    initURLListUI,
    createProjectWork,
    createExtractionQueue,
    setTimeout: (fn, delay) => {
      if (delay < 1000) {
        queueMicrotask(fn);
        return 0;
      }
      return setTimeout(fn, delay);
    },
    clearTimeout,
    document: {
      getElementById: get,
      createElement: (tag) => {
        const node = new Element();
        if (tag === 'a')
          node.click = () => {
            lastFilename = node.download;
          };
        return node;
      },
      createElementNS: () => new Element(),
      createTextNode: (text) => ({ textContent: text }),
      body: new Element(),
    },
    confirmAction: async (request) =>
      request.title === 'Recheck saved texts?'
        ? (options.confirmLanguageRecheck?.(request) ?? false)
        : confirm,
    window: {
      location: { reload() {} },
      addEventListener(type, fn) {
        windowListeners[type] = fn;
      },
    },
    getExtensionAPI: () => ({
      storage: {
        local: {
          get: async (key) => ({ [key]: local[key] }),
          ...(options.onWorkspaceRevision
            ? {
                set: async (patch) => {
                  if (patch.workspaceRevision) options.onWorkspaceRevision(patch.workspaceRevision);
                },
              }
            : {}),
        },
        onChanged: {
          addListener(fn) {
            listeners.push(fn);
          },
        },
      },
    }),
    initProjectUI: (callbacks) => {
      reset = callbacks.onReset;
      return {
        ready: Promise.resolve(),
        snapshot: () => (projectId ? { id: projectId, name: 'Test corpus', language } : null),
        setLanguage: async (value) => {
          language = value;
        },
      };
    },
    checkLanguage,
    hasLanguageWarning,
    languageMessage,
    initSearchUI: () => ({ flush() {}, destroy() {} }),
    readCollections: async () => [],
    initPortableUI: () => ({ save() {}, choose() {}, confirmReplacement: async () => confirm }),
    initVersionBadge: () => '2.0.0',
    initWorkspaceSections() {},
    openWorkspaceSection(...args) {
      options.onOpenSection?.(...args);
    },
    setProjectSectionState() {},
    initSeedsUI: () => ({ restore() {}, isBusy: () => false, destroy() {} }),
    bindImportFileDrop,
    guardFileDropNavigation,
    recoveryOutcome,
    initRecoveryFeedback: (config) => {
      options.onRecoveryFeedbackInit?.(config);
      return {
        begin: () => options.onRecoveryFeedbackBegin?.(),
        forget() {},
        show: (value) => options.onRecoveryFeedback?.(value),
        apply() {},
        destroy() {},
      };
    },
    initDownloadFeedbackUI: () => ({ destroy() {} }),
    initEngineDefaultUI: () => ({ destroy() {}, refreshSelection() {} }),
    initProjectTabsUI: () => ({ refresh() {}, destroy() {} }),
    DEFUDDLE_AVAILABLE: true,
    storage: options.storage || storage,
    ...pages,
    listSavedPages: options.listSavedPages || pages.listSavedPages,
    parseURLs,
    filenameFor,
    FILE_LIMIT,
    urlListWarning,
    fileWarnings,
    readPDFFile,
    formatByMIME,
    readImportedDocument,
    extractionContentType: (bytes, type) => type,
    extractDownloadedDocument: optionsExtractor,
    extractCapturedDocument: (bytes, type, captureOptions) =>
      formatByMIME(type)
        ? optionsExtractor(bytes, type, captureOptions)
        : extracted('Captured corpus text'),
    fetchFile: async (url, signal, limit) => {
      fetched.push(url);
      if (options.fetch) return options.fetch(url, signal, limit);
      return {
        bytes: new TextEncoder().encode('source'),
        contentType: 'text/html',
        finalURL: url,
        status: 200,
      };
    },
  };
  const app = initWorkspace({
    root: bindings.document,
    view: bindings.window,
    browserNavigator: bindings.navigator,
    urlAPI: bindings.URL,
    clock: bindings,
    services: bindings,
  });
  await app.ready;
  await waitFor(() =>
    projectId ? app.snapshot().ready : get('status').textContent.startsWith('No active project'),
  );
  await waitFor(() => {
    const state = app.snapshot();
    return !state.running && !state.importing && !state.jobs;
  });
  const itemRows = () => get('url-items').children;
  const itemParts = (row) => row.children[0].children;
  const itemURL = (row) => itemParts(row)[2].children.at(-2).href;
  const itemStatus = (row) => itemParts(row)[0].dataset.status;
  const itemRow = (url, status) =>
    itemRows().find(
      (row) =>
        (url === undefined || itemURL(row) === url) && (!status || itemStatus(row) === status),
    );
  const openItem = async (item = itemRow()) => {
    const row = typeof item === 'string' ? itemRow(item) : item;
    await itemParts(row)[1].children[0].handlers.click();
  };
  const filterStatus = (status) => {
    get('corpus-status-filter').value = status;
    get('corpus-status-filter').handlers.change();
  };
  return {
    local,
    get,
    itemRows,
    itemURL,
    itemStatus,
    itemRow,
    openItem,
    filterStatus,
    removeItem: (row) => itemParts(row)[2].children.at(-1).handlers.click(),
    fetched,
    reset: () => reset(),
    setConfirm: (value) => {
      confirm = value;
    },
    archive: () => archive,
    downloads: () => downloads,
    filename: () => lastFilename,
    state: () => app.snapshot(),
    async input(id, value) {
      get(id).value = value;
      await get(id).handlers.input?.();
      await waitFor(() => !app.snapshot().pendingWrites);
    },
    click: (id) => get(id).handlers.click(),
    async focus() {
      await windowListeners.focus();
    },
    async notify(changes) {
      await Promise.all(listeners.map((listener) => listener(changes, 'local')));
      await waitFor(() => !app.snapshot().running && !app.snapshot().importing);
    },
    beforeUnload: () => {
      let prevented = false;
      windowListeners.beforeunload({
        preventDefault() {
          prevented = true;
        },
      });
      return prevented;
    },
  };
}
