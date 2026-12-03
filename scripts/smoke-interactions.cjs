const assert = require('node:assert/strict');
const { chromium, firefox } = require('playwright');
const { resolve } = require('node:path');
const { withStaticServer, withBrowserPages, runScenarios } = require('./browser/harness.cjs');

// Isolated controller checks complement the complete extension workflows. Use
// the real production CSS and modules, with no preceding scenario's UI state.
const markup = `<!doctype html><html><head><link rel="stylesheet" href="/src/styles.css"></head><body>
<header class="workspace-header" style="height:65px;position:sticky;top:0;background:white;z-index:5"><a href="#review-section">Corpus Builder</a></header>
<input id="typing" aria-label="Keep typing"><button id="show-imported-document" hidden>Show document</button>
<section id="project-section"><details class="workspace-panel"><summary>Project</summary><span id="export-focus-area"><button id="export">Export corpus</button></span></details></section>
<div style="height:900px"></div>
<section id="review-section"><details class="workspace-panel"><summary>Corpus Builder</summary>
<ol id="url-items"><li id="row-a"><div class="url-item">A</div></li><li id="row-b"><div class="url-item">B</div></li></ol>
</details></section><div style="height:900px"></div>
<dialog id="editor"><form method="dialog"><button id="editor-close">Close</button></form></dialog>
<dialog id="decision"><form method="dialog"><button value="cancel">Cancel</button><button value="confirm">Continue</button></form></dialog>
</body></html>`;

async function pages(run) {
  await withStaticServer(resolve(__dirname, '..'), async origin => {
    // A routed document keeps the module and stylesheet requests on a real origin.
    await withBrowserPages([chromium, firefox], origin + '/src/styles.css', async browsers => {
      for (const page of browsers) {
        await page.route('**/interactions.html', route => route.fulfill({ contentType: 'text/html', body: markup }));
        await page.goto(origin + '/interactions.html');
        await page.evaluate(async () => {
          const { initRecoveryFeedback } = await import('/src/recovery-feedback.js');
          const { beginWorkspaceNavigation } = await import('/src/ui-effects.js');
          const { initWorkspaceSections, openWorkspaceSection } = await import('/src/workspace-sections.js');
          const { initExportReveal } = await import('/src/export-reveal.js');
          const { dialogDecision } = await import('/src/dialog-session.js');
          window.sections = initWorkspaceSections();
          window.navigate = openWorkspaceSection;
          window.cancelReveal = beginWorkspaceNavigation;
          window.rows = new Map(['a', 'b'].map(key => [key, document.getElementById('row-' + key)]));
          window.reveals = [];
          for (const row of rows.values()) row.scrollIntoView = options => reveals.push({ id: row.id, options });
          window.feedback = initRecoveryFeedback({ getRow: key => rows.get(key), isBlocked: () => !!document.querySelector('dialog[open]') });
          window.exportReveal = initExportReveal({ canReveal: () => true, openSection: openWorkspaceSection });
          window.dialogDecision = dialogDecision;
          document.getElementById('typing').focus();
        });
        await run(page);
      }
    });
  });
}
const scenarios = [
  { name: 'recovery-dialog-overlap-and-row-replacement', run: () => pages(async page => {
    await page.evaluate(() => {
      document.getElementById('editor').showModal();
      feedback.show({ url: 'a', tone: 'success' }); feedback.show({ url: 'b', tone: 'warning' });
    });
    assert.equal(await page.evaluate(() => reveals.length), 0, 'modal defers navigation');
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => rows.get('b').classList.contains('recovery-attention'));
    assert.deepEqual(await page.evaluate(() => reveals.map(value => value.id)), ['row-b'], 'only latest pending recovery is revealed');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'typing', 'native dialog restoration survives automatic recovery');
    await page.evaluate(() => {
      const old = rows.get('b'), replacement = old.cloneNode(true);
      replacement.className = ''; old.replaceWith(replacement); window.previousRow = old;
      rows.set('b', replacement); feedback.apply(replacement, 'b');
    });
    assert.equal(await page.evaluate(() => previousRow.classList.contains('recovery-attention')), false);
    assert.equal(await page.locator('#row-b').evaluate(row => row.classList.contains('recovery-attention')), true);
    await page.waitForFunction(() => !rows.get('b').classList.contains('recovery-attention'));
    assert.equal(await page.evaluate(() => reveals.length), 1, 'passive row refresh does not navigate');
    await page.evaluate(() => {
      feedback.show({ url: 'a', tone: 'success' }); feedback.destroy();
      document.getElementById('show-imported-document').click();
      document.getElementById('editor').showModal(); document.getElementById('editor').close();
    });
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    assert.equal(await page.evaluate(() => reveals.length), 1, 'project teardown cancels queued reveal and removes listeners');
  }) },
  { name: 'narrow-reduced-motion-export-and-recovery', run: () => pages(async page => {
    await page.setViewportSize({ width: 390, height: 700 }); await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.evaluate(() => feedback.show({ url: 'a', tone: 'success' }));
    await page.waitForFunction(() => rows.get('a').classList.contains('recovery-success'));
    assert.equal(await page.locator('#row-a .url-item').evaluate(td => getComputedStyle(td).animationName), 'none');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'typing');
    await page.evaluate(() => exportReveal.show());
    await page.waitForFunction(() => document.activeElement.id === 'export');
    assert.equal(await page.evaluate(() => reveals.at(-1).options.behavior), 'instant');
    assert.equal(await page.locator('#export-focus-area').evaluate(el => el.classList.contains('export-highlight')), true);
    await page.waitForFunction(() => !document.getElementById('export-focus-area').classList.contains('export-highlight') && !rows.get('a').classList.contains('recovery-success'));
    await page.evaluate(() => { exportReveal.show(); exportReveal.show(); exportReveal.destroy(); exportReveal.show(); });
    assert.equal(await page.locator('#export-focus-area').evaluate(el => el.classList.contains('export-highlight')), false);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  }) },
  { name: 'smooth-navigation-replacement-and-modal-wheel', run: () => pages(async page => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.evaluate(() => {
      navigate('review-section', { scroll: true });
      navigate('project-section', { scroll: true });
    });
    await page.waitForFunction(() => document.querySelector('#project-section').getBoundingClientRect().top < 170);
    await page.evaluate(() => {
      document.querySelector('#editor').showModal();
      feedback.show({ url: 'a', tone: 'success' });
      navigate('project-section', { scroll: true });
      document.querySelector('#editor').close();
    });
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    assert.deepEqual(await page.evaluate(() => reveals), [], 'new navigation replaces a deferred recovery reveal');
    await page.evaluate(() => feedback.show({ url: 'b', tone: 'success' }));
    await page.waitForFunction(() => reveals.length === 1);

    await page.evaluate(() => {
      window.scrollTo({ top: 0, behavior: 'instant' });
      navigate('review-section', { scroll: true });
    });
    await page.waitForFunction(() => scrollY > 0 && document.querySelector('#review-section').getBoundingClientRect().top > 250, null, { polling: 'raf' });
    const stoppedAt = await page.evaluate(() => { cancelReveal(); return scrollY; });
    await page.waitForTimeout(600);
    assert.ok(Math.abs(await page.evaluate(() => scrollY) - stoppedAt) <= 1, 'cancel stops an in-progress scroll');

    const before = await page.evaluate(() => {
      scrollTo({ top: 400, behavior: 'instant' });
      const dialog = document.querySelector('#editor');
      dialog.style.cssText = 'height: 200px; width: 280px; overflow: auto;';
      dialog.querySelector('form').style.minHeight = '1000px';
      const position = scrollY;
      dialog.showModal();
      return position;
    });
    await page.mouse.move(10, 250);
    await page.mouse.wheel(0, 400);
    const editor = page.locator('#editor');
    const box = await editor.boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.wheel(0, 400);
    await page.waitForFunction(() => document.querySelector('#editor').scrollTop > 0);
    await editor.evaluate(dialog => { dialog.scrollTop = dialog.scrollHeight; });
    await page.mouse.wheel(0, 400);
    await page.waitForTimeout(150);
    assert.equal(await page.evaluate(() => scrollY), before, 'wheel input outside and at the dialog edge stays off the workspace');
    await page.keyboard.press('Escape');
    assert.equal(await page.evaluate(() => scrollY), before, 'closing the dialog preserves position');
    await page.mouse.move(10, 250);
    await page.mouse.wheel(0, 400);
    await page.waitForFunction(y => scrollY > y, before);
  }) },
  { name: 'section-summary-matches-menu-scroll', run: () => pages(async page => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const section = page.locator('#review-section');
    const summary = section.locator('summary');
    await page.locator('.workspace-header a').click();
    await page.waitForFunction(() => Math.abs(document.querySelector('#review-section').getBoundingClientRect().top - parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop)) < 2);
    const menuTop = await section.evaluate(element => element.getBoundingClientRect().top);
    await summary.click();
    assert.equal(await section.locator('details').evaluate(panel => panel.open), false);
    await page.evaluate(() => scrollBy(0, -180));
    await summary.press('Enter');
    await page.waitForFunction(top => Math.abs(document.querySelector('#review-section').getBoundingClientRect().top - top) < 2, menuTop);
    assert.equal(await summary.evaluate(element => element === document.activeElement), true);
  }) },
  { name: 'dialog-keyboard-decisions-and-focus-restoration', run: () => pages(async page => {
    await page.evaluate(() => {
      const dialog = document.getElementById('decision'); window.cleanups = 0;
      window.openDecision = () => { window.decision = null; dialogDecision(dialog, { focus: dialog.querySelector('button'), cleanup: () => cleanups++ }).then(value => { window.decision = value; }); };
      openDecision();
    });
    assert.equal(await page.locator('#decision button').first().evaluate(el => el === document.activeElement), true);
    await page.keyboard.press('Tab'); await page.keyboard.press('Enter');
    await page.waitForFunction(() => decision === true);
    assert.equal(await page.evaluate(() => document.activeElement.id), 'typing');
    await page.evaluate(() => openDecision()); await page.keyboard.press('Escape');
    await page.waitForFunction(() => decision === false);
    assert.equal(await page.evaluate(() => cleanups), 2);
    assert.equal(await page.evaluate(() => document.activeElement.id), 'typing');
  }) }
];
runScenarios(scenarios, process.argv.slice(2)).catch(error => { console.error(error); process.exitCode = 1; });
