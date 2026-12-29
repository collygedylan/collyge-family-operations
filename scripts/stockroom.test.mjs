import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { accounts, rememberLogin, savedLogin } from '../src/core/family-auth.js';
import { batchUpsert, restoreDevice, getSnapshot, syncNow, signOut } from '../src/core/cfo-data-client.js';
import { blueprint } from '../src/core/seed-blueprint-data.js';
import { inventorySeedRows } from '../src/services/inventory-sync.js';
import { inventorySnapshot, inventoryCommand, hydrateInventory } from '../src/core/inventory-store.js';
import { catalogFor, footage, visibleItems } from '../src/engine/inventory-catalog.js';
import { inventoryChanges, sheetsInventory } from '../src/services/inventory-persistence.js';

function session() {
  let snapshot = inventorySnapshot();
  const command = (action, input) => {
    const next = inventoryCommand(snapshot, action, input);
    snapshot = next.data;
    return next;
  };
  return { read: () => snapshot, command };
}

test('holiday footage and query fields follow live quantities', () => {
  const { command, read } = session();
  const holiday = catalogFor(read(), 'HOLIDAY_DECOR');
  const row = holiday.items.find(item => item.item_number === '1295939');
  assert.equal(footage(holiday.items, holiday.categories, 'Christmas Lights'), '606.8');
  assert.equal(footage(holiday.items, holiday.categories, 'Power & Mounting'), '50');
  command('step', { id: row.id, delta: 1 });
  const updated = catalogFor(read(), 'HOLIDAY_DECOR');
  assert.equal(footage(updated.items, updated.categories, 'Christmas Lights'), '622.8');
  const tools = catalogFor(read(), 'TOOLS');
  for (const query of ['Kobalt KJB 124B-03', '#961862', '961862 Wood Shop', 'NCV wand']) {
    assert.equal(visibleItems(read(), tools, { query }).length, 1);
  }
  assert.equal(visibleItems(read(), tools, { stock: 'out', query: '' }).length, 0);
});

test('planned supplies start empty and join both projects, start consumes once and preserves tools', () => {
  const { command, read } = session();
  const primary = read().categories.find(row => row.subcategory === 'Caulk & Sealants');
  const tool = read().items.find(item => item.brand === 'Avanti');
  const first = command('createProject', { title: 'Shop' }).result.id;
  const second = command('createProject', { title: 'Garage' }).result.id;
  command('requirement', {
    project_id: first, planned: true, primary_category_id: primary.id, name: 'Sealant', unit_label: 'tubes',
    required_qty: '1.5', is_consumable: true
  });
  const product = read().items.at(-1);
  assert.equal(product.qty_on_hand, 0);
  command('requirement', { project_id: first, inventory_item_id: tool.id, required_qty: 1, is_consumable: false });
  command('requirement', { project_id: second, inventory_item_id: product.id, required_qty: 2, is_consumable: true });
  assert.throws(() => command('startProject', { id: first }), /required quantities/);
  assert.equal(command('step', { id: product.id, delta: 1 }).events.length, 0);
  assert.equal(command('step', { id: product.id, delta: 1 }).events.length, 2);
  const before = read();
  command('startProject', { id: first });
  assert.equal(read().projects.find(row => row.id === second).status, 'WAITING_ON_SUPPLIES');
  assert.equal(read().items.at(-1).qty_on_hand, 0.5);
  assert.equal(read().items.find(row => row.id === tool.id).qty_on_hand, tool.qty_on_hand);
  assert.equal(inventoryChanges(before, read()).length, 3);
  assert.throws(() => command('startProject', { id: first }), /already started/);
  assert.throws(() => command('removeRequirement', { id: read().requirements[0].id }), /already started/);
  command('completeProject', { id: first });
  assert.throws(() => command('completeProject', { id: first }), /started project/);
  assert.equal(read().items.at(-1).qty_on_hand, 0.5);
});

test('signed-in changes round trip through compact Settings rows and preserve removals', () => {
  const { command, read } = session();
  const before = read();
  const row = before.items.find(item => item.name.startsWith('Orange Single-Outlet'));
  const project = command('createProject', { title: 'Lighting' }).result;
  command('requirement', { project_id: project.id, inventory_item_id: row.id, required_qty: 2 });
  command('step', { id: row.id, delta: 1 });
  const changes = inventoryChanges(before, read());
  assert.equal(changes.length, 3);
  assert(changes.every(entry => entry.value.length < 49000 && !entry.value.includes('total_length_ft')));
  const saved = sheetsInventory({ App_Settings: changes });
  assert.equal(saved.items.find(item => item.id === row.id).total_length_ft, 50);
  assert.deepEqual(saved.projects, read().projects);
  command('removeRequirement', { id: read().requirements[0].id });
  const restored = sheetsInventory({ App_Settings: [...changes, ...inventoryChanges(saved, read())] });
  assert.equal(restored.requirements.length, 0);
  assert.equal(restored.projects[0].status, 'WAITING_ON_SUPPLIES');
});

test('validation and failed saves leave the original catalog intact', () => {
  const { command, read } = session();
  const initial = read();
  const { id, subcategory } = initial.categories[0];
  assert.throws(() => command('newAisle', { parent: id, subcategory: subcategory.toUpperCase() }), /already exists/);
  const item = initial.items[0];
  assert.throws(() => command('saveItem', { ...item, qty_on_hand: -2 }), /positive quantity/);
  assert.throws(() => command('saveItem', { ...item, stock_photo_url: 'javascript:alert(1)' }), /HTTPS/);
  assert.throws(() => command('saveItem', { ...item, cross_listed_category_ids: ['unknown'] }), /unavailable/);
  assert.throws(() => command('saveItem', { ...item, updated_at: 'outdated' }), /Stock changed/);
  assert.equal(read(), initial);
  command('saveItem', { ...item, raw_photo_url: '/raw.webp', stock_photo_url: '/photo.webp', use_raw: true });
  assert.equal(read().items[0].photo_status, 'USE_RAW');
});

test('a read-only bridge snapshot stays intact while browser changes are overlaid', () => {
  const data = inventorySnapshot();
  const item = Object.freeze(data.items[0]);
  const snapshot = {
    inventory_items: [item], inventory_categories: data.categories, projects: [], project_requirements: []
  };
  const original = sheetsInventory(snapshot);
  const { data: updated } = inventoryCommand(original, 'step', { id: item.id, delta: -1 });
  const App_Settings = inventoryChanges(original, updated);
  assert.equal(sheetsInventory({ ...snapshot, App_Settings }).items[0].qty_on_hand, 13);
  assert.equal(snapshot.inventory_items[0].qty_on_hand, 14);
});

function legacyRow(row) {
  delete row.location_balances;
  delete row.location;
  delete row.quantity;
  return row;
}

function legacyInventory() {
  const legacy = inventorySnapshot();
  legacy.items.length = 63;
  legacy.items.forEach(legacyRow);
  legacy.categories = legacy.categories.slice(0, 80);
  legacy.items[0].id = crypto.randomUUID();
  Object.assign(legacy.items[1], { qty_on_hand: 78, storage_location: 'Custom rack', name: 'Saved product' });
  const original = legacy.items.find(row => row.model_number === 'TRS-5CF-K 35251');
  original.model_number = 'TRS-5CF-K';
  return legacy;
}

function assertUpgrade(data) {
  assert.equal(data.items.length, 111);
  assert.equal(new Set(data.items.map(item => item.id)).size, 111);
  assert.equal(data.items.filter(row => row.model_number === 'TRS-5CF-K').length, 2);
  const saved = data.items.find(row => row.name === 'Saved product');
  assert.equal(saved.qty_on_hand, 78);
  assert.equal(saved.storage_location, 'Custom rack');
  assert(data.items.some(row => row.model_number === 'DSVT3R770'));
  assert.equal(data.categories.length, 110);
}

test('partial legacy catalogs merge all missing seeds without reverting saved rows or colliding spades', () => {
  const prior = legacyInventory();
  const upgraded = hydrateInventory(structuredClone(prior));
  assertUpgrade(upgraded);
  assert.deepEqual(hydrateInventory(structuredClone(upgraded)), upgraded);
  const remote = { inventory_items: Object.freeze(prior.items), inventory_categories: Object.freeze(prior.categories) };
  assertUpgrade(sheetsInventory(remote));
  const cached = { inventory_items: structuredClone(upgraded.items) };
  legacyRow(cached.inventory_items.find(row => row.model_number === 'DSVT3R770')).qty_on_hand = 86;
  const patch = inventorySeedRows(remote, cached);
  assert.equal(patch.length, 111);
  assert.equal(patch.filter(record => !prior.items.some(item => record.key.endsWith(item.id))).length, 48);
  const saved = sheetsInventory({ ...remote, App_Settings: patch });
  assertUpgrade(saved);
  assert.equal(saved.items.find(row => row.model_number === 'DSVT3R770').qty_on_hand, 86);
  const gap = structuredClone(saved);
  gap.items.splice(3, 1);
  assertUpgrade(hydrateInventory(gap));
});

function legacyDevice(t, tables) {
  const storage = new Map();
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    get length() { return storage.size; },
    key: i => [...storage.keys()][i],
    getItem: key => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, value),
    removeItem: key => storage.delete(key)
  } });
  rememberLogin({ user: accounts[3], permissions: { stockroom: 'FULL_EDIT' }, must_reset_password: false,
    expires_at: Date.now() + 60000, session_token: randomBytes(32).toString('base64url') });
  const { url, username } = savedLogin();
  const key = 'collyge.data.v1.' + url + ':' + username + ':snapshot';
  localStorage.setItem(key, JSON.stringify({ tables }));
  t.after(() => {
    signOut();
    delete globalThis.localStorage;
  });
  restoreDevice();
  return key;
}

test('cached 63 Settings items boot as 111 and sync migration and absent 48 once with write permission', async t => {
  const remote = structuredClone(blueprint());
  const { items } = legacyInventory();
  const prefix = 'stockroom_inventory_items_';
  remote.App_Settings.push(...items.map(row => ({ key: prefix + row.id, value: JSON.stringify(row) })));
  const key = legacyDevice(t, remote);
  assertUpgrade(sheetsInventory(getSnapshot()));
  let permission = 'VIEW_ONLY';
  const writes = [];
  t.mock.method(globalThis, 'fetch', async (_, options) => {
    const { action, rows, username, tab } = JSON.parse(options.body);
    if (action === 'bootstrap') return Response.json({ ok: true, username, tables: remote, permissions: { stockroom: permission } });
    assert.equal(action, 'batch_upsert');
    assert.equal(tab, 'App_Settings');
    writes.push(rows.length);
    const keys = new Set(rows.map(row => row.key));
    remote.App_Settings = remote.App_Settings.filter(row => !keys.has(row.key)).concat(rows);
    return Response.json({ ok: true, written: rows.length });
  });
  assertUpgrade(sheetsInventory(await syncNow()));
  assert.deepEqual(writes, []);
  permission = 'FULL_EDIT';
  assertUpgrade(sheetsInventory(await syncNow()));
  assertUpgrade(sheetsInventory(await syncNow()));
  assert.deepEqual(writes, [111]);
  const count = tables => tables.App_Settings.filter(row => row.key.startsWith(prefix)).length;
  assert.equal(count(remote), 111);
  assert.equal(count(JSON.parse(localStorage.getItem(key)).tables), 111);
});

test('reconcile blank and obsolete stock photos without overwriting edits or private photos', () => {
  const { items } = inventorySnapshot();
  const stored = structuredClone(items);
  const stale = [null, '', 'data:image/svg+xml,tool', './assets/inventory-stock/wrong.webp', items[4].stock_photo_url + '0'];
  for (const [i, url] of stale.entries()) {
    Object.assign(legacyRow(stored[i]), { qty_on_hand: 44, storage_location: 'Office', stock_photo_url: url, photo_status: 'NONE' });
  }
  stored[5].stock_photo_url = 'local-photo:' + stored[5].id;
  stored[6].photo_status = 'USE_RAW';
  stored[6].raw_photo_url = 'local-photo:' + stored[6].id;
  const remote = { inventory_items: stored };
  const rows = inventorySeedRows(remote, {});
  assert.equal(rows.length, stale.length);
  const saved = { ...remote, App_Settings: rows };
  assert.deepEqual(inventorySeedRows(saved, {}), []);
  const upgraded = sheetsInventory(saved);
  for (const [i, row] of upgraded.items.slice(0, stale.length).entries()) {
    assert.equal(row.stock_photo_url, items[i].stock_photo_url);
    assert.equal(row.qty_on_hand, 44);
    assert.equal(row.storage_location, 'Office');
  }
  assert.equal(upgraded.items[5].stock_photo_url, stored[5].stock_photo_url);
});

test('one +8 adjustment keeps EasyFlex unique, validates inputs and preserves a filtered card across zero', () => {
  const before = inventorySnapshot();
  const spikes = before.items.filter(row => row.model_number === '1984-10');
  assert.equal(spikes.length, 1);
  const [item] = spikes;
  assert.equal(item.unit_label, 'stakes');
  const id = item.id;
  const filter = { query: '1984-10', location: 'Wood Shop', stock: 'out', retainedId: id };
  const adjust = delta => inventoryCommand(before, 'step', { id, delta });
  for (const invalid of [-8, 0, 1.5, '8', NaN, Infinity, Number.MAX_SAFE_INTEGER]) {
    assert.throws(() => adjust(invalid), /positive|quantity/);
  }
  legacyRow(item).qty_on_hand = 0;
  const { data } = adjust(8);
  assert.equal(inventoryChanges(before, data).length, 1);
  const catalog = catalogFor(data, 'SUPPLIES');
  const matches = visibleItems(data, catalog, filter);
  assert.equal(matches.length, 1);
  assert.equal(matches[0].item.qty_on_hand, 8);
  assert.equal(visibleItems(data, catalog, { ...filter, retainedId: undefined }).length, 0);
  assert.equal(visibleItems(data, catalog, { ...filter, query: 'mower' }).length, 0);
});

test('an acknowledged +8 survives stale bootstrap, device restore and row reordering without replay', async t => {
  const remote = structuredClone(blueprint());
  remote.App_Settings.push(...inventorySeedRows(remote, {}));
  const key = legacyDevice(t, remote);
  const before = sheetsInventory(getSnapshot());
  const item = before.items.find(row => row.model_number === '1984-10');
  const { data } = inventoryCommand(before, 'step', { id: item.id, delta: 8 }, '2030-01-01T00:00:00Z');
  const writes = [];
  t.mock.method(globalThis, 'fetch', async (_, options) => {
    const { action, username, rows } = JSON.parse(options.body);
    if (action === 'bootstrap') return Response.json({ ok: true, username, tables: remote });
    assert.equal(action, 'batch_upsert');
    writes.push(...rows);
    return Response.json({ ok: true, written: rows.length });
  });
  batchUpsert('App_Settings', inventoryChanges(before, data));
  const spikes = tables => sheetsInventory(tables).items.filter(row => row.model_number === '1984-10');
  const amounts = tables => spikes(tables).map(row => row.qty_on_hand);
  assert.deepEqual(amounts(await syncNow()), [item.qty_on_hand + 8]);
  restoreDevice();
  assert.deepEqual(amounts(JSON.parse(localStorage.getItem(key)).tables), [item.qty_on_hand + 8]);
  assert.deepEqual(amounts(await syncNow()), [item.qty_on_hand + 8]);
  assert.equal(writes.length, 1);
  const newer = { ...JSON.parse(writes[0].value), qty_on_hand: 99, quantity: 99,
    location_balances: { 'Wood Shop': 99 }, updated_at: '2030-01-01T00:00:01Z' };
  remote.App_Settings = remote.App_Settings.filter(row => row.key !== writes[0].key);
  remote.App_Settings.push({ key: writes[0].key, value: JSON.stringify(newer) });
  assert.deepEqual(amounts(await syncNow()), [99]);
  assert.equal(writes.length, 1);
});
test('legacy aliases, move all, split, filtered adjustments and Sheets preserve individual balances', () => {
  const { read, command } = session();
  const seed = read().items.find(row => row.model_number === '1984-10');
  const id = seed.id;
  delete seed.qty_on_hand;
  delete seed.storage_location;
  Object.assign(legacyRow(seed), { location: '', quantity: 10 });
  hydrateInventory(read());
  const item = () => read().items.find(row => row.id === id);
  const change = input => command('manageStock', { id, ...input });
  assert.deepEqual(item().location_balances, { 'Wood Shop': 10 });
  change({ operation: 'move', to: 'Barn' });
  assert.equal(item().location, 'Barn');
  assert.deepEqual(item().location_balances, { Barn: 10 });
  change({ operation: 'move', to: 'Wood Shop' });
  const before = read();
  const transfer = { operation: 'transfer', from: 'Wood Shop', to: 'Well House', amount: 4 };
  change(transfer);
  assert.deepEqual(item().location_balances, { 'Wood Shop': 6, 'Well House': 4 });
  assert.equal(item().location, 'Wood Shop (6) · Well House (4)');
  assert.equal(item().quantity, 10);
  assert.throws(() => change({ ...transfer, amount: 7 }), /Not enough/);
  assert.throws(() => change({ ...transfer, to: 'Wood Shop' }), /different/);
  change({ operation: 'adjust', to: 'Well House', delta: 8 });
  const split = item();
  assert.deepEqual(split.location_balances, { 'Wood Shop': 6, 'Well House': 12 });
  assert.equal(split.quantity, 18);
  assert.equal(split.storage_location, split.location);
  assert.equal(split.qty_on_hand, split.quantity);
  command('saveItem', { ...split, name: 'New name' });
  assert.deepEqual(item().location_balances, split.location_balances);
  const changes = inventoryChanges(before, read());
  assert.equal(changes.length, 1);
  const saved = { App_Settings: changes };
  const loaded = sheetsInventory(saved);
  assert.deepEqual(loaded.items.find(row => row.id === id), item());
  const old = { ...seed, updated_at: '2000-01-01' };
  const repair = inventorySeedRows({ inventory_items: [old] }, saved);
  assert.deepEqual(JSON.parse(repair.find(row => row.key.endsWith(id)).value).location_balances, split.location_balances);
  assert.deepEqual(inventorySeedRows({ inventory_items: loaded.items }, {}), []);
});

test('decimal breakdown, negative adjustments, transfers, empty buildings and custom locations', () => {
  const { read, command } = session();
  const id = read().items[0].id;
  const change = input => command('manageStock', { id, ...input });
  const item = () => read().items[0];
  change({ operation: 'breakdown', location_balances: { Barn: 0.3, Shed: 2, 'Pool House': 0 } });
  assert.equal(item().qty_on_hand, 2.3);
  assert.throws(() => change({ operation: 'adjust', to: 'Barn', delta: -8 }), /Not enough/);
  assert.throws(() => change({ operation: 'breakdown', location_balances: { Barn: -1 } }), /positive/);
  assert.throws(() => change({ operation: 'move', to: 'Barn', updated_at: 'old' }), /Stock changed/);
  change({ operation: 'adjust', to: 'Barn', delta: -0.1 });
  assert.equal(item().location, 'Barn (0.2) · Shed (2)');
  change({ operation: 'transfer', from: 'Barn', to: 'Shed', amount: 0.2 });
  assert.deepEqual(item().location_balances, { Shed: 2.2 });
  command('step', { id, to: 'Barn', delta: 1 });
  command('step', { id, to: 'Shed', delta: -1 });
  assert.deepEqual(item().location_balances, { Barn: 1, Shed: 1.2 });
  change({ operation: 'breakdown', location_balances: { Barn: 0, Shed: 0 } });
  assert.deepEqual(item().location_balances, {});
  assert.equal(item().qty_on_hand, 0);
});
test('a matched receipt and a consumable project keep split stock totals in sync', () => {
  const { read, command } = session();
  const { id, primary_category_id } = read().items.find(row => row.model_number === '1984-10');
  const item = () => read().items.find(row => row.id === id);
  command('manageStock', { id, operation: 'breakdown', location_balances: { Barn: 3, 'Wood Shop': 2 } });
  command('importReceipt', { transactionId: crypto.randomUUID(), line_items: [{
    clean_product_name: 'Spikes', matched_existing_item_id: id, qty_purchased: 2, is_inventory_candidate: true,
    suggested_category_id: primary_category_id
  }] });
  assert.deepEqual(item().location_balances, { 'Wood Shop': 4, Barn: 3 });
  const project_id = command('createProject', { title: 'Path' }).result.id;
  command('requirement', { project_id, inventory_item_id: id, required_qty: 5, is_consumable: true });
  command('startProject', { id: project_id });
  assert.deepEqual(item().location_balances, { Barn: 2 });
  assert.equal(item().quantity, 2);
  assert.equal(item().storage_location, 'Barn');
});
