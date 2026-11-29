const { createServer } = require('node:http');
const { readFile, mkdtemp, rm } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { resolve, extname, join, sep } = require('node:path');

async function withTemporaryDirectory(prefix, run) {
  const directory = await mkdtemp(join(tmpdir(), prefix));
  try { return await run(directory); }
  finally { await rm(directory, { recursive: true, force: true }); }
}

async function withStaticServer(root, run) {
  root = resolve(root);
  const server = createServer(async (request, response) => {
    try {
      const path = resolve(root, '.' + new URL(request.url, 'http://localhost').pathname);
      if (!path.startsWith(root + sep)) { response.writeHead(404); response.end(); return; }
      const body = await readFile(path);
      response.setHeader('Content-Type', ({ '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.html': 'text/html' })[extname(path)] || 'application/octet-stream');
      response.end(body);
    } catch { response.writeHead(404); response.end(); }
  });
  try {
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(0, '127.0.0.1', resolve);
    });
    return await run(`http://127.0.0.1:${server.address().port}`);
  } finally {
    server.closeAllConnections();
    await new Promise((resolve, reject) => server.close(error => {
      if (error && error.code !== 'ERR_SERVER_NOT_RUNNING') reject(error); else resolve();
    }));
  }
}

async function withBrowserPages(engines, url, run) {
  const browsers = [], pages = [];
  try {
    for (const engine of engines) {
      const browser = await engine.launch({ headless: true });
      browsers.push(browser);
      const context = await browser.newContext({ acceptDownloads: true });
      const page = await context.newPage();
      await page.goto(url);
      pages.push(page);
    }
    return await run(pages);
  } finally {
    // Attempt every cleanup even if launching another browser or closing one fails.
    const closed = await Promise.allSettled(browsers.map(browser => browser.close()));
    const errors = closed.filter(result => result.status === 'rejected').map(result => result.reason);
    // Preserve M1's explicit policy: failed browser cleanup must fail the scenario.
    // eslint-disable-next-line no-unsafe-finally
    if (errors.length) throw new AggregateError(errors, 'Browser cleanup failed');
  }
}

async function runScenarios(scenarios, names = []) {
  if (names.length === 1 && names[0] === '--list') {
    for (const scenario of scenarios) console.log(scenario.name);
    return;
  }
  for (const name of names) {
    if (!scenarios.some(scenario => scenario.name === name)) throw new Error(`Unknown scenario: ${name}`);
  }
  const selected = names.length ? scenarios.filter(scenario => names.includes(scenario.name)) : scenarios;
  for (const scenario of selected) {
    console.log(`RUN ${scenario.name}`);
    try { await scenario.run(); }
    catch (error) { throw new Error(`FAIL ${scenario.name}: ${error.message}`, { cause: error }); }
    console.log(`PASS ${scenario.name}`);
  }
}

module.exports = { withTemporaryDirectory, withStaticServer, withBrowserPages, runScenarios };
