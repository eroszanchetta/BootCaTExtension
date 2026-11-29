import { test } from 'node:test';
import assert from 'node:assert/strict';
import { initDownloadFeedbackUI } from '../src/download-feedback-ui.js';
import { DOWNLOAD_FEEDBACK_KEY } from '../src/download-feedback.js';

class Node extends EventTarget {
  setAttribute(key, value) { this[key] = value; }
  getAttribute(key) { return this[key]; }
  focus() { throw new Error('A destroyed controller must not move focus'); }
}
test('download feedback removes subscriptions and ignores an in-flight dismissal after project teardown', async () => {
  const previous = { document: globalThis.document, chrome: globalThis.chrome }, nodes = new Map(), listeners = new Set(); let release;
  const get = id => { if (!nodes.has(id)) nodes.set(id, new Node()); return nodes.get(id); };
  globalThis.document = { getElementById: get, querySelector: () => get('navigation') };
  globalThis.chrome = { runtime: { sendMessage: async message => message.type === 'get-download-feedback' ? { ok: true, feedback: null } : new Promise(resolve => { release = resolve; }) }, storage: { onChanged: { addListener: fn => listeners.add(fn), removeListener: fn => listeners.delete(fn) } } };
  try {
    const ui = initDownloadFeedbackUI({ getProjectId: () => 'project' }); await Promise.resolve(); await Promise.resolve();
    const listener = [...listeners][0];
    listener({ [DOWNLOAD_FEEDBACK_KEY]: { newValue: { projectId: 'project', runId: 'run', state: 'finished', total: 1, processed: 1, remainingIssues: 0 } } }, 'local');
    get('dismiss-download-feedback').dispatchEvent(new Event('click')); assert.ok(release);
    ui.destroy(); assert.equal(listeners.size, 0); assert.equal(get('download-feedback-strip').hidden, true);
    release({ ok: false, error: 'Late error' }); await Promise.resolve(); await Promise.resolve();
    listener({ [DOWNLOAD_FEEDBACK_KEY]: { newValue: { projectId: 'project', state: 'running' } } }, 'local');
    assert.equal(get('download-feedback-summary').textContent, ''); assert.equal(get('download-feedback-strip').hidden, true);
    get('dismiss-download-feedback').dispatchEvent(new Event('click')); assert.equal(listeners.size, 0);
  } finally { globalThis.document = previous.document; if (previous.chrome) globalThis.chrome = previous.chrome; else delete globalThis.chrome; }
});
