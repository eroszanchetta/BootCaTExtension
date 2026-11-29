import google from './google.js';
import duckduckgo from './duckduckgo.js';
import ecosia from './ecosia.js';

// Explicit packaged adapters, not code supplied by a website or saved project.
export const ENGINES = [google, duckduckgo, ecosia];
export const engineById = id => ENGINES.find(engine => engine.id === id) || null;
export const usesResultSetIdentity = id => engineById(id)?.collection.identity === 'result-set';

export function isProviderGate(engineID, value) {
  try {
    const url = new URL(value), gate = engineById(engineID)?.gate;
    if (!gate || !['http:', 'https:'].includes(url.protocol) || url.username || url.password) return false;
    const host = url.hostname.replace(/^www\./, '');
    return new RegExp(gate.host).test(host) && (/^\/cdn-cgi\/challenge-platform(\/|$)/i.test(url.pathname)
      || /^\/(sorry|captcha|challenge|consent|anomaly)(\/|\.|$)/i.test(url.pathname)
      || !!(gate.anyPathHost && new RegExp(gate.anyPathHost).test(host)));
  } catch { return false; }
}

export function unreadableLinkFeedback(result, partial = false) {
  const engine = engineById(result?.engine);
  return engine?.unreadableField && result[engine.unreadableField]
    ? engine.feedback?.[partial ? 'partialUnreadable' : 'unreadable'] || '' : '';
}

// These rules are written into the existing external stylesheet during build.
// No inline stylesheet or CSP exception is needed for engine presentation.
export function enginePaletteCSS() {
  return ENGINES.map(engine => `#engine[data-engine="${engine.id}"], #query-summary[data-engine="${engine.id}"] { --engine-color: ${engine.presentation.color}; --engine-tint: ${engine.presentation.tint}; }`).join('\n');
}
