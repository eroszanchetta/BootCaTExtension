// @ts-check
/** @satisfies {import('../contracts.js').SearchEngineAdapter} */
const adapter = {
  id: 'duckduckgo',
  name: 'DuckDuckGo',
  searchURL: 'https://duckduckgo.com/',
  queryParam: 'q',
  querySyntax: { fileType: 'filetype:', includeSite: 'site:', excludeSite: '-site:' },
  selectors: ['a[data-testid="result-title-a"]', 'a.result__a'],
  titleSelector: null,
  experimental: false,
  page: {
    host: '^(html\\.)?duckduckgo\\.com$',
    paths: ['/', '/html/', '/html'],
    excludedParams: ['iax'],
    allowedParams: { ia: ['web'] },
  },
  resultHost: '^(html\\.)?duckduckgo\\.com$',
  ownedHost: '(^|\\.)duckduckgo\\.com$',
  redirects: [{ pathPrefix: '/l/', params: ['uddg'] }],
  ignoredResults: {
    selector: '.related-searches, .related-searches__item',
    reason: 'related-search',
  },
  gate: { host: '^(html\\.)?duckduckgo\\.com$' },
  collection: { identity: 'result-set', verifyBeforeClose: true },
  presentation: { color: '#a63f20', tint: '#fff2e9' },
};
export default adapter;
