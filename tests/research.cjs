'use strict';
// Browser checks for the research article: figures, numbers, contents, downloads, print, phone, Bangla and dark mode.
//   BASE_URL=http://127.0.0.1:8000 node tests/research.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { chromium } = require('playwright');
const read = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || chromium.executablePath(), headless: true, args: ['--no-sandbox'] });
  const base = (process.env.BASE_URL || 'http://127.0.0.1:8000').replace(/\/$/, '');
  try {
    const context = await browser.newContext({ viewport: { width: 1360, height: 900 }, acceptDownloads: true }), errors = [], requests = [];
    const page = await context.newPage();
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('request', (r) => { const u = new URL(r.url()); requests.push(u.pathname); if (/^http/.test(u.protocol) && !['127.0.0.1', 'localhost'].includes(u.hostname)) errors.push('external: ' + u.href); });
    await page.goto(base + '/research.html');
    await page.waitForFunction(() => window.ResearchFigures);
    await page.evaluate(() => window.ResearchFigures.drawAll());

    // Every figure is drawn, captioned and numbered in order; every in-page link has a target.
    const figs = await page.$$eval('.plate', (f) => f.map((x) => [x.dataset.number, x.dataset.ready, x.querySelectorAll('.plate-body svg path, .plate-body svg rect').length, x.querySelector('figcaption strong').textContent]));
    assert.equal(figs.length, 10);
    figs.forEach(([n, ready, marks, title], i) => { assert.equal(n, String(i + 1)); assert.equal(ready, 'true'); assert.ok(marks > 3, title); assert.ok(title.startsWith(`Figure ${n}.`)); });
    assert.deepEqual(await page.$$eval('a[href^="#"]', (as) => as.map((a) => a.getAttribute('href').slice(1)).filter((id) => id && !document.getElementById(id) && id !== 'sources')), []);
    assert.equal(await page.$$eval('.plate-body svg', (all) => all.filter((s) => /NaN|undefined/.test(s.outerHTML)).length), 0);
    const ids = await page.$$eval('[id]', (e) => e.map((x) => x.id)); assert.equal(new Set(ids).size, ids.length, 'duplicate ids');

    // Numbers in the text and tables are those of the data files.
    const access = read('data/access/summary.json').national.access, floods = read('data/access/floods.json'), equity = read('data/access/equity-score.json');
    assert.deepEqual(await page.$$eval('.paper > h2', (h) => h.map((x) => x.textContent.trim())), ['1 Research questions', '2 Methods', '3 Results', '4 Discussion']);
    const text = await page.$$eval('.paper > p', (p) => p.map((x) => x.textContent).join(' '));
    for (const v of [access.public_hospital.within['5'], access.any_hospital.within['5'], access.primary_care.within['2']]) assert.ok(text.includes(v.toFixed(1) + '%'), String(v));
    assert.equal(await page.locator('#tab-floods tbody tr').count(), floods.events.length);
    const top = [...equity.districts].sort((a, b) => b.any_hospital.score - a.any_hospital.score)[0];
    assert.equal(await page.locator('#tab-equity tbody tr').first().locator('th').textContent(), top.name);
    assert.ok((await page.locator('#tab-equity tbody tr').first().textContent()).includes(top.any_hospital.score.toFixed(2)));

    // The appendix loads nothing heavy until a tool is opened.
    assert.ok(!requests.some((r) => /leaflet\.js|dghs\/index\.json|areas-upazila/.test(r)), 'the appendix loaded early');

    // Hovering a map names the area.
    const map = page.locator('#fig-access .plate-body'); await map.scrollIntoViewIfNeeded(); const box = await map.boundingBox();
    await page.mouse.move(box.x + 110, box.y + 200); await page.waitForSelector('.plate-tip:not([hidden])');
    assert.match(await page.textContent('.plate-tip'), /·.*:/);

    // Downloads: a PNG picture, and an SVG with the flood images inside it.
    for (const [fig, kind] of [['#fig-equity', 'png'], ['#fig-floods', 'svg']]) {
      const wait = page.waitForEvent('download'); await page.click(`${fig} [data-save="${kind}"]`); const file = await wait, bytes = fs.readFileSync(await file.path());
      if (kind === 'png') assert.deepEqual([...bytes.subarray(0, 4)], [137, 80, 78, 71]);
      else { const svg = bytes.toString(); assert.equal((svg.match(/href="data:image\/png/g) || []).length, 9); assert.doesNotMatch(svg, /href="\.\//); }
      assert.ok(bytes.length > 50000);
    }

    // Contents, Bangla, dark mode, phone widths.
    await page.click('.toc a[href="#r-equity"]'); await page.waitForFunction(() => document.querySelector('.toc a[aria-current]')?.getAttribute('href') === '#r-equity');
    await page.click('#language');
    assert.match(await page.textContent('#fig-equity svg'), /ময়মনসিংহ/); assert.match(await page.textContent('#fig-equity figcaption'), /^চিত্র ৮।/);
    assert.deepEqual(await page.$$eval('.paper > p, .paper > ul > li, .paper > ol > li, figcaption, .paper-table th', (e) => e.filter((x) => !/[\u0980-\u09FF]/.test(x.textContent)).map((x) => x.textContent).filter((t) => !/^(DGHS|p)?$/.test(t))), [], 'untranslated text');
    await page.click('#language'); await page.click('#theme');
    assert.ok(await page.$eval('#fig-provision svg', (s) => s.outerHTML.includes('#4fc08f')));
    await page.click('#theme');
    for (const width of [768, 390, 320]) {
      await page.setViewportSize({ width, height: 844 }); await page.waitForTimeout(400);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `overflow at ${width}`);
    }
    await page.click('.toc-toggle'); assert.ok(await page.isVisible('.toc a[href="#discussion"]'));
    assert.deepEqual(errors, []);
    const broken = await context.newPage(); await broken.route('**/data/research/figures.json', (r) => r.fulfill({ status: 503, body: '' }));
    await broken.goto(base + '/research.html'); await broken.waitForFunction(() => /could not be loaded/.test(document.querySelector('#fig-study').textContent));
    console.log('PASS: research article: 10 grouped figures, four sections, links, numbers from the data, lazy appendix, hover, PNG/SVG downloads, contents, Bangla, dark mode, phone widths and missing data.');
  } finally { await browser.close(); }
})().catch((e) => { console.error(e); process.exitCode = 1; });
