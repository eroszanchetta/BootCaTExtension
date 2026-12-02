// Seed and restore through public modules, without rewriting application source.
const assert = require('node:assert/strict');

async function seedArchive(page, forceZIP64 = false) {
  return page.evaluate(async forceZIP64 => {
    const s = await import('./project-store.js'), { savePage } = await import('./page-store.js');
    const { makeProjectArchive } = await import('./portable-project.js');
    const project = { id: 'source', name: 'Energia 中文 à', language: 'none', nameConfirmed: true };
    await s.resetStoredProject(project.id, {}, project);
    await s.saveCorpusOptions(project.id,{languageDetector:'native'},0);
    await s.saveDraft(project.id, { seeds: 'ènergie\n中文', tuples: 'ènergie 中文', preparedQueries: ['ènergie 中文'], urls: 'https://example.test/html' });
    for (const [kind, content] of [['html', [60,112,62,195,168,60,47,112,62]], ['pdf', [37,80,68,70,45,0,255]], ['docx', [80,75,3,4,0,255]]]) {
      const url = `https://example.test/${kind}`, filename = `pages/00000${kind}.${kind}`;
      await s.saveDocument(project.id, { url, filename, outcome: 'downloaded' }, { url, filename, textFilename: `corpus/${kind}.txt`, extraction: { status: 'ok', warnings: [], characters: 8, text: 'original', ...(kind === 'pdf' ? { rawText: 'raw PDF layout' } : {}) } }, new Blob([new Uint8Array(content)]));
      if (kind === 'html') await s.saveEditedText(project.id, url, { filename, revision: 0 }, 'edited è 中文', { status: 'ok', warnings: [], characters: 11 });
    }
    await s.saveFailure(project.id, { url: 'https://failed.test/', outcome: 'error', error: '403' });
    await savePage({ id: 'queued', url: 'https://queued.test/', html: '<p>Pending è 中文</p>' }, project.id);
    const snapshot = await s.snapshotStoredProject(project), archive = await makeProjectArchive(snapshot, { forceZIP64 });
    return Array.from(new Uint8Array(await archive.arrayBuffer()));
  }, forceZIP64);
}

async function restoreArchive(page, bytes) {
  return page.evaluate(async bytes => {
    const s = await import('./project-store.js'), { openProjectArchive, restoredProjectSnapshot } = await import('./portable-project.js');
    // Exercise replacement as well as decoding; no preceding scenario seeds this.
    await s.resetStoredProject('receiver-existing', {}, { id: 'receiver-existing', name: 'Old project', language: 'none', nameConfirmed: true });
    await s.saveFailure('receiver-existing', { url: 'https://old-project.test/', outcome: 'error', error: 'Old failure' });
    const expected = (await s.storedProjectId()) ?? null;
    const snapshot = restoredProjectSnapshot(await openProjectArchive(new Blob([new Uint8Array(bytes)])));
    await s.replaceStoredProject(expected, snapshot, snapshot.project);
    const id = snapshot.project.id, state = await s.loadWorkspace(id);
    const extraction = state.items.find(item => item.url.endsWith('/html')).doc.extraction;
    return { detector:state.draft.languageDetector, name: snapshot.project.name, seeds: state.draft.seeds, entries: state.entries.length, extractionStatus: extraction.status, hasSelection: Object.hasOwn(extraction, 'included'),
      text: await (await s.readText(id, 'https://example.test/html')).text(), baseline: await (await s.readOriginalText(id, 'https://example.test/html')).text(), raw: await (await s.readRawText(id, 'https://example.test/pdf')).text(),
      pdf: Array.from(new Uint8Array(await (await s.readOriginal(id, 'pages/00000pdf.pdf')).arrayBuffer())), pending: (await s.snapshotStoredProject(snapshot.project)).stores.pages[0].html };
  }, bytes);
}

function assertRestored(result) {
  assert.deepEqual(result, { detector:'native', name: 'Energia 中文 à', seeds: 'ènergie\n中文', entries: 4, extractionStatus: 'ok', hasSelection: false, text: 'edited è 中文', baseline: 'original', raw: 'raw PDF layout', pdf: [37,80,68,70,45,0,255], pending: '<p>Pending è 中文</p>' });
}
module.exports = { seedArchive, restoreArchive, assertRestored };
