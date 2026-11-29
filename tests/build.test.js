import { enginePaletteCSS } from '../src/search-engines/registry.js';
import { assertPDFJSStoreBuild, PDFJS_STORE_SHA256, sha256 } from '../scripts/pdfjs-store-build.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build, ROOT } from '../scripts/build.mjs';

async function list(root, prefix = '') {
  let paths = [];
  for (const entry of await readdir(join(root, prefix), { withFileTypes: true })) {
    const path = prefix ? `${prefix}/${entry.name}` : entry.name;
    paths.push(...(entry.isDirectory() ? await list(root, path) : [path]));
  }
  return paths.sort();
}
test('both builds contain identical shared files and separate valid manifests', async () => {
  const outputRoot = await mkdtemp(join(tmpdir(), 'bootcat-build-'));
  try {
    const chromium = await build('chromium', { outputRoot });
    const firefox = await build('firefox', { outputRoot });
    const manifests = await Promise.all([chromium, firefox].map(async dir => JSON.parse(await readFile(join(dir, 'manifest.json'), 'utf8'))));
    const [c, f] = manifests;
    const packageInfo = JSON.parse(await readFile(join(ROOT, 'package.json'), 'utf8'));
    assert.equal(c.version, packageInfo.version); assert.equal(f.version, packageInfo.version);
    const pdfFiles = await list(join(chromium, 'vendor/pdfjs'));
    assert.deepEqual(pdfFiles.filter(path => path.endsWith('.mjs')).sort(), ['pdf.mjs', 'pdf.worker.mjs']);
    const pdfModule = await readFile(join(chromium, 'vendor/pdfjs/pdf.mjs'), 'utf8');
    assert.ok(pdfModule.includes('6.5.438'), 'bundled PDF library must be the patched pinned release');
    for (const name of ['pdf.mjs', 'pdf.worker.mjs']) {
      const source = await readFile(join(chromium, 'vendor/pdfjs', name), 'utf8');
      assertPDFJSStoreBuild(source, name); assert.equal(sha256(source), PDFJS_STORE_SHA256[name]);
    }
    assert.match(await readFile(join(chromium, 'vendor/pdfjs/README-BootCaT.md'), 'utf8'), /2\.0\.1/);
    assert.equal(c.manifest_version, 3); assert.equal(f.manifest_version, 3);
    assert.deepEqual(c.background, { service_worker: 'background.js', type: 'module' });
    assert.deepEqual(f.background, { scripts: ['background.js'], type: 'module' });
    assert.equal(c.browser_specific_settings, undefined);
    assert.equal(f.minimum_chrome_version, undefined);
    assert.equal(f.browser_specific_settings.gecko.strict_min_version, '140.0');
    assert.equal(f.browser_specific_settings.gecko.id, 'bootcat-extension@bootcat.dipintra.it');
    assert.equal(f.incognito, 'not_allowed');
    assert.equal(f.name, f.name.trim());
    assert.equal(Object.hasOwn(f.browser_specific_settings, 'gecko_android'), false, 'Do not declare untested Android support');
    assert.deepEqual(f.browser_specific_settings.gecko.data_collection_permissions, {
      required: ['browsingActivity', 'searchTerms', 'websiteContent']
    });
    const source = await list(join(ROOT, 'src'));
    for (const dir of [chromium, firefox]) {
      const generated = (await list(dir)).filter(path => !path.startsWith('vendor/pdfjs/'));
      assert.deepEqual(generated, [...source, 'manifest.json', 'LICENSE.txt', 'NOTICE.txt'].sort());
      for (const file of ['pdf.mjs', 'pdf.worker.mjs', 'LICENSE', 'cmaps/Adobe-Japan1-UCS2.bcmap', 'standard_fonts/LICENSE_FOXIT', 'standard_fonts/LICENSE_LIBERATION']) await readFile(join(dir, 'vendor/pdfjs', file));
      assert.match(manifests[0].content_security_policy.extension_pages, /worker-src 'self'/);
      for (const name of ['LICENSE', 'NOTICE']) assert.deepEqual(await readFile(join(dir, name + '.txt')), await readFile(join(ROOT, name)));
      for (const path of source.filter(path => !['floating-control.js', 'styles.css'].includes(path))) assert.deepEqual(await readFile(join(dir, path)), await readFile(join(ROOT, 'src', path)), path);
      const sourceStyles = await readFile(join(ROOT, 'src/styles.css'), 'utf8');
      assert.equal(await readFile(join(dir, 'styles.css'), 'utf8'), sourceStyles.replace('/* Search-engine palette generated from packaged adapter definitions. */', enginePaletteCSS()));
      for (const file of [c.action.default_popup, ...Object.values(c.icons), 'extension-api.js', 'vendor/Readability.js', 'vendor/Defuddle.js']) await readFile(join(dir, file));
    }
    const floating = await readFile(join(chromium, 'floating-control.js'), 'utf8');
    assert.ok(!floating.includes('const mascot = null;')); assert.ok(floating.includes('0 0 600 741'));
    assert.deepEqual(await readFile(join(chromium, 'floating-control.js')), await readFile(join(firefox, 'floating-control.js')));
    for (const path of await list(join(chromium, 'vendor/pdfjs'))) assert.deepEqual(await readFile(join(chromium, 'vendor/pdfjs', path)), await readFile(join(firefox, 'vendor/pdfjs', path)), path);
    await build('chromium', { outputRoot, includeTests: true });
    await readFile(join(chromium, 'tests/browser-tests.html'));
    await build('chromium', { outputRoot });
    assert.ok(!(await list(chromium)).some(p => p.startsWith('tests/')));
    // Rebuilding one target does not erase the other target's output.
    await readFile(join(firefox, 'manifest.json'));
    await assert.rejects(build('../src', { outputRoot }), /Unknown target/);
  } finally { await rm(outputRoot, { recursive: true, force: true }); }
});
