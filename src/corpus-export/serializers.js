const textFile = (name, text) => ({ name, blob: new Blob([text], { type: 'text/plain;charset=utf-8' }) });
export function corpusTextFiles(view) {
  return [textFile('url_list.txt', view.urlList), textFile('url_list_excluded.txt', view.excludedURLs),
    textFile('seeds.txt', view.draft.seeds || ''), textFile('tuples.txt', view.draft.tuples || '')];
}
