// @ts-check
// Type documentation for stable boundaries.
// Optional fields cover legacy saved projects. Runtime validation stays at input
// and storage boundaries; these types do not migrate or normalize saved data.

/** @typedef {'ok' | 'failed' | 'unsupported'} ExtractionStatus */
/** @typedef {{outcome: string, detected?: string, target?: string, uncertain?: boolean, manualLanguage?: string, confirmedLanguage?: string}} LanguageCheck */
/** @typedef {{outcome: 'pass'|'short'|'long', minimumCharacters: number|null, maximumCharacters: number|null}} LengthCheck */
/** @typedef {{status: ExtractionStatus, characters: number, tokens?: number, warnings: string[], text?: string, rawText?: string, title?: string, extractor?: string|null, extractorVersion?: string|null, languageCheck?: LanguageCheck, lengthCheck?: LengthCheck, [field: string]: unknown}} ExtractionResult */
/** @typedef {{url: string, filename: string, textFilename: string, originalTextFilename?: string, rawTextFilename?: string, extraction: ExtractionResult, editRevision?: number, captureId?: string, [field: string]: unknown}} CorpusDocument */
/** @typedef {{url: string, outcome: 'downloaded'|'captured'|'manual'|'error'|'cancelled', finalURL?: string, filename?: string, previousAttempt?: DownloadRecord, processingIncomplete?: boolean, [field: string]: unknown}} DownloadRecord */
/** @typedef {{url: string, listPosition?: number, deleted?: boolean, record: DownloadRecord, doc: CorpusDocument|null, fileNames: string[]}} DocumentEntry */
/** @typedef {{url: string, listPosition: number, record: {url: string, outcome: 'pending'}, doc: null, fileNames: [], originalBytes: 0}} PendingCorpusItem */
/** @typedef {(DocumentEntry & {listPosition: number, originalBytes: number}) | PendingCorpusItem} CorpusItem */
/** @typedef {{id: string, name: string, language: string, [field: string]: unknown}} Project */
/** @typedef {{urls: string, seeds?: string, tuples?: string, [field: string]: unknown}} ProjectDraft */
/** @typedef {{startedAt: string|null, state: string, processed: number, total: number, [field: string]: unknown}} BatchState */
/** @typedef {{entries: DocumentEntry[], draft: ProjectDraft, batch: BatchState, [field: string]: unknown}} StoredWorkspace */
/** @typedef {{tone: 'success'|'warning'|'error'|'hint', message: string}} OperationOutcome */

/**
 * @typedef {object} SearchEngineAdapter
 * @property {string} id
 * @property {string} name
 * @property {string} searchURL
 * @property {string} queryParam
 * @property {{fileType: string, includeSite: string, excludeSite: string}} querySyntax
 * @property {string[]} selectors
 * @property {string|null} titleSelector
 * @property {boolean} experimental
 * @property {{host: string, paths: string[], excludedParams: string[], allowedParams: Record<string,string[]>}} page
 * @property {string} resultHost
 * @property {string} ownedHost
 * @property {{paths?: string[], pathPrefix?: string, params: string[]}[]} redirects
 * @property {{host: string, anyPathHost?: string}} gate
 * @property {{identity: 'page'|'result-set', verifyBeforeClose: boolean}} collection
 * @property {{color: string, tint: string}} presentation
 * @property {string} [unreadableField]
 * @property {Record<string,string>} [feedback]
 * @property {boolean} [strictRedirectTargets]
 * @property {{selector: string, reason: string}} [ignoredResults]
 * @property {boolean} [ignoreProviderNavigation]
 * @property {{host: string, path: string, requiredParam: string}[]} [contentExceptions]
 * @property {{param: string, values: Record<string,string>}} [languageFilter]
 */
/** @typedef {{id: string, label: string, mime: string, mimes: string[], extensions: string[], family: 'binary'|'web', importable: boolean, searchable?: boolean, matches?: (bytes: Uint8Array) => boolean|Promise<boolean>, matchesResponse: (bytes: Uint8Array, mime: string) => boolean}} DocumentFormat */
/** @typedef {{type: 'download-feedback-start'|'download-feedback-progress'|'download-feedback-finish', projectId: string, runId: string, ownerTabId?: number, currentURL?: string, total: number, processed: number, usable: number, failed: number, cancelled: number, flagged: number, skipped: number, phase?: 'downloading'|'extracting'|'stopping', state?: 'finished'|'stopped'|'interrupted'}} DownloadFeedbackMessage */
/** @typedef {{name: string, read: () => Promise<Blob>}} LazyExportFile */
/** @typedef {{readOriginal: (name: string) => Promise<Blob|null>, readText: (url: string) => Promise<Blob|null>, readOriginalText: (url: string) => Promise<Blob|null>, readRawText: (url: string) => Promise<Blob|null>}} CorpusReaders */
/** @typedef {{workspace: StoredWorkspace, project: Project, collections: object[], version: string, exportedAt: string}} CorpusExportInput */
/** @typedef {{url: string, entry: DocumentEntry, originals: LazyExportFile[], text: LazyExportFile|null, baseline: LazyExportFile|null, rawText: LazyExportFile|null}} ExportDocument */
/** @typedef {{project: Project, draft: ProjectDraft, batch: BatchState, collections: object[], version: string, exportedAt: string, entries: DocumentEntry[], documents: ExportDocument[], report: {corpusRows: object[], languageRows: object[]}, urlList: string, excludedURLs: string}} CorpusExportView */
export {};
