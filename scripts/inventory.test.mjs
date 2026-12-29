import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { after, before, test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { seedLowesTaxonomyAndInventory as seed } from './seed-inventory.ts';
import {
  activeProjectBanners, addCategory, evaluateProjectReadiness, listCategories, listInventory
} from '../src/services/inventory-database.ts';

const db = new PGlite();
const events = [];

before(async () => {
  for (const file of ['001_inventory', '002_project_readiness']) {
    const path = new URL('../migrations/' + file + '.sql', import.meta.url);
    await db.exec(await readFile(path, 'utf8'));
  }
  await db.listen('project_ready', payload => events.push(JSON.parse(payload)));
  assert.deepEqual(await seed(db), { categories: 98, items: 90 });
});

after(() => db.close());

test('the audited directory and physical inventory have independent counts', async () => {
  const categories = await listCategories(db);
  const items = await listInventory(db);
  const tabs = ['TOOLS', 'SUPPLIES', 'HOLIDAY_DECOR'];
  const byTab = tabs.map(tab => categories.filter(row => row.top_tab === tab));
  assert.deepEqual(byTab.map(group => new Set(group.map(row => row.department)).size), [18, 7, 4]);
  assert.deepEqual(byTab.map(group => group.length), [48, 43, 7]);
  const tabById = new Map(categories.map(row => [row.id, row.top_tab]));
  const groups = tabs.map(tab => items.filter(item => tabById.get(item.primary_category_id) === tab));
  assert.deepEqual(groups.map(group => group.length), [43, 31, 16]);
  assert.deepEqual(groups.map(group => group.reduce((sum, row) => sum + row.qty_on_hand, 0)), [52, 363, 126]);
  assert.equal(items.filter(row => row.cross_listed_category_ids.length).length, 1);
  const sprayer = items.find(row => row.brand === 'Avanti');
  for (const aisle of ['Airless Paint Sprayers', 'Paint Guns & Sprayers']) {
    const category = categories.find(row => row.subcategory === aisle);
    assert.deepEqual(await listInventory(db, category.id), [sprayer]);
  }
  assert.equal(items.find(row => row.item_number === '5706498').model_number, 'KOS 224B-03');
  assert.equal(items.find(row => row.model_number === 'CT-260').unit_label, 'kits');
  assert.equal(items.filter(row => row.specs_json.battery_included).length, 2);
});

test('per-unit specs preserve lighted lengths, sets, bulbs and ornament counts', async () => {
  const items = await listInventory(db);
  const lights = items.filter(row => row.specs_json.bulb_count);
  assert.deepEqual(lights.map(row => row.total_length_ft).sort((a, b) => a - b), [61.3, 134, 187.5, 224]);
  const roll = lights.find(row => row.item_number === '6029712');
  assert.equal(roll.qty_on_hand * roll.specs_json.bulb_count, 200);
  const mini = lights.find(row => row.qty_on_hand === 3);
  assert.equal(mini.qty_on_hand * mini.specs_json.lighted_length_ft_each, 177);
  assert.equal(mini.specs_json.amperage, 0.51);
  const ornaments = items.filter(row => row.storage_location === 'Storage Bin 2');
  assert.deepEqual(ornaments.map(row => row.qty_on_hand * row.specs_json.pieces_per_box).sort((a, b) => a - b), [4, 16, 16, 48]);
  assert.equal(items.filter(row => row.storage_location === 'Wood Shop Storage').length, 5);
  assert.equal(items.filter(row => row.upc).length, 9);
  assert.equal(items.filter(row => row.photo_status === 'READY' && row.stock_photo_url.endsWith('.webp?v=08')).length, 90);
  assert.equal(items.filter(row => row.photo_status === 'NONE' && row.stock_photo_url === null).length, 0);
  assert.equal(items.find(row => row.upc === '077985015657').model_number, '1802VAN');
});

test('a rerun preserves edits, custom categories, and pre-existing category UUIDs', async () => {
  const custom = await addCategory(db, {
    top_tab: 'TOOLS', department: 'Test shop', department_icon: 'Hammer', subcategory: 'Blowers', sort_order: 9999
  });
  await db.exec("UPDATE inventory_items SET qty_on_hand = 1.5, photo_status = 'QUEUED' WHERE item_number = '1295939'");
  await db.exec("UPDATE inventory_items SET stock_photo_url = NULL, photo_status = 'NONE' WHERE model_number = '436-015'");
  await db.exec("UPDATE inventory_items SET stock_photo_url = '/custom.webp' WHERE model_number = '438-101'");
  await db.exec("UPDATE inventory_categories SET department_icon = 'Brush' WHERE subcategory = 'Brushes'");
  await db.exec("DELETE FROM inventory_items WHERE item_number = '961862'");
  await db.exec("UPDATE inventory_categories SET id = gen_random_uuid() WHERE department = 'Outdoor Power & Lawn' AND subcategory = 'Blowers'");
  assert.deepEqual(await seed(db), { categories: 0, items: 1 });
  assert.deepEqual(await seed(db), { categories: 0, items: 0 });
  const rows = await listInventory(db);
  const lights = rows.find(row => row.item_number === '1295939');
  assert.deepEqual([lights.qty_on_hand, lights.total_length_ft, lights.photo_status], [1.5, 24, 'QUEUED']);
  const categories = await listCategories(db);
  assert.equal(categories.length, 99);
  assert.equal(categories.find(row => row.subcategory === 'Brushes').department_icon, 'Brush');
  assert.deepEqual(await listInventory(db, custom.id), []);
  assert.equal(rows.length, 90);
  const restored = rows.find(row => row.model_number === '436-015');
  assert.equal(restored.photo_status, 'READY');
  assert(restored.stock_photo_url.endsWith('436-015.webp?v=08'));
  assert.equal(rows.find(row => row.model_number === '438-101').stock_photo_url, '/custom.webp');
});

test('a failed inventory insert rolls the category seed back too', async () => {
  await db.exec("DELETE FROM inventory_categories WHERE subcategory = 'Brushes'");
  await db.exec("DELETE FROM inventory_items WHERE item_number = '961862'");
  await db.exec("ALTER TABLE inventory_items ADD CONSTRAINT test_block CHECK (item_number <> '961862')");
  try {
    await assert.rejects(seed(db), { code: '23514' });
    assert(!(await listCategories(db)).some(row => row.subcategory === 'Brushes'));
  } finally {
    await db.exec('ALTER TABLE inventory_items DROP CONSTRAINT test_block');
    assert.deepEqual(await seed(db), { categories: 1, items: 1 });
  }
});

test('constraints reject broken inventory, invalid sources and dangling cross-listings', async () => {
  const invalid = [
    "UPDATE inventory_items SET qty_on_hand = 'NaN'",
    "UPDATE inventory_items SET qty_on_hand = -1",
    "UPDATE inventory_items SET total_length_ft = 5",
    "UPDATE inventory_items SET photo_status = 'UNKNOWN'",
    "UPDATE inventory_items SET unit_label = 'feet'",
    "UPDATE inventory_items SET cross_listed_category_ids = ARRAY[gen_random_uuid()]",
    "UPDATE inventory_items SET cross_listed_category_ids = ARRAY[primary_category_id]",
    "DELETE FROM inventory_categories WHERE subcategory = 'Paint Guns & Sprayers'",
    "INSERT INTO inventory_transactions(source_type, payload_json) VALUES ('OTHER', '{}')",
    "INSERT INTO inventory_categories SELECT gen_random_uuid(), top_tab, department, department_icon, subcategory, 0 FROM inventory_categories LIMIT 1"
  ];
  for (const sql of invalid) await assert.rejects(db.query(sql), error => ['23503', '23505', '23514', '428C9'].includes(error.code));
  const { rows } = await db.query(`
    INSERT INTO inventory_transactions (source_type, payload_json) VALUES ('MANUAL_STEPPER', '{"delta":-1}') RETURNING *
  `);
  assert.equal(rows[0].payload_json.delta, -1);
  assert(rows[0].created_at);
});

async function project(title, status = 'WAITING_ON_SUPPLIES') {
  const { rows } = await db.query('INSERT INTO projects(title, status) VALUES ($1, $2) RETURNING id', [title, status]);
  return rows[0].id;
}

async function requireStock(id, sku, quantity, consumable = true) {
  await db.query(`
    INSERT INTO project_requirements (project_id, inventory_item_id, required_qty, is_consumable)
    SELECT $1, id, $3, $4 FROM inventory_items WHERE item_number = $2
  `, [id, sku, quantity, consumable]);
}

async function stock(sku, quantity) {
  await db.query('UPDATE inventory_items SET qty_on_hand = $2 WHERE item_number = $1', [sku, quantity]);
}

async function status(id) {
  const { rows } = await db.query('SELECT status FROM projects WHERE id = $1', [id]);
  return rows[0].status;
}

test('one banner per readiness transition, including loss and recovery of reusable tools', async () => {
  const id = await project('Wood shop');
  const empty = await project('No BOM');
  const started = await project('Started', 'IN_PROGRESS');
  const done = await project('Done', 'COMPLETED');
  const start = events.length;
  await requireStock(id, '5706498', 2, false);
  await requireStock(id, '6037888', 1);
  await requireStock(started, '5706498', 2);
  await requireStock(done, '5706498', 2);
  assert.equal(await status(id), 'WAITING_ON_SUPPLIES');
  assert.equal(events.length, start);
  await stock('5706498', 2);
  const [banner] = await activeProjectBanners(db, id);
  assert.equal(banner.title, 'Wood shop');
  assert(Number.isFinite(Date.parse(banner.ready_notified_at)));
  assert.deepEqual(events.at(-1), {
    type: 'PROJECT_READY', active: true, project_id: id, ready_notified_at: banner.ready_notified_at
  });
  await stock('5706498', 3);
  await evaluateProjectReadiness(db);
  assert.deepEqual(await activeProjectBanners(db, id), [banner]);
  assert.equal(events.length, start + 1);
  await stock('5706498', 1.99);
  assert.equal(await status(id), 'WAITING_ON_SUPPLIES');
  assert.deepEqual(await activeProjectBanners(db, id), []);
  await stock('5706498', 2);
  assert.equal(events.length, start + 2);
  assert.equal(await status(id), 'READY_TO_START');
  assert.deepEqual(await Promise.all([empty, started, done].map(status)), ['WAITING_ON_SUPPLIES', 'IN_PROGRESS', 'COMPLETED']);
  await db.query('DELETE FROM project_requirements WHERE project_id = $1', [id]);
  assert.equal(await status(id), 'WAITING_ON_SUPPLIES');
});

test('rollback and temporary coverage do not publish, bulk updates cover multiple BOMs', async () => {
  const ids = [await project('North'), await project('South')];
  for (const id of ids) await requireStock(id, '8639016', 2);
  await assert.rejects(requireStock(ids[0], '8639016', 2), { code: '23505' });
  await assert.rejects(requireStock(ids[0], '6037888', 0), { code: '23514' });
  const start = events.length;
  await db.exec('BEGIN');
  await stock('8639016', 2);
  await db.exec('ROLLBACK');
  assert.equal(await status(ids[0]), 'WAITING_ON_SUPPLIES');
  await db.exec('BEGIN');
  await stock('8639016', 2);
  await stock('8639016', 1);
  await db.exec('COMMIT');
  assert.equal(events.length, start);
  await db.exec("UPDATE inventory_items SET qty_on_hand = 2 WHERE item_number IN ('8639016', '6037888')");
  assert.deepEqual(events.slice(start).map(row => row.project_id).sort(), ids.sort());
  assert.equal((await activeProjectBanners(db)).filter(row => ids.includes(row.project_id)).length, 2);
});

test('every catalog ID resolves to a different reviewed WebP with a complete RIFF payload', async () => {
  const { inventorySnapshot } = await import('../src/core/inventory-store.js');
  const { items } = inventorySnapshot();
  assert.equal(items.length, 111);
  const missing = items.filter(row => row.photo_status !== 'READY' || !row.stock_photo_url);
  assert.deepEqual(missing.map(row => row.name), [], 'Missing reviewed product photos');
  const digests = new Set();
  for (const item of items) {
    assert.equal(item.photo_status, 'READY');
    assert.match(item.stock_photo_url, /^\.\/(?:assets|src)\/inventory-stock\/[a-z0-9-]+\.webp\?v=08$/);
    const bytes = await readFile(new URL('../' + item.stock_photo_url, import.meta.url));
    assert(bytes.length > 1024, item.name);
    assert.equal(bytes.toString('ascii', 0, 4), 'RIFF');
    assert.equal(bytes.readUInt32LE(4) + 8, bytes.length);
    assert.equal(bytes.toString('ascii', 8, 12), 'WEBP');
    assert.match(bytes.toString('ascii', 12, 16), /^VP8[ XL]$/);
    digests.add(createHash('sha256').update(bytes).digest('hex'));
  }
  assert.equal(digests.size, 111);
});
