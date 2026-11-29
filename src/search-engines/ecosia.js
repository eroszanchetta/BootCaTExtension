// @ts-check
/** @satisfies {import('../contracts.js').SearchEngineAdapter} */
const adapter = {
  id: 'ecosia',
  name: 'Ecosia',
  searchURL: 'https://www.ecosia.org/search',
  queryParam: 'q',
  querySyntax: { fileType: 'filetype:', includeSite: 'site:', excludeSite: '-site:' },
  selectors: ['a[data-test-id="result-link"]', 'a.result-title', 'a.result__link'],
  titleSelector: null,
  experimental: false,
  page: { host: '^ecosia\\.org$', paths: ['/search'], excludedParams: [], allowedParams: {} },
  resultHost: '^ecosia\\.org$',
  ownedHost: '(^|\\.)ecosia\\.org$',
  redirects: [{ paths: ['/redirect', '/url'], params: ['url'] }],
  gate: { host: '^ecosia\\.org$' },
  collection: { identity: 'page', verifyBeforeClose: false },
  presentation: { color: '#237447', tint: '#edf8ef' },
};
export default adapter;
