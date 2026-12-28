import { test } from 'node:test';
import assert from 'node:assert/strict';
import { inventorySnapshot, inventoryCommand } from '../src/core/inventory-store.js';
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
