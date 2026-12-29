import { loginScreen } from './auth-browser-checks.mjs';
import assert from 'node:assert/strict';
import { inventorySnapshot } from '../src/core/inventory-store.js';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { resolve } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { openDatabase, readInventory, commitInventory } from '../server/inventory-db.mjs';
import { inventoryServer } from '../server/index.mjs';
import { captureFlow, verifyCapture } from './intake-browser-checks.mjs';

async function load(send, run, url, mode = 'manual') {
  await send('Page.navigate', { url });
  for (let n = 0; n < 100; n++) {
    if (await run(target => location.origin === target && !!document.querySelector('#signin[open] select'), new URL(url).origin)) break;
    await wait(30);
  }
  await run(loginScreen, 'karen_collyge', false, false);
  for (let n = 0; n < 150; n++) {
    const mounted = await run((origin, expected) => location.origin === origin &&
      document.querySelector('meta[name=inventory-api]')?.content === expected &&
      Boolean(document.querySelector('.stockroom [data-page=SUPPLIES]')), new URL(url).origin, mode);
    if (mounted) return;
    await wait(40);
  }
  throw Error('Local inventory API failed to mount.');
}

export async function verifyInventoryServer(send, run) {
  const directory = await mkdtemp(resolve('server/test-data-'));
  const db = await openDatabase();
  const server = inventoryServer({ db, directory, ai: null });
  try {
    const project = await commitInventory(db, 'createProject', { title: 'Receipt test' });
    const tool = project.data.items.find(item => item.item_number === '961862');
    await commitInventory(db, 'requirement', {
      project_id: project.result.id, inventory_item_id: tool.id, required_qty: 3, is_consumable: false
    });
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    await load(send, run, 'http://127.0.0.1:' + server.address().port + '/#stockroom');
    for (const mode of ['rapid', 'single', 'receipt']) {
      await run(() => document.querySelector('.stockroom [data-page=SUPPLIES]').click());
      const name = await run(captureFlow, mode, 'server');
      await run(verifyCapture, mode, name);
    }
    const data = await readInventory(db);
    assert.equal(data.projects[0].status, 'READY_TO_START');
    assert.equal(await run(() => document.querySelector('.sr-banner b')?.textContent), 'Project Ready: Receipt test');
    assert.equal(data.items.length, 93);
    assert.deepEqual(data.transactions.map(row => row.source_type).sort(), ['RAPID_AUDIT', 'RECEIPT_SCAN', 'SINGLE_PHOTO']);
    assert.equal(data.items.find(row => row.name.endsWith('server receipt')).photo_status, 'READY');
    await run(checkReadyOnHome);
    await verifyBackfill(send, run, db, directory);
  } finally {
    await new Promise(resolve => server.close(resolve));
    await db.close();
    assert(directory.startsWith(resolve('server/test-data-')));
    await rm(directory, { recursive: true, force: true, maxRetries: 4 });
  }
}

async function verifyBackfill(send, run, db, directory) {
  const seeds = inventorySnapshot().items.slice(0, 90).filter(row => row.stock_photo_url);
  assert.equal(seeds.length, 90);
  const image = await readFile(new URL('../' + seeds[0].stock_photo_url, import.meta.url));
  let calls = 0;
  const ai = { stock: async () => {
    calls++;
    await wait(120);
    return image;
  } };
  const service = inventoryServer({ db, directory, ai });
  try {
    await new Promise(resolve => service.listen(0, '127.0.0.1', resolve));
    await load(send, run, 'http://127.0.0.1:' + service.address().port + '/#stockroom', 'ai');
    const before = await readInventory(db);
    const missing = before.items.filter(item => !item.stock_photo_url).map(item => item.id);
    assert.equal(missing.length, 2);
    assert.equal(before.items.filter(item => missing.includes(item.id) && item.raw_photo_url).length, 2);
    await run(checkPhotoBatch);
    const { items } = await readInventory(db);
    assert.equal(items.filter(row => row.stock_photo_url).length, 93);
    const generated = items.filter(row => missing.includes(row.id));
    assert.equal(generated.length, 2);
    assert.equal(calls, 2);
    const urls = new Map(seeds.map(item => [item.id, item.stock_photo_url]));
    const bundled = items.filter(item => urls.has(item.id));
    assert.equal(bundled.length, 90);
    assert(bundled.every(item => item.photo_status === 'READY' && urls.get(item.id) === item.stock_photo_url));
    await run(checkThumbnails, [...bundled, ...generated].map(({ id, photo_status, raw_photo_url, stock_photo_url }) =>
      ({ id, photo_status, raw_photo_url, stock_photo_url })));
  } finally {
    await new Promise(resolve => service.close(resolve));
  }
}

async function checkPhotoBatch() {
  const get = selector => document.querySelector(selector);
  get('.sr-split [data-options]').click();
  const action = get('[data-backfill]');
  if (!action.textContent.includes('(2)')) throw Error('Wrong missing photo count');
  action.click();
  get('dialog[open].cfo-glass-dialog .primary').click();
  let progressed = false;
  for (let i = 0; i < 400; i++) {
    const status = get('.sr-note').textContent;
    if (status.startsWith('Generating studio photo') && !action.textContent.includes('(2)')) progressed = true;
    if (status.includes('2 of 2') && action.textContent.includes('(0)')) break;
    await new Promise(resolve => setTimeout(resolve, 50));
  }
  if (!progressed || !action.disabled || !action.textContent.includes('(0)')) throw Error('Backfill progress or completion failed');
}

async function checkThumbnails(items) {
  for (let frame = 0; frame < 60 && document.querySelector('.sr-grid template'); frame++) {
    await new Promise(resolve => requestAnimationFrame(resolve));
  }
  const stock = items.filter(item => !item.raw_photo_url);
  if (stock.length !== 90) throw Error('Expected all 90 seeded products');
  for (const item of items) {
    const photo = document.querySelector('.sr-product[data-id="' + item.id + '"] .sr-photo');
    const image = photo?.querySelector('img');
    const badge = photo?.querySelector('small')?.textContent;
    const raw = item.photo_status === 'USE_RAW';
    const expected = raw ? item.raw_photo_url : item.stock_photo_url;
    if (!image || image.getAttribute('src') !== expected) throw Error('Photo disagrees with saved ' + item.photo_status);
    if (!item.stock_photo_url.includes('inventory-stock/')) throw Error('Missing generated stock asset');
    if (raw && badge) throw Error('Original photo should retain raw selection');
    const bundled = item.stock_photo_url.startsWith('./assets/inventory-stock/');
    if (bundled && badge) throw Error('Bundled product incorrectly marked as generated');
    if (!raw && !bundled && badge !== 'AI preview') throw Error('Missing generated thumbnail badge for ' + item.photo_status);
  }
  const image = document.querySelector('.sr-product[data-id="' + stock[0].id + '"] img');
  image.loading = 'eager';
  await image.decode();
}

async function checkReadyOnHome() {
  document.querySelector('.sr-bottom a').click();
  let label;
  for (let i = 0; i < 100; i++) {
    label = document.querySelector('#workspaces [data-stock-tab=SUPPLIES] small')?.textContent;
    if (label === 'Supplies 44 · 1 ready project') return;
    await new Promise(resolve => setTimeout(resolve, 30));
  }
  throw Error('Unexpected Home supply count after receipt: ' + label);
}
