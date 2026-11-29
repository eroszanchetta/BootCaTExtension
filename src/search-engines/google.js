// @ts-check
// Existing Google web-search rules. Patterns are strings so the definition can
// cross scripting.executeScript and be embedded in the isolated floating control.
const languageCodes = Object.freeze({
  afr: 'af',
  hye: 'hy',
  bel: 'be',
  epo: 'eo',
  tgl: 'tl',
  hin: 'hi',
  pes: 'fa',
  swh: 'sw',
  tha: 'th',
  ukr: 'uk',
  vie: 'vi',
  arb: 'ar',
  bul: 'bg',
  cat: 'ca',
  ces: 'cs',
  dan: 'da',
  deu: 'de',
  ell: 'el',
  eng: 'en',
  spa: 'es',
  ekk: 'et',
  fin: 'fi',
  fra: 'fr',
  hrv: 'hr',
  hun: 'hu',
  ind: 'id',
  isl: 'is',
  ita: 'it',
  heb: 'iw',
  jpn: 'ja',
  kor: 'ko',
  lit: 'lt',
  lvs: 'lv',
  nld: 'nl',
  nob: 'no',
  nno: 'no',
  pol: 'pl',
  por: 'pt',
  ron: 'ro',
  rus: 'ru',
  slk: 'sk',
  slv: 'sl',
  srp: 'sr',
  swe: 'sv',
  tur: 'tr',
});
export const GOOGLE_LINK_MESSAGE =
  'BootCaT can’t read Google’s result links. Try signing in to Google and running the search again, or switch to a different search engine.';
/** @satisfies {import('../contracts.js').SearchEngineAdapter} */
const adapter = {
  id: 'google',
  name: 'Google',
  searchURL: 'https://www.google.com/search',
  queryParam: 'q',
  querySyntax: { fileType: 'filetype:', includeSite: 'site:', excludeSite: '-site:' },
  selectors: ['#search a:has(h3)', '#rso a:has(h3)', '#search h3 a'],
  titleSelector: 'h3',
  experimental: false,
  page: {
    host: '^google\\.[a-z]{2,3}(\\.[a-z]{2})?$',
    paths: ['/search'],
    excludedParams: ['tbm'],
    allowedParams: { udm: ['14'] },
  },
  resultHost: '^google\\.[a-z]{2,3}(\\.[a-z]{2})?$',
  ownedHost:
    '(^|\\.)google\\.[a-z]{2,3}(\\.[a-z]{2})?$|(^|\\.)(googleadservices\\.com|googlesyndication\\.com)$',
  contentExceptions: [
    { host: '^books\\.google\\.[a-z]{2,3}(\\.[a-z]{2})?$', path: '/books', requiredParam: 'id' },
  ],
  redirects: [{ paths: ['/url', '/goto'], params: ['q', 'url'] }],
  unreadableField: 'unreadableGoogle',
  strictRedirectTargets: true,
  ignoreProviderNavigation: true,
  gate: {
    host: '^(?:(?:consent|accounts)\\.)?google\\.[a-z]{2,3}(\\.[a-z]{2})?$',
    anyPathHost: '^(consent|accounts)\\.',
  },
  languageFilter: {
    param: 'lr',
    values: {
      ...Object.fromEntries(
        Object.entries(languageCodes).map(([code, value]) => [code, `lang_${value}`]),
      ),
      cmn: 'lang_zh-CN|lang_zh-TW',
    },
  },
  collection: { identity: 'page', verifyBeforeClose: false },
  presentation: { color: '#245bb2', tint: '#eef4ff' },
  feedback: {
    unreadable: GOOGLE_LINK_MESSAGE,
    partialUnreadable:
      'Some Google result links could not be read. Try signing in to Google and running the search again, or switch to a different search engine.',
  },
};
export default adapter;
