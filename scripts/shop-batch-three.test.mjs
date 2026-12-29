import assert from 'node:assert/strict';
import { test } from 'node:test';
import { inventorySnapshot, inventoryCommand } from '../src/core/inventory-store.js';
import { inventorySeedRows, sheetsInventory, inventoryChanges } from '../src/services/inventory-sync.js';
import { catalogFor } from '../src/engine/inventory-catalog.js';

const spikes = data => data.items.find(row => row.model_number === '1984-10');

function beforeBatch() {
  const prior = inventorySnapshot();
  prior.items.length = 90;
  const row = spikes(prior);
  delete row.specs_json.shop_batch_three;
  Object.assign(row, { quantity: 75, qty_on_hand: 75, location_balances: { 'Wood Shop': 70, Barn: 5 },
    storage_location: 'Wood Shop (70) · Barn (5)', location: 'Wood Shop (70) · Barn (5)' });
  return { inventory_items: prior.items };
}

test('90 persisted SKUs union with Batch 3 and apply the spike receipt once to actual stock', () => {
  const remote = beforeBatch();
  const patch = inventorySeedRows(remote, {});
  assert.equal(patch.length, 22);
  assert.equal(spikes(inventorySnapshot()).quantity, 71);
  const saved = { ...remote, App_Settings: patch };
  const data = sheetsInventory(saved);
  assert.equal(new Set(data.items.map(row => row.id)).size, 111);
  assert.deepEqual(data.items.slice(0, 90).map(row => row.id), remote.inventory_items.map(row => row.id));
  const added = data.items.slice(90);
  assert.deepEqual(added.map(row => row.quantity), [17, 4, 5, 8, 2, 5, 2, 1, 1, 1, 1, 1, 1, 4, 2, 3, 3, 1, 1, 3, 1]);
  for (const [i, row] of added.entries()) {
    assert.deepEqual(row.location_balances, { [i < 5 ? 'Wood Shop' : 'Barn']: row.quantity });
  }
  assert.equal(catalogFor(data, 'EQUIPMENT').items.length, 12);
  assert.deepEqual(spikes(data).location_balances, { 'Wood Shop': 78, Barn: 5 });
  assert.equal(spikes(data).quantity, 83);
  assert.equal(spikes(data).unit_label, 'stakes');
  assert.deepEqual(inventorySeedRows(saved, remote), []);
  const changed = inventoryCommand(data, 'step', { id: spikes(data).id, delta: -1 });
  const edited = { ...saved, App_Settings: [...patch, ...inventoryChanges(data, changed.data)] };
  assert.equal(spikes(sheetsInventory(edited)).quantity, 82);
  assert.deepEqual(inventorySeedRows(edited, saved), []);
});

test('rekeyed STIHL models are reconciled in place without replacing saved splits or later edits', () => {
  const remote = beforeBatch();
  const imports = inventorySnapshot().items.slice(-3);
  for (const item of imports) {
    delete item.specs_json.shop_batch_three;
    item.id = crypto.randomUUID();
    item.model_number = item.model_number.replaceAll(' ', '-').toLowerCase();
    item.name = 'Imported ' + item.model_number;
    item.location_balances = { Barn: 7 };
  }
  remote.inventory_items.push(...imports);
  const saved = { ...remote, App_Settings: inventorySeedRows(remote, {}) };
  const data = sheetsInventory(saved);
  assert.equal(data.items.length, 111);
  const counts = data.items.filter(row => imports.some(item => item.id === row.id)).map(row => row.quantity);
  assert.deepEqual(counts, [1, 3, 1]);
  assert.deepEqual(inventorySeedRows(saved, {}), []);
  const split = inventoryCommand(data, 'manageStock', { id: imports[1].id, operation: 'breakdown',
    location_balances: { 'Pool House': 2, Barn: 3 } });
  const updated = { ...saved, App_Settings: [...saved.App_Settings, ...inventoryChanges(data, split.data)] };
  const item = sheetsInventory(updated).items.find(row => row.id === imports[1].id);
  assert.deepEqual(item.location_balances, { 'Pool House': 2, Barn: 3 });
  assert.deepEqual(inventorySeedRows(updated, {}), []);
});
