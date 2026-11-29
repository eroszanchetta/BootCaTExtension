import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { ENGINES, adapterForURL, extractResults, searchURL, buildSearchQuery } from '../src/engines.js';
import { engineById, usesResultSetIdentity, isProviderGate, enginePaletteCSS } from '../src/search-engines/registry.js';
import { SEARCH_ENGINE_NAMES, INITIAL_SEARCH_ENGINE, LEGACY_SEARCH_ENGINE } from '../src/search-engine-options.js';
import { searchLanguageFilter, languageFilterFromURL } from '../src/search-language.js';
import { queryKey } from '../src/query-lifecycle.js';
import { matchingCollection } from '../src/collection.js';
import { collectionFailure, collectionLinkWarning } from '../src/search-feedback.js';

// No module helpers accompany an injected collector. Definitions must survive
// JSON serialization, as they do for floating controls and browser messages.
function collect(adapter, href, links) {
  const context = vm.createContext({ URL, location: { href }, document: {
    title: 'Search results', querySelector: () => null,
    querySelectorAll: selector => {
      assert.equal(selector, adapter.selectors.join(','));
      return links.map(link => ({ getClientRects: () => [{}],
        closest: value => link.ignore && value === adapter.ignoredResults?.selector ? {} : null,
        getAttribute: () => link.href, querySelector: () => ({ textContent: link.title || 'Result' }), textContent: link.title || 'Result'
      }));
    }
  } });
  return JSON.parse(JSON.stringify(vm.runInContext(`(${extractResults.toString()})(${JSON.stringify(adapter)})`, context)));
}

for (const engine of ENGINES) test(`${engine.name}: packaged adapter contract works after serialization`, () => {
  const adapter = JSON.parse(JSON.stringify(engine));
  assert.deepEqual(adapter, engine, 'no functions or RegExp objects are lost in transmission');
  assert.equal(SEARCH_ENGINE_NAMES[engine.id], engine.name);
  assert.equal(adapterForURL(searchURL(engine.id, 'caffè & 中文')).id, engine.id);
  assert.match(engine.presentation.color, /^#[0-9a-f]{6}$/i);
  assert.match(engine.presentation.tint, /^#[0-9a-f]{6}$/i);
  assert.ok(engine.selectors.length > 0);
  assert.equal(buildSearchQuery(engine.id, 'caffè', { fileType: 'pdf', site: 'example.org', excludedSites: ['excluded.test'] }), 'caffè filetype:pdf site:example.org -site:excluded.test');
  const result = collect(adapter, searchURL(engine.id, 'caffè & 中文'), [
    { href: 'https://corpus.test/paper#first' }, { href: 'https://corpus.test/paper#duplicate' }
  ]);
  assert.equal(result.engine, engine.id);
  assert.equal(result.query, 'caffè & 中文');
  assert.deepEqual(result.results, [{ url: 'https://corpus.test/paper', title: 'Result', positionOnPage: 1 }]);
  assert.equal(result.unresolved, 0);
  assert.equal(result.adapterVersion, 2);
});

test('page recognition is injected with explicit adapter data and rejects unsupported search modes', () => {
  const context = vm.createContext({ URL, ENGINES: JSON.parse(JSON.stringify(ENGINES)) });
  const recognize = href => vm.runInContext(`(${adapterForURL.toString()})(${JSON.stringify(href)})?.id`, context);
  for (const [href, id] of [
    ['http://www.google.co.uk/search?q=energy&udm=14', 'google'],
    ['https://html.duckduckgo.com/html/?q=energy', 'duckduckgo'],
    ['https://www.ecosia.org/search?q=energy', 'ecosia']
  ]) assert.equal(recognize(href), id);
  for (const href of [
    'https://google.com.evil.test/search?q=energy', 'https://www.google.com/search?q=energy&tbm=nws',
    'https://www.google.com/search?q=energy&udm=2', 'https://duckduckgo.com/?q=energy&ia=images',
    'https://duckduckgo.com/?q=energy&iax=images', 'https://ecosia.org/search', 'file:///search?q=energy'
  ]) assert.equal(recognize(href), undefined);
});

test('a test-only adapter needs no engine-id branch in recognition or result extraction', () => {
  const adapter = { ...structuredClone(engineById('ecosia')), id: 'fixture-engine', name: 'Fixture',
    searchURL: 'https://search.example.test/find', queryParam: 'term',
    page: { host: '^search\\.example\\.test$', paths: ['/find'], excludedParams: [], allowedParams: {} },
    resultHost: '^search\\.example\\.test$', ownedHost: '(^|\\.)example\\.test$',
    redirects: [{ paths: ['/out'], params: ['destination'] }], selectors: ['a.fixture-result'],
    ignoredResults: { selector: '.suggestions', reason: 'suggestion' }
  };
  const href = 'https://search.example.test/find?term=flowers';
  const context = vm.createContext({ URL, ENGINES: [adapter] });
  assert.equal(vm.runInContext(`(${adapterForURL.toString()})(${JSON.stringify(href)}).id`, context), 'fixture-engine');
  const result = collect(adapter, href, [
    { href: '/out?destination=https%3A%2F%2Fcorpus.test%2Fflower', title: 'Flower' },
    { href: '/out?opaque=token' }, { href: '/find?term=related', ignore: true }
  ]);
  assert.equal(result.query, 'flowers');
  assert.deepEqual(result.results, [{ url: 'https://corpus.test/flower', title: 'Flower', positionOnPage: 1 }]);
  assert.equal(result.unresolved, 1);
  assert.equal(result.candidateDiagnostics.at(-1).reason, 'suggestion');
  assert.equal(engineById('fixture-engine'), null, 'test adapter is not exposed as a product choice');
});

test('provider-gate rules preserve consent/challenge boundaries and reject lookalikes or credentials', () => {
  for (const [id, url] of [
    ['google', 'https://consent.google.it/anything'], ['google', 'https://accounts.google.com/signin'],
    ['google', 'https://www.google.co.uk/sorry/index'], ['duckduckgo', 'https://duckduckgo.com/anomaly.js'],
    ['ecosia', 'https://www.ecosia.org/cdn-cgi/challenge-platform/check']
  ]) assert.equal(isProviderGate(id, url), true, url);
  for (const id of ENGINES.map(engine => engine.id)) {
    assert.equal(isProviderGate(id, 'https://evil.test/captcha'), false);
    assert.equal(isProviderGate(id, searchURL(id, 'captcha research')), false);
    const url = new URL(searchURL(id, 'energy')); url.pathname = '/captcha'; url.username = 'user'; url.password = 'secret';
    assert.equal(isProviderGate(id, url.href), false);
  }
  assert.equal(isProviderGate('google', 'https://accounts.google.com.evil.test/signin'), false);
  assert.equal(isProviderGate('unknown', 'https://google.com/sorry'), false);
});

test('collection identity capabilities preserve DDG refresh, legacy snapshots and manual no-results semantics', () => {
  for (const engine of ENGINES) {
    const resultSet = engine.id === 'duckduckgo';
    assert.equal(usesResultSetIdentity(engine.id), resultSet);
    assert.equal(engine.collection.verifyBeforeClose, resultSet);
    const pageURL = searchURL(engine.id, 'energy');
    const old = { engine: engine.id, pageURL, results: [] };
    assert.equal(!!matchingCollection([old], engine.id, pageURL), !resultSet);
    const empty = { ...old, status: 'no-results', resultSetKey: 'empty' };
    assert.equal(matchingCollection([empty], engine.id, pageURL), null);
    assert.equal(matchingCollection([empty], engine.id, pageURL, { resultSetKey: 'empty' }), empty);
    assert.equal(matchingCollection([empty], engine.id, pageURL, { resultSetKey: 'new-results' }), null);
  }
});

test('language capabilities preserve Google query identity and reject inherited/unsupported language keys', () => {
  assert.equal(searchLanguageFilter('google', 'cmn'), 'lang_zh-CN|lang_zh-TW');
  for (const id of ENGINES.map(engine => engine.id)) {
    for (const language of ['toString', 'constructor', '__proto__', 'none', 'unknown']) assert.equal(searchLanguageFilter(id, language), '');
    const value = searchLanguageFilter(id, 'ita'), href = searchURL(id, 'flowers', value);
    assert.equal(languageFilterFromURL(id, href), value);
    assert.equal(queryKey(id, 'flowers', 'lang_it') !== queryKey(id, 'flowers'), id === 'google');
  }
});

test('unreadable Google links retain existing guidance; other providers keep generic feedback', () => {
  const result = { engine: 'google', unresolved: 1, unreadableGoogle: 1 };
  assert.match(collectionFailure(result), /signing in to Google/);
  assert.match(collectionLinkWarning(result), /Some Google result links/);
  for (const id of ['duckduckgo', 'ecosia']) assert.equal(collectionFailure({ ...result, engine: id }), 'No results collected. Check the search tab.');
});

test('engine palettes and preference choices derive from the three shipped definitions', () => {
  assert.deepEqual(ENGINES.map(engine => engine.id), ['google', 'duckduckgo', 'ecosia']);
  assert.equal(INITIAL_SEARCH_ENGINE, 'ecosia'); assert.equal(LEGACY_SEARCH_ENGINE, 'google');
  assert.equal(enginePaletteCSS(), [
    '#engine[data-engine="google"], #query-summary[data-engine="google"] { --engine-color: #245bb2; --engine-tint: #eef4ff; }',
    '#engine[data-engine="duckduckgo"], #query-summary[data-engine="duckduckgo"] { --engine-color: #a63f20; --engine-tint: #fff2e9; }',
    '#engine[data-engine="ecosia"], #query-summary[data-engine="ecosia"] { --engine-color: #237447; --engine-tint: #edf8ef; }'
  ].join('\n'));
});
