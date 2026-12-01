import { IDBFactory } from 'fake-indexeddb';
import { workspace, extracted, waitFor } from './helpers/workspace.js';
import * as storage from '../src/project-store.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { recoveryOutcome, preserveRecoveryInclusion } from '../src/recovery-feedback.js';
import { checkLanguage } from '../src/language-detection.js';
import { savePage } from '../src/page-store.js';
const deferred = () => {
  let resolve;
  const promise = new Promise((done) => {
    resolve = done;
  });
  return { promise, resolve };
};
const extraction = (patch) => ({
  status: 'ok',
  included: true,
  text: 'Recovered text.',
  characters: 15,
  warnings: [],
  ...patch,
});
const entry = (patch) => ({ doc: { extraction: extraction(patch) } });
test('recovery keeps success concise and explains language warnings and extraction failure', () => {
  assert.equal(recoveryOutcome(entry({}), 'PDF').message, 'Download recovered');
  const excluded = recoveryOutcome(entry({ included: false }), 'DOCX');
  assert.equal(excluded.tone, 'success');
  assert.equal(excluded.message, 'Download recovered');
  const warning = recoveryOutcome(
    entry({
      included: false,
      languageCheck: { outcome: 'mismatch', detected: 'eng', target: 'ita' },
    }),
    'PDF',
  );
  assert.equal(warning.tone, 'warning');
  assert.equal(warning.message, 'File imported · language review needed');
  const failed = recoveryOutcome(
    entry({ status: 'failed', warnings: ['Extraction timed out.'] }),
    'PDF',
  );
  assert.equal(failed.tone, 'warning');
  assert.equal(failed.message, 'File imported · text still unavailable');
  assert.doesNotMatch(failed.message, /successfully/);
});
test('known inclusion choices survive a new extraction, while failed or language-flagged defaults do not veto recovery', async () => {
  const next = preserveRecoveryInclusion(extraction({}), extraction({ included: false }));
  assert.equal((await checkLanguage(next, 'none')).included, false);
  assert.equal(
    preserveRecoveryInclusion(extraction({}), extraction({ status: 'failed', included: false }))
      .included,
    true,
  );
  assert.equal(
    preserveRecoveryInclusion(
      extraction({}),
      extraction({ included: false, languageCheck: { outcome: 'uncertain', accepted: false } }),
    ).included,
    true,
  );
});

test('Include anyway and bulk language review share resolution feedback without changing passive restores', async () => {
  globalThis.indexedDB = new IDBFactory();
  try {
    const feedback = [],
      english =
        'Renewable energy requires careful planning and reliable electricity networks. Technical terminology describes generation capacity, storage systems and distribution. Translators need clear examples of these expressions in context. '.repeat(
          4,
        );
    const app = await workspace('resolution', {
      language: 'ita',
      extractor: async () => extracted(english),
      onRecoveryFeedback: (value) => feedback.push(value),
    });
    await app.input('urls', 'https://example.org/a\nhttps://example.org/b\nhttps://example.org/c');
    await app.click('start');
    assert.equal(app.get('problem-results').children.length, 3);
    const accept = app
      .get('problem-results')
      .children[0].children[2].children.find((node) => node.textContent === 'Include anyway');
    await accept.handlers.click();
    assert.equal(app.get('document-import-status').textContent, 'Language warning accepted');
    assert.equal(feedback.length, 1);
    assert.equal(
      (await storage.loadWorkspace('resolution')).entries[0].doc.manualInterventions.includes(
        'language-override',
      ),
      true,
    );
    await app.input('project-language', 'none');
    await app.get('project-language').handlers.change();
    await app.click('recheck-language');
    assert.equal(app.get('problem-results').children.length, 0);
    assert.equal(feedback.length, 2);
    assert.equal(feedback[1].urls.length, 2);
    assert.equal(
      app.get('document-import-status').textContent,
      'Language review cleared (2 documents)',
    );
    const count = feedback.length;
    await app.focus();
    assert.equal(
      feedback.length,
      count,
      'passive metadata refresh does not repeat recovery feedback',
    );
  } finally {
    delete globalThis.indexedDB;
  }
});

test('recheck clears old grouped feedback, row messages and reveal targets before reading saved texts, without losing history', async () => {
  globalThis.indexedDB = new IDBFactory();
  const release = deferred(),
    began = deferred(),
    feedback = [];
  let hold = false,
    begins = 0,
    active;
  try {
    const english =
      'Renewable energy requires careful planning and reliable electricity networks. '.repeat(8);
    const app = await workspace('recheck-feedback', {
      language: 'ita',
      extractor: async () => extracted(english),
      onRecoveryFeedback: (value) => feedback.push(value),
      onRecoveryFeedbackBegin: () => begins++,
      storage: {
        ...storage,
        readText: async (...args) => {
          if (hold) {
            began.resolve();
            await release.promise;
          }
          return storage.readText(...args);
        },
      },
    });
    await app.input('urls', 'https://example.org/a\nhttps://example.org/b');
    await app.click('start');
    await app.input('project-language', 'none');
    await app.get('project-language').handlers.change();
    await app.click('recheck-language');
    assert.equal(feedback.at(-1).urls.length, 2);
    assert.match(app.get('document-import-status').textContent, /2 documents/);
    const savedBefore = await storage.loadWorkspace('recheck-feedback');
    await app.input('project-language', 'ita');
    await app.get('project-language').handlers.change();
    const previousBegins = begins;
    hold = true;
    active = app.click('recheck-language');
    await began.promise;
    assert.ok(begins > previousBegins, 'clear the old reveal action before rechecking begins');
    assert.equal(app.get('document-import-feedback').hidden, true);
    assert.equal(app.get('document-import-status').textContent, '');
    for (const row of app.get('results').children)
      assert.equal(
        row.children[1].children.some((node) => node.className === 'hint document-import-feedback'),
        false,
      );
    const count = feedback.length;
    release.resolve();
    await active;
    assert.equal(app.get('problem-results').children.length, 2);
    assert.equal(feedback.length, count);
    await app.focus();
    assert.equal(app.get('document-import-status').textContent, '');
    assert.equal(feedback.length, count);
    const savedAfter = await storage.loadWorkspace('recheck-feedback');
    for (const [index, value] of savedAfter.entries.entries()) {
      assert.deepEqual(
        value.doc.manualInterventions,
        savedBefore.entries[index].doc.manualInterventions,
      );
      assert.equal(value.record.filename, savedBefore.entries[index].record.filename);
      assert.equal(value.doc.extraction.languageCheck.target, 'ita');
      assert.equal(await (await storage.readText('recheck-feedback', value.url)).text(), english);
    }
  } finally {
    release.resolve();
    await active;
    delete globalThis.indexedDB;
  }
});

test('acknowledging Show clears only associated transient messages and passive refresh cannot replay them', async () => {
  globalThis.indexedDB = new IDBFactory();
  try {
    const feedback = [];
    let config;
    const app = await workspace('acknowledge-feedback', {
      onRecoveryFeedback: (value) => feedback.push(value),
      onRecoveryFeedbackInit: (value) => {
        config = value;
      },
      fetch: async () => {
        throw new Error('403');
      },
    });
    const urls = ['https://example.org/a', 'https://example.org/b'];
    await app.input('urls', urls.join('\n'));
    await app.click('start');
    for (const [index, url] of urls.entries()) {
      await savePage(
        { id: String(index), url, html: '<p>Recovered body</p>' },
        'acknowledge-feedback',
      );
      await app.notify({ captureRevision: { newValue: String(index) } });
    }
    const before = await storage.loadWorkspace('acknowledge-feedback');
    assert.equal(feedback.at(-1).url, urls[1]);
    config.onAcknowledged(feedback.at(-1));
    assert.equal(app.get('document-import-feedback').hidden, true);
    assert.equal(app.get('document-import-status').textContent, '');
    assert.equal(
      app
        .get('results')
        .children[0].children[1].children.some(
          (node) => node.className === 'hint document-import-feedback',
        ),
      true,
    );
    assert.equal(
      app
        .get('results')
        .children[1].children[1].children.some(
          (node) => node.className === 'hint document-import-feedback',
        ),
      false,
    );
    const count = feedback.length;
    await app.focus();
    assert.equal(feedback.length, count);
    assert.equal(app.get('document-import-feedback').hidden, true);
    assert.deepEqual((await storage.loadWorkspace('acknowledge-feedback')).entries, before.entries);
  } finally {
    delete globalThis.indexedDB;
  }
});

test('a newly captured page with a language issue reports its committed warning during an unrelated download', async () => {
  globalThis.indexedDB = new IDBFactory();
  const release = deferred();
  let active;
  try {
    const feedback = [],
      app = await workspace('capture-warning-feedback', {
        language: 'ita',
        onRecoveryFeedback: (value) => feedback.push(value),
        fetch: async (url) => {
          await release.promise;
          return {
            bytes: new Uint8Array([1]),
            contentType: 'text/html',
            finalURL: url,
            status: 200,
          };
        },
      });
    await app.input('urls', 'https://example.org/blocked');
    active = app.click('start');
    await waitFor(() => app.fetched.length === 1);
    await savePage(
      { id: 'warning', url: 'https://example.org/captured', html: '<p>Captured body</p>' },
      'capture-warning-feedback',
    );
    await app.notify({ captureRevision: { newValue: 'warning' } });
    assert.equal(app.state().downloading, true);
    assert.equal(
      app.get('document-import-status').textContent,
      'Page saved · language review needed',
    );
    assert.equal(feedback.at(-1).tone, 'warning');
    assert.equal(feedback.at(-1).url, 'https://example.org/captured');
    assert.equal(app.get('problem-results').children.length, 1);
  } finally {
    release.resolve();
    await active;
    delete globalThis.indexedDB;
  }
});

test('passive reassessment and external deletion remove stale row feedback without replaying a Show target', async () => {
  globalThis.indexedDB = new IDBFactory();
  try {
    const feedback = [],
      app = await workspace('passive-feedback', {
        onRecoveryFeedback: (value) => feedback.push(value),
        fetch: async () => {
          throw new Error('403');
        },
      });
    const url = 'https://example.org/passive';
    await app.input('urls', url);
    await app.click('start');
    await savePage({ id: 'passive-first', url, html: '<p>Recovered body</p>' }, 'passive-feedback');
    await app.notify({ captureRevision: { newValue: 'first' } });
    assert.equal(app.get('document-import-status').textContent, 'Download recovered');
    const current = (await storage.readDownloadTarget('passive-feedback', url)).entry;
    await storage.saveLanguageCheck(
      'passive-feedback',
      url,
      current.doc.filename,
      { outcome: 'mismatch', target: 'ita', detected: 'eng', accepted: false },
      false,
      { manualRecheck: true },
    );
    const count = feedback.length;
    await app.focus();
    assert.equal(app.get('problem-results').children.length, 1);
    assert.equal(app.get('document-import-feedback').hidden, true);
    assert.equal(
      app
        .get('problem-results')
        .children[0].children[1].children.some(
          (node) => node.className === 'hint document-import-feedback',
        ),
      false,
    );
    assert.equal(feedback.length, count);
    await storage.removeDocument('passive-feedback', url);
    await app.focus();
    assert.equal(app.get('problem-results').children.length, 0);
    assert.equal(app.get('document-import-status').textContent, '');
    assert.equal(feedback.length, count);
  } finally {
    delete globalThis.indexedDB;
  }
});

test('a capture committed by another workspace reports once during a blocked download, and stale capture receipts cannot return', async () => {
  globalThis.indexedDB = new IDBFactory();
  const release = deferred();
  let active;
  try {
    const id = 'remote-capture-feedback',
      url = 'https://example.org/remote-capture';
    await storage.ensureStoredProject(id);
    await storage.saveFailure(id, { url, outcome: 'error', error: '403' });
    const events = [],
      feedback = [];
    let config;
    const owner = await workspace(id, {
      navigator: { locks: navigator.locks },
      onWorkspaceRevision: (value) => events.push(value),
    });
    const receiver = await workspace(id, {
      navigator: { locks: navigator.locks },
      onRecoveryFeedback: (value) => feedback.push(value),
      onRecoveryFeedbackInit: (value) => {
        config = value;
      },
      fetch: async (value) => {
        await release.promise;
        return {
          bytes: new Uint8Array([1]),
          contentType: 'text/html',
          finalURL: value,
          status: 200,
        };
      },
    });
    await receiver.input('urls', 'https://example.org/blocked\n' + url);
    active = receiver.click('start');
    await waitFor(() => receiver.fetched.length === 1);
    await savePage(
      { id: 'remote-capture-id', url, html: '<p>Recovered in the other window</p>' },
      id,
    );
    await owner.notify({ captureRevision: { newValue: 'capture' } });
    const event = events.find((value) => value.captureFeedback);
    assert.ok(event, 'the owning window publishes the committed capture outcome');
    await receiver.notify({ workspaceRevision: { newValue: event } });
    assert.equal(receiver.state().downloading, true);
    assert.equal(receiver.get('document-import-status').textContent, 'Download recovered');
    assert.equal(feedback.at(-1).url, url);
    assert.equal(feedback.length, 1);
    config.onAcknowledged(feedback[0]);
    await receiver.notify({ workspaceRevision: { newValue: event } });
    await receiver.focus();
    assert.equal(receiver.get('document-import-feedback').hidden, true);
    assert.equal(
      feedback.length,
      1,
      'duplicate events and passive refresh cannot replay an acknowledged capture',
    );
    const current = (await storage.readDownloadTarget(id, url)).entry;
    await storage.saveEditedText(
      id,
      url,
      { filename: current.doc.filename, revision: 0 },
      'Later manual text',
      { ...current.doc.extraction, text: undefined, textSource: 'manual', characters: 17 },
    );
    const laterFeedback = [],
      later = await workspace(id, { onRecoveryFeedback: (value) => laterFeedback.push(value) });
    await later.notify({ workspaceRevision: { newValue: event } });
    assert.equal(later.get('document-import-status').textContent, '');
    assert.equal(laterFeedback.length, 0, 'an old capture event cannot describe newer text');
    await later.reset();
    await later.notify({ workspaceRevision: { newValue: event } });
    assert.equal(laterFeedback.length, 0, 'project teardown rejects the old capture event');
  } finally {
    release.resolve();
    await active;
    delete globalThis.indexedDB;
  }
});

test('an inactive workspace ignores unrelated storage changes and removed workspace notices', async () => {
  globalThis.indexedDB = new IDBFactory();
  try {
    const app = await workspace(null);
    await app.notify({ captureRevision: { newValue: 'other-project' } });
    await app.notify({ workspaceRevision: { oldValue: { projectId: 'closed-project' } } });
    await app.notify({
      workspaceRevision: {
        newValue: { projectId: 'other-project', captureFeedback: { captureId: 'old' } },
      },
    });
    assert.equal(app.state().ready, false);
    assert.equal(app.get('document-import-status').textContent, '');
    assert.match(app.get('status').textContent, /No active project/);
  } finally {
    delete globalThis.indexedDB;
  }
});

test('another window clearing a language warning also clears its old recovery warning and reveal target', async () => {
  globalThis.indexedDB = new IDBFactory();
  try {
    const feedback = [],
      app = await workspace('remote-warning-cleared', {
        language: 'ita',
        onRecoveryFeedback: (value) => feedback.push(value),
        fetch: async () => {
          throw new Error('403');
        },
      });
    const url = 'https://example.org/warning';
    await app.input('urls', url);
    await app.click('start');
    await savePage(
      { id: 'warning-capture', url, html: '<p>Captured body</p>' },
      'remote-warning-cleared',
    );
    await app.notify({ captureRevision: { newValue: 'warning' } });
    assert.equal(
      app.get('document-import-status').textContent,
      'Page saved · language review needed',
    );
    const current = (await storage.readDownloadTarget('remote-warning-cleared', url)).entry;
    await storage.saveLanguageCheck(
      'remote-warning-cleared',
      url,
      current.doc.filename,
      { outcome: 'disabled', target: 'none', checkedAt: 'later' },
      true,
      { manualRecheck: true },
    );
    const count = feedback.length;
    await app.focus();
    assert.equal(app.get('results').children.length, 1);
    assert.equal(app.get('document-import-feedback').hidden, true);
    assert.equal(app.get('document-import-status').textContent, '');
    assert.equal(feedback.length, count);
  } finally {
    delete globalThis.indexedDB;
  }
});
