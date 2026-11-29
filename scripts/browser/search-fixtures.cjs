const assert = require('node:assert/strict');
const { readFile, writeFile } = require('node:fs/promises');
const { join } = require('node:path');

// Change only adapter data in a temporary test build. Shared URL recognition
// and result parsing are the real production functions, with no source rewriting.
async function useLocalSearchEngines(extension, origin) {
  const { ENGINES } = await import('../../src/engines.js');
  const fixtures = structuredClone(ENGINES);
  for (const [id, path] of [['duckduckgo', '/search-fixture'], ['ecosia', '/ecosia-fixture']]) {
    const engine = fixtures.find(engine => engine.id === id);
    engine.searchURL = origin + path;
    engine.page.host = `(?:${engine.page.host})|^127\\.0\\.0\\.1$`;
    engine.page.paths.push(path);
    engine.resultHost = `(?:${engine.resultHost})|^127\\.0\\.0\\.1$`;
    await writeFile(join(extension, 'search-engines', `${id}.js`), `export default ${JSON.stringify(engine)};\n`);
  }
  // The isolated floating script uses the same serializable data as modules.
  const path = join(extension, 'floating-control.js');
  const source = await readFile(path, 'utf8'), embedded = `const ENGINES = ${JSON.stringify(ENGINES)};`;
  assert.equal(source.split(embedded).length, 2, 'one explicit floating adapter-data slot');
  await writeFile(path, source.replace(embedded, `const ENGINES = ${JSON.stringify(fixtures)};`));
}
module.exports = { useLocalSearchEngines };
