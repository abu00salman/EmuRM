/**
 * Shared set-up for real-browser player tests. Serve `out/` first (PLAYER_TEST_URL).
 * Offline runs: point PLAYER_CORES at a clone of retroarch-emscripten-build and
 * PLAYER_ZIPJS at zip.js' single-file ESM build, and jsDelivr is never contacted.
 */
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const url = process.env.PLAYER_TEST_URL || 'http://127.0.0.1:4173/';

async function open(options = {}) {
  const browser = await chromium.launch({
    headless: true, executablePath: process.env.PLAYER_CHROME || undefined,
    args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'],
  });
  const context = await browser.newContext({ viewport: { width: 960, height: 640 }, locale: 'en-US', serviceWorkers: 'block', acceptDownloads: true, ...options });
  const cors = { 'access-control-allow-origin': '*' };
  if (process.env.PLAYER_CORES) await context.route('https://cdn.jsdelivr.net/**', (route) => {
    const u = new URL(route.request().url());
    const core = u.pathname.match(/retroarch-emscripten-build@[^/]+\/retroarch\/(.+)$/);
    if (core) return route.fulfill({ path: path.join(process.env.PLAYER_CORES, core[1]), headers: cors });
    if (u.pathname.includes('zip.js')) return route.fulfill({ body: fs.readFileSync(process.env.PLAYER_ZIPJS), contentType: 'text/javascript', headers: cors });
    return route.abort();
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  return { browser, context, page, errors };
}

async function add(page, consoleId, file) {
  await page.goto(new URL(`console/${consoleId}/`, url).href);
  await page.getByRole('button', { name: /^Add .* games$/ }).first().click();
  await page.locator('input[type=file]').first().setInputFiles(file);
  const link = page.locator('a[href*="play/?game="]').first();
  await link.waitFor();
  return new URL(await link.getAttribute('href'), url).searchParams.get('game');
}

async function play(page, id, query = '') {
  await page.goto(new URL(`play/?game=${id}${query}`, url).href);
  await page.waitForFunction(() => document.body.dataset.playing === 'true', null, { timeout: 60000 });
}

/** Average colour of the middle of the picture. */
async function colour(page) {
  const box = await page.locator('canvas').first().boundingBox();
  const clip = { x: box.x + box.width / 2 - 20, y: box.y + box.height / 2 - 20, width: 40, height: 40 };
  const sharp = require('sharp');
  const { data } = await sharp(await page.screenshot({ clip })).removeAlpha().resize(1, 1).raw().toBuffer({ resolveWithObject: true });
  return [...data];
}
const near = (a, b, tolerance = 24) => a.every((v, i) => Math.abs(v - b[i]) <= tolerance);

const rows = (page, store) => page.evaluate(async (name) => {
  const d = await new Promise((ok, no) => { const r = indexedDB.open('emurm'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  try {
    return await new Promise((ok) => { const r = d.transaction(name).objectStore(name).getAll(); r.onsuccess = () => ok(r.result.map((x) => ({ ...x, state: x.state?.size, thumbnail: x.thumbnail?.size, blob: x.blob?.size, cover: undefined }))); });
  } finally { d.close(); }
}, store);

module.exports = { open, add, play, colour, near, rows, url };
