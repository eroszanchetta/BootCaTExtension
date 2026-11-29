import { makeReportWorkbook } from '../metadata-xlsx.js';
import { makeStoredZIP } from '../zip-blob.js';
import { corpusTextFiles, corpusJSONFiles } from './serializers.js';

export async function* corpusZIPFiles(view, { signal, makeWorkbook = makeReportWorkbook } = {}) {
  yield { name: 'Report.xlsx', blob: await makeWorkbook(view.report, { signal, timestamp: new Date(view.exportedAt) }) };
  yield* corpusTextFiles(view);
  for (const doc of view.documents) {
    for (const file of doc.originals) yield { name: file.name, blob: await file.read() };
    if (doc.included) yield { name: doc.text.name, blob: new Blob([await doc.text.read(), '\n']) };
    if (doc.baseline) yield { name: doc.baseline.name, blob: await doc.baseline.read() };
    if (doc.rawText) yield { name: doc.rawText.name, blob: new Blob([await doc.rawText.read(), '\n']) };
  }
  yield* corpusJSONFiles(view);
}
export function makeCorpusZIP(view, options = {}) {
  return makeStoredZIP(corpusZIPFiles(view, options), { ...options, timestamp: new Date(view.exportedAt) });
}
