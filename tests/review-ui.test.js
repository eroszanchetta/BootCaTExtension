import { test } from 'node:test';
import assert from 'node:assert/strict';
import { IDBFactory } from 'fake-indexeddb';
import { extracted, workspace, waitFor } from './helpers/workspace.js';
import { readPortableZIP } from '../src/portable-zip.js';

test('Corpus Builder combines URL and status filters and opens pending, failed and ready items', async () => {
  globalThis.indexedDB = new IDBFactory();
  try {
    let recover = false;
    const ready = 'https://wikipedia.test/ready', review = 'https://wikipedia.test/review';
    const failed = 'https://wikipedia.test/failed', textless = 'https://example.test/no-text';
    const urls = [ready, failed, textless, review];
    const app = await workspace('review', {
      fetch: async url => {
        if (url === failed && !recover) throw new Error('HTTP 403');
        return { bytes: new Uint8Array([1]), contentType: 'text/html', finalURL: url, status: 200 };
      },
      extractor: async (_bytes, _type, { sourceURL }) =>
        sourceURL === textless ? { ...extracted(''), status: 'failed', warnings: ['No text.'] }
        : sourceURL === review ? extracted('Short') : extracted('Usable text'),
    });
    const store = await import('../src/project-store.js');
    await store.saveCorpusOptions('review', { minimumCharacters: 7 }, 0);
    await app.input('urls', urls.join('\n'));
    assert.deepEqual(app.itemRows().map(app.itemURL), urls);
    assert.deepEqual(app.itemRows().map(app.itemStatus), urls.map(() => 'pending'));
    await app.openItem(ready);
    assert.equal(app.get('preview-source').href, ready);
    assert.equal(app.get('preview-text').hidden, true);
    assert.match(app.get('preview-meta').textContent, /Pending/);
    await app.click('text-review-close');
    await app.click('start');
    assert.deepEqual(app.itemRows().map(app.itemStatus), ['ready', 'failed', 'extraction', 'review']);
    await app.input('corpus-url-filter', 'WIKIP');
    app.filterStatus('attention');
    assert.deepEqual(app.itemRows().map(app.itemURL), [failed, review]);
    assert.equal(app.get('urls-counter').textContent, '2 of 4 items');
    assert.equal(app.get('reset-corpus-filters').disabled, false);
    assert.equal(app.get('corpus-filter-icon').getAttribute('src'), 'icons/filter_off.svg');
    await app.click('reset-corpus-filters');
    assert.equal(app.get('reset-corpus-filters').disabled, true);
    assert.equal(app.get('corpus-filter-icon').getAttribute('src'), 'icons/filter.svg');
    assert.deepEqual(app.itemRows().map(app.itemURL), urls);
    await app.input('corpus-url-filter', 'WIKIP');
    app.filterStatus('attention');
    await app.openItem(failed);
    assert.match(app.get('preview-meta').textContent, /HTTP 403/);
    assert.equal(app.get('item-import').hidden, false);
    recover = true;
    await app.click('item-retry');
    await waitFor(() => !app.state().downloading);
    assert.deepEqual(app.fetched, [...urls, failed]);
    assert.deepEqual(app.itemRows().map(app.itemURL), [review]);
    await app.openItem(review);
    assert.equal(app.get('preview-text').value, 'Short');
    assert.match(app.get('preview-meta').textContent, /Too short/);
    await app.click('text-review-close');
    await app.click('export');
    const zip = await readPortableZIP(app.archive());
    assert.match(await zip.get('url_list.txt').text(), /wikipedia.test\/review/);
    await app.removeItem(app.itemRow(review));
    assert.deepEqual(app.itemRows(), []);
    await app.click('export');
    const changed = await readPortableZIP(app.archive());
    assert.deepEqual((await changed.get('url_list.txt').text()).trim().split('\n').sort(), [ready, failed].sort());
    assert.deepEqual((await changed.get('url_list_excluded.txt').text()).trim().split('\n').sort(), [textless, review].sort());
    app.filterStatus('deleted');
    assert.deepEqual(app.itemRows().map(app.itemURL), [review]);
    await app.removeItem(app.itemRow(review));
    app.filterStatus('');
    assert.equal(app.itemStatus(app.itemRow(review)), 'review');
    await app.click('export');
    const restored = await readPortableZIP(app.archive());
    assert.ok((await restored.get('url_list.txt').text()).split('\n').includes(review));
    assert.deepEqual((await restored.get('url_list_excluded.txt').text()).trim().split('\n'), [textless]);
    assert.equal((await store.loadWorkspace('review')).items.find(item => item.url === review).deleted, undefined);
  } finally { delete globalThis.indexedDB; }
});
