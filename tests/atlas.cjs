// Browser checks for the site-wide language switch, navigation and the old Distance page redirect.
//   BASE_URL=http://127.0.0.1:8000 node tests/atlas.cjs
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const base = process.env.BASE_URL || 'http://127.0.0.1:8000';
// Basemap tiles are the only external requests the Distance page may make; tests answer them with a blank PNG.
const TILE_HOSTS = /(^|\.)(tile\.openstreetmap\.org|tile\.opentopomap\.org)$/;
const BLANK_PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=', 'base64');
const PAGES = ['index.html', 'research.html', 'helplines.html'];

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || (fs.existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : chromium.executablePath()), headless: true, args: ['--no-sandbox'] });
  const errors = [];
  const watch = (page, allowExternal = false) => {
    page.on('pageerror', (e) => errors.push(`${page.url()} pageerror: ${e.message}`));
    // Pages with an OpenStreetMap basemap may fail to fetch tiles offline; script errors still count.
    page.on('console', (m) => { if (m.type() === 'error' && !(allowExternal && /Failed to load resource/.test(m.text()))) errors.push(`${page.url()} console: ${m.text()}`); });
    if (!allowExternal) page.on('request', (r) => { const u = new URL(r.url()); if (u.origin !== new URL(base).origin && !TILE_HOSTS.test(u.hostname)) errors.push('external request: ' + u.href); });
  };
  const context = await browser.newContext({ viewport: { width: 1360, height: 900 }, acceptDownloads: true });
  await context.route((url) => TILE_HOSTS.test(url.hostname), (route) => route.fulfill({ contentType: 'image/png', body: BLANK_PNG }));

  // The former tabs are parts of the research article: old links redirect to the matching section.
  for (const [from, to] of [['atlas.html', 'map-section'], ['overview.html', 'explore-registry'], ['statistics.html', 'r-provision'], ['analysis.html#maps', 'explore-tiers'], ['accessibility.html', 'r-access'], ['accessibility.html#travel', 'r-access'], ['accessibility.html#clusters', 'fig-inequality'], ['accessibility.html#floods', 'r-floods']]) {
    const moved = await context.newPage();
    watch(moved);
    await moved.goto(`${base}/${from}`);
    await moved.waitForURL(new RegExp(`research\\.html#${to}$`));
    await moved.close();
  }

  const page = await context.newPage();
  watch(page);
  await page.goto(base + '/research.html#explore-areas');
  await page.evaluate(() => localStorage.removeItem('shasthopath-language'));
  await page.reload();
  await page.waitForSelector('#atlas-content:not([hidden])', { timeout: 30000 });

  // Language: switch, persist across pages, every page translated.
  await page.click('#language');
  assert.equal(await page.getAttribute('html', 'lang'), 'bn');
  assert.equal(await page.textContent('h1'), 'বাংলাদেশে স্বাস্থ্যসেবায় ভৌগোলিক প্রবেশগম্যতা: বিভাগ থেকে ইউনিয়ন পর্যন্ত প্রতিষ্ঠান, দূরত্ব, যাতায়াতের সময়, বন্যা ও সমতা');
  assert.equal((await page.textContent('#access-map .map-layer-control .map-layer-row span')).trim(), 'বেসম্যাপ');
  for (const name of PAGES) {
    const p = await context.newPage(); // same context: shares the stored language
    watch(p, name === 'index.html');
    await p.goto(`${base}/${name}`);
    await p.waitForTimeout(1500);
    assert.equal(await p.getAttribute('html', 'lang'), 'bn', `${name} should open in Bangla`);
    assert.equal((await p.textContent('#language')).trim(), 'English', name);
    assert.match(await p.textContent('h1'), /[ঀ-৿]/, `${name} heading in Bangla`);
    const navLinks = await p.$$eval('nav[aria-label="Main navigation"] a', (as) => as.map((a) => a.textContent));
    assert.equal(navLinks.length, 3, name);
    navLinks.forEach((t) => assert.match(t, /[ঀ-৿]/, `${name} nav "${t}"`));
    assert.match(await p.title(), /স্বাস্থ্যপথ/, `${name} title`);
    await p.close();
  }
  await page.click('#language');
  assert.equal(await page.getAttribute('html', 'lang'), 'en');

  // No page links to the former tabs.
  for (const name of PAGES) {
    const text = await (await page.request.get(`${base}/${name}`)).text();
    assert.doesNotMatch(text, /href="\.\/(overview|statistics|analysis|accessibility|atlas)\.html|Al Jubaer|aljubaer/i, name);
    assert.match(text, /src="\.\/i18n\.js/, `${name} loads i18n.js`);
  }

  // Dark mode: follows the device setting, the header button switches and remembers it on every page.
  const darkContext = await browser.newContext({ viewport: { width: 1360, height: 900 }, colorScheme: 'dark' });
  await darkContext.route((url) => TILE_HOSTS.test(url.hostname), (route) => route.fulfill({ contentType: 'image/png', body: BLANK_PNG }));
  const dark = await darkContext.newPage();
  watch(dark, true);
  await dark.goto(base + '/index.html');
  assert.equal(await dark.getAttribute('html', 'data-theme'), 'dark');
  assert.equal(await dark.evaluate(() => getComputedStyle(document.body).backgroundColor), 'rgb(15, 26, 23)');
  assert.equal(await dark.getAttribute('#theme', 'aria-pressed'), 'true');
  await dark.click('#theme');
  assert.equal(await dark.getAttribute('html', 'data-theme'), 'light');
  await dark.click('#theme');
  for (const name of PAGES) {
    await dark.goto(`${base}/${name}`);
    assert.equal(await dark.getAttribute('html', 'data-theme'), 'dark', name);
    assert.ok(await dark.$('#theme'), `${name} has the theme button`);
    const bg = await dark.evaluate(() => getComputedStyle(document.body).backgroundColor);
    assert.equal(bg, 'rgb(15, 26, 23)', `${name} body background`);
  }
  // Charts take the dark chrome; their downloads keep light fallbacks.
  await dark.goto(base + '/research.html#explore-areas');
  await dark.waitForSelector('#c-rank svg');
  assert.equal(await dark.$eval('#c-rank svg', (svg) => getComputedStyle(svg).backgroundColor), 'rgb(15, 26, 23)');
  assert.match(await dark.$eval('#c-rank svg', (svg) => svg.getAttribute('style')), /var\(--chart-bg, white\)/);
  await dark.click('#language');
  assert.match(await dark.getAttribute('#theme', 'aria-label'), /হালকা/);
  await dark.click('#language');
  await dark.setViewportSize({ width: 390, height: 844 });
  assert.ok(await dark.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 2), 'no overflow with the theme button on mobile');
  await darkContext.close();
  const light = await context.newPage();
  await light.goto(base + '/index.html');
  assert.equal(await light.getAttribute('html', 'data-theme'), 'light');
  await light.close();

  // An outdated data file must produce a visible message, never empty sections.
  const stale = await context.newPage();
  await stale.route('**/data/access/summary.json', (route) => route.fulfill({ contentType: 'application/json', body: JSON.stringify({ classes: {}, national: {} }) }));
  await stale.goto(base + '/research.html#explore-areas');
  await stale.waitForFunction(() => !document.querySelector('#atlas-status').hidden && document.querySelector('#atlas-content').hidden, null, { timeout: 30000 });
  assert.match(await stale.textContent('#atlas-status'), /older version|could not be loaded/);
  await stale.close();

  if (errors.length) console.error(errors.join("\n"));
  assert.deepEqual(errors, []);
  await browser.close();
  console.log('PASS: the former tabs redirect to the article; English/Bangla on all pages with persistence; 3-item navigation; dark mode (device setting, toggle, persistence, charts, mobile); stale-data message.');
})().catch((error) => { console.error(error); process.exit(1); });
