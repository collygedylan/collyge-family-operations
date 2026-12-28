// npm exec --yes --package=playwright-core@1.66.1 --package=sharp@0.34.5 -- node tests/stockroom-photos.mjs
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { delimiter } from 'node:path';
import { studioChecks, catalogChecks, projectChecks } from '../scripts/stockroom-browser-checks.mjs';
import { verifyRaster } from '../scripts/fetch-stockroom-photos.mjs';
import { inventorySnapshot, hydrateInventory, inventoryCommand } from '../src/core/inventory-store.js';
import { sheetsInventory } from '../src/services/inventory-persistence.js';
import { accounts, credentials, storageKey } from '../src/core/family-auth.js';
import { blueprint } from '../src/core/seed-blueprint-data.js';

const root = new URL('../', import.meta.url);
const base = '/collyge-family-operations/';
const require = createRequire(import.meta.url);
const paths = [import.meta.dirname, ...process.env.PATH.split(delimiter).filter(dir => dir.endsWith('.bin'))];
const { chromium } = require(require.resolve('playwright-core', { paths }));
const types = { html: 'text/html', js: 'text/javascript', css: 'text/css', json: 'application/json',
  svg: 'image/svg+xml', jpg: 'image/jpeg', webp: 'image/webp', png: 'image/png' };
const { items, categories } = inventorySnapshot();
const expected = Object.fromEntries(items.map(item => [item.id, item.stock_photo_url]));
let requests = 0;

async function checkFiles() {
  const order = createHash('sha256');
  const batch = createHash('sha256');
  let total = 0;
  assert.equal(items.length, 90);
  assert.equal(new Set(Object.values(expected).filter(Boolean)).size, 79);
  const pending = items.filter(item => !item.stock_photo_url);
  assert.deepEqual(pending.map(item => Number(item.id.slice(-3))), [301, 302, 306, 308, 310, 316, 317, 318, 319, 321, 324]);
  assert(pending.every(item => item.photo_status === 'NONE' && item.raw_photo_url === null));
  for (const item of items.filter(row => row.stock_photo_url)) {
    assert.equal(item.photo_status, 'READY');
    assert.match(item.stock_photo_url, /^\.\/assets\/inventory-stock\/[\w-]+\.webp$/);
    const image = await readFile(new URL(item.stock_photo_url, root));
    const { digest, bytes } = await verifyRaster(image, item.name);
    const hash = Number(item.id.slice(-3)) >= 301 ? batch : order;
    hash.update(item.id).update(digest);
    total += bytes;
  }
  assert(total < 1800000);
  // Bind the visually reviewed contact sheet to the actual audit IDs, including variant order.
  assert.equal(order.digest('hex'), 'f364827aa85076cadbc94260ddd97f0bbc4d8ed5fb86cb33e8ca910101ecd0c0');
  assert.equal(batch.digest('hex'), '2af7bb30866851be77c11c2713425e961b3ab1b5cd92212edbe3376472538488');
  await assert.rejects(verifyRaster(Buffer.alloc(70001), 'oversize'), /Oversize/);
  await assert.rejects(verifyRaster(Buffer.from('not a photo'), 'invalid'));
  console.log('Verified all 79 photos and audit IDs,', total, 'bytes');
}

function woodShop() {
  const added = items.slice(43, 63);
  assert.deepEqual(added.map(item => item.qty_on_hand), [7, 9, 12, 22, 3, 1, 3, 20, 1, 1, 1, 5, 1, 2, 2, 1, 1, 4, 2, 3]);
  assert.deepEqual(added.slice(-2).map(item => item.upc), ['088700972148', '088700019843']);
  const old = { items: structuredClone(items.slice(0, 43)), categories: categories.filter(row =>
    row.sort_order < 1800 && ![206, 1006, 1106, 1107, 1108].includes(row.sort_order)) };
  const first = old.items[0];
  first.qty_on_hand = 2;
  first.stock_photo_url = 'https://drive.google.com/file/d/keep/view';
  const migrated = hydrateInventory(old);
  assert.equal(migrated.items.length, 90);
  assert.equal(migrated.items[0].stock_photo_url, first.stock_photo_url);
  assert.equal(migrated.items[0].qty_on_hand, 2);
  for (const [i, item] of added.entries()) {
    const row = migrated.categories.find(category => category.id === item.primary_category_id);
    assert.equal(item.storage_location, 'Wood Shop');
    assert.equal(row.top_tab, i >= 8 && i < 17 ? 'TOOLS' : 'SUPPLIES');
  }
  migrated.items.at(-1).qty_on_hand = 11;
  assert.deepEqual(hydrateInventory(structuredClone(migrated)), migrated);
}

function migration() {
  const obsolete = [null, '', 'data:image/svg+xml,legacy', './assets/inventory-stock/broken.webp',
    '/inventory-stock/old.jpg', 'https://example.invalid/placeholder.png', 'simulated:42'];
  const rows = items.map((item, index) => ({ ...item, stock_photo_url: item.stock_photo_url ? obsolete[index % obsolete.length] : null,
    photo_status: 'NONE', qty_on_hand: 98, primary_category_id: categories[0].id, storage_location: 'Custom shelf' }));
  const settings = rows.map(row => ({ key: 'stockroom_inventory_items_' + row.id, value: JSON.stringify(row) }));
  const fromSheets = sheetsInventory({ App_Settings: settings });
  for (const [i, item] of fromSheets.items.entries()) {
    assert.deepEqual(item, { ...rows[i], stock_photo_url: expected[item.id], photo_status: expected[item.id] ? 'READY' : 'NONE',
      total_length_ft: Number((98 * (item.length_ft_each ?? 0)).toPrecision(15)) });
  }
  const sample = fromSheets.items[0];
  const saved = inventoryCommand(fromSheets, 'saveItem', { ...sample, qty_on_hand: 56 });
  assert.equal(saved.data.items[0].stock_photo_url, expected[sample.id]);
  for (const url of ['data:image/jpeg;base64,/9j/', 'data:image/png;base64,iVBORw0KGgo=',
    'https://drive.google.com/file/d/private/view', 'local-photo:' + sample.id, '/inventory-stock/' + sample.id + '.webp?v=3']) {
    const photo = { ...sample, stock_photo_url: url };
    const raw = { ...sample, stock_photo_url: null, raw_photo_url: url, photo_status: 'USE_RAW' };
    const custom = { ...sample, id: 'other', stock_photo_url: null, photo_status: 'NONE' };
    const data = hydrateInventory({ categories: [], items: [photo, raw, custom] });
    assert.deepEqual(data.items[0], photo);
    assert.equal(data.items[1].raw_photo_url, url);
    assert.equal(data.items[1].photo_status, 'USE_RAW');
    assert.deepEqual(data.items[2], custom);
  }
}

async function serve(req, res) {
  const { pathname } = new URL(req.url, 'http://localhost');
  const file = pathname.slice(base.length) || 'index.html';
  if (!pathname.startsWith(base)) return res.writeHead(404).end();
  if (file === 'manifest.webmanifest') return res.writeHead(200, { 'Content-Type': types.json }).end('{}');
  if (!/^(?:src\/[\w/-]+\.(js|css)|assets\/[\w/-]+\.(svg|jpg|webp|png)|sw\.js|version\.json|index\.html)$/.test(file)) {
    return res.writeHead(404).end();
  }
  const bytes = await readFile(new URL(file, root));
  if (file.startsWith('assets/inventory-stock/')) requests++;
  res.writeHead(200, { 'Content-Type': types[file.split('.').at(-1)], 'Cache-Control': 'no-store' }).end(bytes);
}

async function session(page, url) {
  const login = credentials({ user: accounts[3], permissions: { stockroom: 'FULL_EDIT' }, must_reset_password: false,
    session_token: randomBytes(32).toString('base64url'), expires_at: Date.now() + 300000 });
  const tables = blueprint();
  await page.route('https://script.google.com/**', route => {
    const { action, username } = route.request().postDataJSON();
    const payload = action === 'bootstrap' ? { username, tables, permissions: login.permissions } :
      { serverTime: new Date().toISOString(), onlineUsers: [], incomingSignals: [], messages: [],
        backendFingerprint: 'CFO-GAS-COMMS-V6', sheetsOk: true, driveOk: true };
    return route.fulfill({ headers: { 'Access-Control-Allow-Origin': '*' }, json: { ok: true, ...payload } });
  });
  await page.goto(url + '#home');
  await page.waitForFunction(() => navigator.serviceWorker.controller);
  await page.evaluate(({ login, storageKey, tables }) => {
    localStorage.setItem(storageKey, JSON.stringify(login));
    const key = 'collyge.data.v1.' + login.url + ':' + login.username + ':snapshot';
    localStorage.setItem(key, JSON.stringify({ tables, lastSync: new Date() }));
  }, { login, storageKey, tables });
  await page.goto(url + 'index.html#stockroom');
  await page.waitForSelector('.sr-grid .sr-product:nth-child(90)');
}

function inspectCards(expected) {
  const cards = [...document.querySelectorAll('.sr-grid .sr-product')];
  if (cards.length !== 90 || document.querySelector('.sr-heading h2').textContent !== 'All items') throw Error('Missing items');
  const seen = new Set();
  for (const [index, card] of cards.entries()) {
    const frame = card.querySelector('.sr-photo');
    const image = frame.querySelector('img');
    const id = card.dataset.id;
    if (expected[id] === null) {
      if (image || !frame.querySelector('svg')) throw Error('Missing fallback ' + id);
      continue;
    }
    if (frame.querySelector('svg') || !image || image.getAttribute('src') !== expected[id]) throw Error('Wrong image ' + id);
    if (image.getAttribute('width') !== '80' || image.getAttribute('height') !== '80') throw Error('Intrinsic size ' + id);
    if (getComputedStyle(frame).backgroundColor !== 'rgb(248, 250, 252)') throw Error('Studio frame ' + id);
    const size = frame.getBoundingClientRect();
    const mobile = innerWidth <= 960;
    if (size.width < (mobile ? 64 : 88) || size.width > (mobile ? 80 : 88)) throw Error('Frame size ' + id);
    if (Math.abs(size.width - size.height) > 1 || getComputedStyle(image).padding !== '5px') throw Error('Pad ' + id);
    seen.add(image.currentSrc);
  }
  return seen.size;
}

function reopen() {
  const ready = img => img.complete && img.naturalWidth === 480;
  const decode = img => img.decode();
  function firstFrame(images, start) {
    return new Promise(done => {
      requestAnimationFrame(() => {
        const complete = images.filter(ready).length;
        done({ at: performance.now() - start, complete });
      });
    });
  }
  return new Promise((resolve, reject) => {
    const observer = new MutationObserver(async () => {
      const photos = [...document.querySelectorAll('.sr-photo img[loading=eager]')];
      if (photos.length !== 8) return;
      observer.disconnect();
      clearTimeout(timeout);
      const start = performance.now();
      try {
        const immediate = photos.filter(ready).length;
        const frame = firstFrame(photos, start);
        await Promise.all(photos.map(decode));
        const decoded = performance.now() - start;
        resolve({ immediate, decoded, frame: await frame });
      } catch (error) {
        reject(error);
      }
    });
    const timeout = setTimeout(() => {
      observer.disconnect();
      reject(Error('Missing eager thumbnails'));
    }, 4000);
    observer.observe(document.querySelector('#workspace'), { subtree: true, childList: true });
    location.hash = '#stockroom';
  });
}

async function warmReads() {
  const images = [...document.querySelectorAll('.sr-photo img')];
  const times = [];
  for (const img of images) {
    const started = performance.now();
    const response = await fetch(img.src, { cache: 'no-store' });
    if (response.status !== 200) throw Error('Uncached stock photo');
    await response.arrayBuffer();
    times.push(performance.now() - started);
  }
  return times.sort((a, b) => a - b);
}

async function checkDevice(browser, url, name, width, height) {
  const page = await browser.newPage({ viewport: { width, height }, isMobile: name !== 'Laptop' });
  const responses = new Map();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('response', response => {
    if (response.url().includes('/inventory-stock/')) responses.set(response.url(), response.status());
  });
  page.setDefaultTimeout(15000);
  await session(page, url);
  await page.evaluate(studioChecks, name.toLowerCase());
  assert.equal(await page.evaluate(inspectCards, expected), 79);
  assert.equal(responses.size, 79);
  for (const status of responses.values()) assert.equal(status, 200);
  const before = requests;
  await page.context().setOffline(true);
  await page.evaluate(() => { location.hash = '#home'; });
  await page.waitForSelector('#view-home:not([hidden])');
  const ready = await page.evaluate(reopen);
  await page.waitForSelector('.sr-grid .sr-product:nth-child(90)');
  assert.equal(ready.frame.complete, 8, 'Above-fold photos missed the first animation frame');
  await page.evaluate(studioChecks, name.toLowerCase());
  assert.equal(await page.evaluate(inspectCards, expected), 79);
  const times = await page.evaluate(warmReads);
  assert.equal(requests, before);
  assert(times[Math.ceil(times.length * 0.95) - 1] < 16, 'Warm cache p95 exceeded 16 ms');
  await page.locator('.sr-photo img').first().evaluate(img => img.dispatchEvent(new Event('error')));
  assert.equal(await page.locator('.sr-photo svg').count(), 12);
  await page.context().setOffline(false);
  await page.evaluate(catalogChecks, name.toLowerCase());
  await page.evaluate(projectChecks, name.toLowerCase());
  assert.deepEqual(errors, []);
  console.log(name, 'warm eager decode and next frame (ms)', ready);
  console.log(name, '79 online and offline, SW read p95 / max ms', times[Math.ceil(times.length * 0.95) - 1].toFixed(1), times.at(-1).toFixed(1));
  await page.context().close();
}

await checkFiles();
woodShop();
migration();
const server = createServer((req, res) => serve(req, res).catch(error => res.destroy(error)));
const executablePath = process.env.CHROME_PATH || [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
].find(existsSync);
const browser = await chromium.launch({ executablePath, headless: true });
try {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const url = 'http://127.0.0.1:' + server.address().port + base;
  await checkDevice(browser, url, 'Phone', 390, 844);
  await checkDevice(browser, url, 'Tablet', 820, 1180);
  await checkDevice(browser, url, 'Laptop', 1280, 800);
} finally {
  await browser.close();
  server.close();
}
