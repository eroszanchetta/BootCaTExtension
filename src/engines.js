import { ENGINES, engineById } from './search-engines/registry.js';
import { compileSearchQuery } from './search-filters.js';
export { ENGINES, engineById, usesResultSetIdentity, isProviderGate } from './search-engines/registry.js';

// Self-contained except for the explicitly embedded ENGINES data in the floating
// build. No provider helper function/closure must be copied into a search page.
export function adapterForURL(value) {
  try {
    const url = new URL(value);
    if (!["https:", "http:"].includes(url.protocol)) return null;
    const host = url.hostname.replace(/^www\./, '');
    return ENGINES.find(engine => {
      const rule = engine.page;
      return new RegExp(rule.host).test(host) && rule.paths.includes(url.pathname)
        && !rule.excludedParams.some(param => url.searchParams.has(param))
        && Object.entries(rule.allowedParams).every(([param, values]) => !url.searchParams.has(param) || values.includes(url.searchParams.get(param)))
        && !!url.searchParams.get(engine.queryParam);
    }) || null;
  } catch { return null; }
}
export function searchURL(engineID, query, languageFilter = '') {
  const engine = engineById(engineID);
  if (!engine) throw new Error("Unknown search engine");
  const url = new URL(engine.searchURL);
  url.searchParams.set(engine.queryParam, query);
  if (engine.languageFilter && languageFilter) url.searchParams.set(engine.languageFilter.param, languageFilter);
  return url.href;
}
// All query modifiers are provider concerns; collected URLs are never filtered.
export function buildSearchQuery(engineID, query, filters) {
  const engine = engineById(engineID);
  if (!engine) throw new Error('Unknown search engine');
  return compileSearchQuery(query, filters, engine.querySyntax);
}
// Chrome copies this function into the tab's isolated world. It must be
// self-contained: imports and outer variables are NOT copied with it.
export function extractResults(adapter) {
  const page = new URL(location.href);
  const host = page.hostname.replace(/^www\./, "");
  const expectedHost = new RegExp(adapter.resultHost).test(host);
  if (!expectedHost) return { error: "The tab changed. Open web search results and try again." };
  const visibleResults = [...document.querySelectorAll(adapter.selectors.join(','))].filter(anchor => anchor.getClientRects().length && !anchor.closest('[hidden], [aria-hidden="true"], [data-text-ad], [data-ad], [data-testid*="ad-result"], [data-testid="ad"], [data-test-id="mainline-result-ad"], .result--ad, .result--advertisement, #tads, #bottomads'));
  const challengeForm = document.querySelector?.('#challenge-form, #challenge-running, #cf-challenge-running, form[action*="/sorry/"]');
  const challengeResource = document.querySelector?.('script[src*="/cdn-cgi/challenge-platform/"], iframe[src*="challenges.cloudflare.com"]');
  const challengeTitle = /just a moment|attention required|verify.*human|checking.*browser|security verification/i.test(document.title || '');
  let unreadable = 0;
  const ownedHost = new RegExp(adapter.ownedHost);
  const contentExceptions = (adapter.contentExceptions || []).map(rule => ({ ...rule, host: new RegExp(rule.host) }));
  function owned(url) { return ownedHost.test(url.hostname); }
  function contentURL(url) {
    return contentExceptions.some(rule => rule.host.test(url.hostname)
      && url.pathname === rule.path && !!url.searchParams.get(rule.requiredParam));
  }
  function redirectFor(url) {
    return adapter.redirects.find(rule => rule.paths?.includes(url.pathname) || (rule.pathPrefix && url.pathname.startsWith(rule.pathPrefix)));
  }
  function destination(raw) {
    let url;
    try { url = new URL(raw, page); } catch { return null; }
    // Decode explicit destination parameters on known provider redirects only.
    // Opaque tokens are reported, never guessed or followed in background.
    if (owned(url) && !contentURL(url)) {
      const redirect = redirectFor(url);
      const target = redirect?.params.map(param => url.searchParams.get(param)).find(Boolean);
      if (!target) { if (adapter.unreadableField && redirect) unreadable++; return null; }
      try { url = new URL(target); } catch { if (adapter.unreadableField) unreadable++; return null; }
      if (adapter.strictRedirectTargets && ((owned(url) && !contentURL(url)) || !['http:', 'https:'].includes(url.protocol))) { if (adapter.unreadableField) unreadable++; return null; }
    }
    if (!["https:", "http:"].includes(url.protocol) || url.username || url.password || (owned(url) && !contentURL(url))) return null;
    url.hash = "";
    return url.href;
  }
  const seen = new Set(), results = [];
  let unresolved = 0, candidates = 0;
  const candidateDiagnostics = [];
  function diagnose(anchor, outcome, reason) {
    // Keep bounded, inspectable evidence locally; never retain credentials.
    let href = anchor.getAttribute('href') || '';
    try { const url = new URL(href, page); if (url.username || url.password) href = '[credentials removed]'; } catch {}
    if (candidateDiagnostics.length >= 200) return;
    candidateDiagnostics.push({ position: candidates, href: href.slice(0, 2000), outcome, reason });
  }
  // A combined selector preserves DOM order and matches each anchor once.
  for (const anchor of visibleResults) {
    if (!anchor.getClientRects().length || anchor.closest('[hidden], [aria-hidden="true"], [data-text-ad], [data-ad], [data-testid*="ad-result"], [data-testid="ad"], [data-test-id="mainline-result-ad"], .result--ad, .result--advertisement, #tads, #bottomads')) continue;
    // Live DDG Related Searches reuse the legacy result__a class. Exclude
    // only the observed widget, not every provider-owned/unreadable candidate.
    if (adapter.ignoredResults && anchor.closest(adapter.ignoredResults.selector)) {
      diagnose(anchor, 'ignored', adapter.ignoredResults.reason); continue;
    }
    candidates++;
    const url = destination(anchor.getAttribute("href"));
    if (!url) {
      let internal = false; try { const candidate = new URL(anchor.getAttribute('href'), page); internal = adapter.ignoreProviderNavigation && owned(candidate) && !redirectFor(candidate) && !contentURL(candidate); } catch {}
      if (!internal) unresolved++;
      diagnose(anchor, internal ? 'ignored' : 'unresolved', internal ? 'provider-navigation' : 'unreadable-destination'); continue;
    }
    if (seen.has(url)) { diagnose(anchor, 'duplicate', 'same-destination'); continue; }
    seen.add(url);
    const titleNode = adapter.titleSelector ? anchor.querySelector(adapter.titleSelector) : anchor;
    results.push({ url, title: (titleNode?.textContent || anchor.textContent || "").replace(/\s+/g, " ").trim().slice(0, 500), positionOnPage: candidates });
    if (results.length >= 200) break;
  }
  const diagnostics = candidateDiagnostics.slice(0, 200);
  const resultSetKey = JSON.stringify([results.map(item => item.url), unresolved,
    candidateDiagnostics.filter(item => item.outcome === 'unresolved').map(item => item.href)]);
  if (!results.length && (challengeForm || (challengeTitle && challengeResource))) return { engine: adapter.id, pageURL: page.href, results: [], unresolved: 0, challenge: true };
  return { engine: adapter.id, adapterVersion: 2, resultSetKey, candidateDiagnostics: diagnostics, query: page.searchParams.get(adapter.queryParam) || "", pageURL: page.href, results, unresolved, ...(unreadable ? { [adapter.unreadableField]: unreadable } : {}) };
}
