import { hydrateInventory, inventoryBase } from '../core/inventory-store.js';
import { stockFields } from '../core/inventory-locations.js';
import { isInventorySeed, migratePhoto, reconcileBatch } from '../core/inventory-seed.js';

const prefix = 'stockroom_';
const tableNames = {
  categories: 'inventory_categories', items: 'inventory_items',
  projects: 'projects', requirements: 'project_requirements', transactions: 'inventory_transactions'
};

function tableKey(name) {
  return prefix + tableNames[name] + '_';
}

function readSettings(rows, name, initial) {
  const records = new Map(initial.map(row => [row.id, row]));
  const key = tableKey(name);
  for (const setting of rows) {
    if (!setting.key.startsWith(key)) continue;
    const value = JSON.parse(setting.value);
    const id = setting.key.slice(key.length);
    if (value === null) records.delete(id);
    else if (value.id === id) records.set(id, value);
    else throw Error('Invalid inventory record. Check sync before editing.');
  }
  return [...records.values()];
}

function serialized(row) {
  // PostgreSQL generates footage. Every client derives it again on read.
  const record = { ...row };
  delete record.total_length_ft;
  return JSON.stringify(record);
}

function changedRows(previous, current, name) {
  const before = new Map(previous[name].map(row => [row.id, serialized(row)]));
  const changes = [];
  const key = tableKey(name);
  for (const row of current[name]) {
    const value = serialized(row);
    if (value !== before.get(row.id)) changes.push({ key: key + row.id, value });
    before.delete(row.id);
  }
  for (const id of before.keys()) changes.push({ key: key + id, value: 'null' });
  return changes;
}

function storedInventory(snapshot) {
  const data = inventoryBase();
  for (const name of Object.keys(tableNames)) {
    data[name] = readSettings(snapshot.App_Settings ?? [], name, snapshot[tableNames[name]] ?? data[name]);
  }
  return data;
}

export function sheetsInventory(snapshot) {
  return hydrateInventory(storedInventory(snapshot));
}

export function inventoryChanges(before, after) {
  return Object.keys(tableNames).flatMap(name => changedRows(before, after, name));
}

// A successful write can precede the next bootstrap's snapshot. Keep a
// newer saved item locally without replaying its delta or overriding a deletion.
export function newerInventoryRows(remote, cached) {
  const key = tableKey('items');
  const incoming = new Map(storedInventory(remote).items.map(row => [row.id, row]));
  const deleted = new Set(remote.App_Settings.filter(row => row.value === 'null').map(row => row.key));
  const kept = [];
  for (const saved of cached.App_Settings) {
    if (!saved.key.startsWith(key) || saved.value === 'null' || deleted.has(saved.key)) continue;
    const item = JSON.parse(saved.value);
    if (saved.key !== key + item.id) throw Error('Invalid inventory record. Check sync before editing.');
    const current = incoming.get(item.id);
    if (!current && !isInventorySeed(item.id)) kept.push(saved);
    if (current && Date.parse(item.updated_at) > (Date.parse(current.updated_at) || 0)) kept.push(saved);
  }
  return kept;
}

// Compare against materialized rows, not the already hydrated view. Never
// publish preview data. Upgrade legacy locations and photos in the same write.
export function inventorySeedRows(remote, cached) {
  const stored = storedInventory(remote);
  const previous = new Map(storedInventory(cached).items.map(row => [row.id, row]));
  const catalog = hydrateInventory({ ...stored });
  const saved = new Map(stored.items.map(row => [row.id, row]));
  const rows = [];
  for (const row of catalog.items) {
    const current = saved.get(row.id);
    const prior = previous.get(row.id);
    if (!current && !isInventorySeed(row.id)) continue;
    const keepSplit = prior?.location_balances && !current?.location_balances &&
      Object.keys(prior.location_balances).length > 1 &&
      !(Date.parse(current?.updated_at) > Date.parse(prior.updated_at));
    const item = migratePhoto(reconcileBatch(keepSplit ? prior : current ?? prior ?? row));
    const fields = stockFields(item);
    if (current === item && JSON.stringify(item.location_balances) === JSON.stringify(fields.location_balances) &&
        item.location === fields.location &&
        item.quantity === fields.quantity && item.qty_on_hand === fields.quantity &&
        item.storage_location === fields.location) continue;
    rows.push({ key: tableKey('items') + row.id, value: serialized({ ...item, ...fields }) });
  }
  return rows;
}
