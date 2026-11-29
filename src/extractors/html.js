import { DEFAULT_SETTINGS } from '../settings.js';
import { defuddleConstructor, DEFUDDLE_VERSION } from '../defuddle-loader.js';
import { contentToText } from './text-utils.js';

export const EXTRACTOR_ID = 'mozilla-readability';
export const EXTRACTOR_VERSION = '0.6.0';
export function htmlMetadata({ extractor = 'readability' } = {}) {
  return { extractor: extractor === 'defuddle' ? 'defuddle' : EXTRACTOR_ID,
    extractorVersion: extractor === 'defuddle' ? DEFUDDLE_VERSION : EXTRACTOR_VERSION };
}
export function validateWebExtractor({ extractor = 'readability' } = {}) {
  if (!['readability', 'defuddle'].includes(extractor)) throw new Error('Unknown text extractor');
}
export function extractHTML(text, {
  parseHTML = text => new DOMParser().parseFromString(text, 'text/html'),
  ReadabilityClass = globalThis.Readability, DefuddleClass = defuddleConstructor(),
  extractor = 'readability', settings = DEFAULT_SETTINGS, sourceURL = ''
} = {}) {
  const useDefuddle = extractor === 'defuddle';
  if (typeof (useDefuddle ? DefuddleClass : ReadabilityClass) !== 'function') throw new Error(useDefuddle ? 'Bundled Defuddle library did not load' : 'Bundled Readability library did not load');
  const doc = parseHTML(text);
  // Keep downloaded markup detached; never insert it in the extension UI.
  for (const node of doc.querySelectorAll('script:not([type="application/ld+json"]), style, iframe, object, embed, template, noscript, link, base, [hidden], [aria-hidden="true"]')) node.remove();
  if (useDefuddle && doc.getElementsByTagName('*').length > settings.htmlElements) throw new Error(`Page exceeds the ${settings.htmlElements.toLocaleString()}-element extraction limit`);
  const article = useDefuddle
    ? new DefuddleClass(doc, { url: sourceURL || undefined, markdown: false, fetch: () => { throw new Error('Additional network requests are disabled during text extraction'); } }).parse()
    : new ReadabilityClass(doc, { maxElemsToParse: settings.htmlElements, charThreshold: 500, serializer: element => element }).parse();
  if (!article?.content) throw new Error(`${useDefuddle ? 'Defuddle' : 'Readability'} did not find main content`);
  const content = useDefuddle ? parseHTML(article.content).body : article.content;
  return { text: contentToText(content), title: article.title || '', language: article.lang || article.language || '',
    byline: article.byline || article.author || '', publishedTime: article.publishedTime || article.published || null };
}
