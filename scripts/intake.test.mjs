import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { inventoryServer } from '../server/index.mjs';
import { openDatabase } from '../server/inventory-db.mjs';
import { inventoryAI } from '../server/providers.mjs';
import { assignProduct, manualReceipt } from '../src/engine/intake-matching.js';
import { inventorySnapshot, inventoryCommand } from '../src/core/inventory-store.js';

const photo = 'data:image/webp;base64,UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA';
const bytes = Buffer.from(photo.split(',')[1], 'base64');
let directory;
let db;
let server;
let base;
let ready;
let vision;
const ai = {
  analyze: async () => vision,
  clean: async image => {
    assert.deepEqual(image.data, bytes);
    if (!ready) throw Error('Fixture failure');
    return bytes;
  },
  preview: async () => bytes
};

async function listen(adapter) {
  server = inventoryServer({ db, directory, ai: adapter });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  base = 'http://127.0.0.1:' + server.address().port;
}

before(async () => {
  directory = await mkdtemp(resolve('server/test-data-'));
  db = await openDatabase(join(directory, 'postgres'));
  await listen(ai);
});

after(async () => {
  await new Promise(resolve => server.close(resolve));
  await db.close();
  assert(directory.startsWith(resolve('server/test-data-')));
  await rm(directory, { recursive: true, force: true, maxRetries: 4 });
});

async function post(path, body = {}, status = 200) {
  const response = await fetch(base + '/api/inventory/' + path, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
  });
  assert.equal(response.status, status, path);
  return response.json();
}

function command(action, input, status) {
  return post('command', { action, input }, status);
}

function nullSpecs() {
  return Object.fromEntries(['bulb_count', 'wire_color', 'wattage', 'amperage', 'max_connect_sets', 'voltage',
    'battery_included', 'size_or_volume', 'color_or_finish', 'notes'].map(key => [key, null]));
}

test('backfill preserves 90 bundled photos, retries failure and processes only missing photos once', async () => {
  const path = 'backfill-stock-photos';
  const catalog = (await post('snapshot')).items;
  assert.equal(catalog.length, 90);
  // The local SQL fixture covers the original catalog. Batch 3 ships via Sheets and browser storage.
  const expected = inventorySnapshot().items.slice(0, 90);
  const bundled = new Map(expected.filter(row => row.stock_photo_url).map(row => [row.id, row.stock_photo_url]));
  assert.equal(new Set(bundled.values()).size, 90);
  assert.deepEqual(new Set(catalog.map(row => row.id)), new Set(expected.map(row => row.id)));
  assert(expected.every(row => row.stock_photo_url));
  const ids = [];
  for (const name of ['Unpictured tool', 'Unpictured accessory']) {
    const { result } = await command('saveItem', {
      name, primary_category_id: catalog[0].primary_category_id, qty_on_hand: 5, unit_label: 'units'
    });
    ids.push(result.id);
  }
  const initial = (await post('snapshot')).items;
  const seeds = initial.filter(row => bundled.has(row.id));
  assert.equal(seeds.length, 90);
  assert(seeds.every(row => row.photo_status === 'READY' && row.stock_photo_url === bundled.get(row.id)));
  const itemId = ids[0];
  const readPhoto = async () => (await post('snapshot')).items.find(row => row.id === itemId).stock_photo_url;
  ai.stock = async () => { throw Error('Provider unavailable'); };
  assert.equal((await post(path, { itemId })).failed, 1);
  assert.equal(await readPhoto(), null);
  let calls = 0;
  ai.stock = async () => {
    calls++;
    return bytes;
  };
  const pair = await Promise.all([post(path, { itemId }), post(path, { itemId })]);
  assert.equal(pair.reduce((sum, row) => sum + row.generated, 0), 1);
  const first = await readPhoto();
  assert.equal((await post(path)).generated, 1);
  const final = (await post('snapshot')).items;
  assert.equal(await readPhoto(), first);
  assert.deepEqual(Buffer.from(await (await fetch(base + first)).arrayBuffer()), bytes);
  const generated = final.filter(row => ids.includes(row.id));
  assert.equal(generated.length, 2);
  assert(generated.every(row => row.stock_photo_url.startsWith('/inventory-stock/' + row.id + '.webp?')));
  assert(final.every(row => row.photo_status === 'READY'));
  assert.deepEqual(final.filter(row => bundled.has(row.id)), seeds);
  const quantities = rows => new Map(rows.map(row => [row.id, row.qty_on_hand]));
  assert.deepEqual(quantities(final), quantities(initial));
  assert.equal((await post(path)).generated, 0);
  assert.equal(calls, 2);
  await post(path, { itemId: null }, 400);
});

test('analysis uses current categories, exact identifiers, and paint cross-listing', async () => {
  const { categories, items } = await post('snapshot');
  const primary = categories.find(row => row.subcategory === 'Airless Paint Sprayers');
  const secondary = categories.find(row => row.subcategory === 'Paint Guns & Sprayers');
  vision = {
    name: 'Airless Paint Sprayer', brand: 'Test', item_number: null, model_number: null, upc: null,
    unit_label: 'units', length_ft_each: null, specs_json: nullSpecs(), primary_category_id: primary.id,
    cross_listed_category_ids: []
  };
  const body = { imageUrls: [photo, photo], liveCategories: categories };
  const result = await post('analyze-item', body);
  assert.deepEqual(result.cross_listed_category_ids, [secondary.id]);
  assert.equal(result.matched_existing_item_id, null);
  const match = assignProduct({ ...vision, model_number: 'KJB124B03' }, categories, items);
  assert.equal(match.matched_existing_item_id, items.find(row => row.item_number === '961862').id);
  vision.primary_category_id = crypto.randomUUID();
  await post('analyze-item', body, 400);
  await post('analyze-item', { imageUrls: ['http://example.invalid/not-local'] }, 400);
  await post('analyze-item', { imageUrls: [photo, photo, photo, photo] }, 400);
});

test('media stays local, persists WebP, and falls back to original on provider failure', async () => {
  const item = (await post('snapshot')).items[0];
  const { url } = await post('upload', { image: photo });
  const input = { itemId: item.id, rawImageUrl: url };
  ready = true;
  const edited = await post('clean-stock-photo', input);
  assert.equal(edited.photo_status, 'READY');
  assert(edited.stock_photo_url.startsWith('/inventory-stock/' + item.id + '.webp'));
  assert.deepEqual(Buffer.from(await (await fetch(base + edited.stock_photo_url)).arrayBuffer()), bytes);
  ready = false;
  const fallback = await post('clean-stock-photo', input);
  assert.equal(fallback.photo_status, 'USE_RAW');
  assert.equal(fallback.raw_photo_url, url);
  assert.equal(fallback.stock_photo_url, null);
  assert.equal((await fetch(base + '/server/data/postgres')).status, 404);
  assert.equal((await fetch(base + '/', { headers: { Origin: 'https://example.invalid' } })).status, 403);
});

test('receipt preview, rollback, atomic increments, deduplication, durable log and readiness', async () => {
  const { categories, items } = await post('snapshot');
  const item = items.find(row => row.item_number === '961862');
  const primary = categories.find(row => row.subcategory === 'Caulk & Sealants');
  const project = (await command('createProject', { title: 'Spring work' })).result;
  await command('requirement', { project_id: project.id, inventory_item_id: item.id, required_qty: 4 });
  const line = {
    raw_line_text: '3 x Blower', clean_product_name: 'Blower', item_or_upc_code: '961862', qty_purchased: 3,
    unit_price: 12.5, suggested_category_id: primary.id, is_inventory_candidate: true
  };
  vision = { vendor: 'Store', purchase_date: '2026-01-02', line_items: [line, {
    ...line, clean_product_name: 'Test caulk', item_or_upc_code: '00013'
  }] };
  const { url } = await post('upload', { image: photo });
  const review = await post('parse-receipt', { receiptImageUrl: url, liveCategories: categories });
  assert.equal(review.line_items[0].matched_existing_item_id, item.id);
  const input = { ...review, transactionId: crypto.randomUUID(), receiptImageUrl: url };
  const invalid = structuredClone(input);
  invalid.line_items[1].qty_purchased = -1;
  await command('importReceipt', invalid, 400);
  // A bad log UUID fails after inventory writes, exercising database rollback.
  await command('importReceipt', { ...input, transactionId: 'invalid-uuid' }, 400);
  assert.equal((await post('snapshot')).items.find(row => row.id === item.id).qty_on_hand, 1);
  const results = await Promise.all([command('importReceipt', input), command('importReceipt', input)]);
  assert.equal(results.flatMap(row => row.events).length, 1);
  const [created] = results.flatMap(row => row.result);
  const data = await post('snapshot');
  assert.equal(data.transactions.length, 1);
  assert.equal(data.transactions[0].receipt_image_url, url);
  assert.equal(data.items.find(row => row.id === item.id).qty_on_hand, 4);
  assert.equal(data.projects[0].status, 'READY_TO_START');
  assert.equal(data.items.find(row => row.id === created).photo_status, 'QUEUED');
  assert.equal((await post('clean-stock-photo', { itemId: created })).photo_status, 'READY');
  assert.equal((await command('startProject', { id: project.id })).data.projects[0].status, 'IN_PROGRESS');
});

test('no-key review excludes fees and can import locally without a server', async () => {
  await new Promise(resolve => server.close(resolve));
  await listen(inventoryAI({}));
  assert.deepEqual(await post('backfill-stock-photos'), { configured: false });
  const hint = '3 x Jobsite blower | 961862 | 10.25\nBag fee';
  const parsed = await post('parse-receipt', { receiptImageUrl: photo, userHint: hint });
  assert.equal(parsed.manual, true);
  assert.equal(parsed.line_items[1].is_inventory_candidate, false);
  const data = inventorySnapshot();
  const { line_items } = manualReceipt(hint, data);
  const line = line_items[0];
  const input = { transactionId: crypto.randomUUID(), line_items };
  const committed = inventoryCommand(data, 'importReceipt', input).data;
  assert.equal(committed.items.length, data.items.length);
  assert.equal(committed.items.find(row => row.id === line.matched_existing_item_id).qty_on_hand, 4);
  assert.equal(inventoryCommand(committed, 'importReceipt', input).data.transactions.length, 1);
  const draft = await post('analyze-item', { imageUrls: [photo], userHint: 'Hand saw' });
  assert.equal(draft.name, 'Hand saw');
  assert.equal(draft.manual, true);
});
