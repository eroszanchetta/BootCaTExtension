// Each scenario owns fresh browser contexts and an independent imported project.
const { chromium, firefox } = require('playwright');
const { resolve } = require('node:path');
const { withStaticServer, withTemporaryDirectory, withBrowserPages, runScenarios } = require('./browser/harness.cjs');
const { seedArchive, restoreArchive, assertRestored } = require('./browser/portable-fixtures.cjs');
const { checkProjectDownload } = require('./browser/portable-download.cjs');

const scenarios = [
  { name: 'chromium-to-firefox', engines: [chromium, firefox], zip64: false },
  { name: 'firefox-to-chromium-zip64', engines: [firefox, chromium], zip64: true },
  { name: 'chromium-project-download', engines: [firefox, chromium], download: 'Chromium' },
  { name: 'firefox-project-download', engines: [chromium, firefox], download: 'Firefox' }
].map(scenario => ({ name: scenario.name, run: () =>
  withTemporaryDirectory('bootcat-portable-', downloads =>
    withStaticServer(resolve(__dirname, '../src'), origin =>
      withBrowserPages(scenario.engines, `${origin}/about.html`, async pages => {
        const bytes = await seedArchive(pages[0], scenario.zip64);
        assertRestored(await restoreArchive(pages[1], bytes));
        if (scenario.download) await checkProjectDownload({ page: pages[1], name: scenario.download, origin, downloads });
      })))
}));
runScenarios(scenarios, process.argv.slice(2)).catch(error => { console.error(error); process.exitCode = 1; });
