// Bind the identity once. An export cannot read a replacement project's Blobs
// merely because the workspace's current-project variable changed meanwhile.
export function corpusStorageReaders(store, projectId) {
  return Object.fromEntries(['readOriginal', 'readText', 'readOriginalText', 'readRawText']
    .map(method => [method, key => store[method](projectId, key)]));
}
