import { extractionMetadata } from '../corpus.js';

const textFile = (name, text) => ({ name, blob: new Blob([text], { type: 'text/plain;charset=utf-8' }) });
export function corpusTextFiles(view) {
  return [textFile('url_list.txt', view.urlList), textFile('url_list_excluded.txt', view.excludedURLs),
    textFile('seeds.txt', view.draft.seeds || ''), textFile('tuples.txt', view.draft.tuples || '')];
}
export function corpusJSONFiles(view) {
  const { project, draft, batch, version, exportedAt, collections, entries } = view;
  return [
    ['project.json', { ...project, draft, batch }],
    ['results.json', { version, project, startedAt: batch.startedAt, exportedAt, results: entries.map(entry => entry.record) }],
    ['extraction.json', { version, project, exportedAt, documents: extractionMetadata(entries.filter(entry => entry.doc).map(entry => entry.doc)) }],
    ['searches.json', { version, project, collections }]
  ].map(([name, value]) => ({ name, blob: new Blob([JSON.stringify(value, null, 2)]) }));
}
