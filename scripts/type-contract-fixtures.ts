// Compile-time regressions: these imports also validate actual production APIs.
import type {
  CorpusDocument,
  DocumentEntry,
  ExtractionResult,
  DownloadFeedbackMessage,
  CorpusExportInput,
} from '../src/contracts.js';
import google from '../src/search-engines/google.js';
import { RESPONSE_FORMATS } from '../src/document-formats/registry.js';
import { prepareCorpusExportView } from '../src/corpus-export/view.js';
import { isIncludedDocument } from '../src/corpus-selection.js';
const extraction: ExtractionResult = { status: 'ok', included: true, characters: 1, warnings: [] };
const doc: CorpusDocument = {
  url: 'https://example.org/',
  filename: 'pages/0.html',
  textFilename: 'corpus/0.txt',
  extraction,
};
const entry: DocumentEntry = {
  url: doc.url,
  record: { url: doc.url, outcome: 'downloaded' },
  doc,
  fileNames: [doc.filename],
};
isIncludedDocument(doc);
// @ts-expect-error An invalid extraction state must not reach persistence/export.
const wrongStatus: ExtractionResult = { ...extraction, status: 'success' };
// @ts-expect-error Inclusion is an explicit saved boolean, not truthy text.
const wrongSelection: ExtractionResult = { ...extraction, included: 'true' };
const progress: DownloadFeedbackMessage = {
  type: 'download-feedback-progress',
  projectId: 'p',
  runId: 'r',
  total: 1,
  processed: 1,
  usable: 1,
  failed: 0,
  cancelled: 0,
  flagged: 0,
  skipped: 0,
};
// @ts-expect-error Progress counters must be numeric.
const wrongCounter: DownloadFeedbackMessage = { ...progress, processed: '1' };
// @ts-expect-error Result-set identity is a documented adapter choice.
google.collection.identity = 'automatic-no-results';
// @ts-expect-error Extraction formats expose only the two existing dispatch families.
RESPONSE_FORMATS[0].family = 'ocr';
const input: CorpusExportInput = {
  workspace: {
    entries: [entry],
    draft: { urls: doc.url },
    batch: { startedAt: null, state: 'idle', total: 1, processed: 1 },
  },
  project: { id: 'p', name: 'P', language: 'none' },
  collections: [],
  version: '2.2.0',
  exportedAt: '2026-11-29T00:00:00Z',
};
prepareCorpusExportView(input, {
  // @ts-expect-error Lazy export readers return Blobs; source bodies aren't strings.
  readOriginal: async () => 'text',
  readText: async () => null,
  readOriginalText: async () => null,
  readRawText: async () => null,
});
void [wrongStatus, wrongSelection, wrongCounter];
