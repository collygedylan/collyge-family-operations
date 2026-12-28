import { hydrateInventory, inventoryBase } from '../core/inventory-store.js';
import { isInventorySeed, migratePhoto } from '../core/inventory-seed.js';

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

// Compare against materialized rows, not the already hydrated view. Never
// publish preview data. Repair only the photo fields of existing cloud rows.
export function inventorySeedRows(remote, cached) {
  const stored = storedInventory(remote);
  const previous = new Map(storedInventory(cached).items.map(row => [row.id, row]));
  const catalog = hydrateInventory({ ...stored });
  const saved = new Map(stored.items.map(row => [row.id, row]));
  const rows = [];
  for (const row of catalog.items) {
    if (!isInventorySeed(row.id)) continue;
    const current = saved.get(row.id);
    const item = migratePhoto(current ?? previous.get(row.id) ?? row);
    if (current === item) continue;
    rows.push({ key: tableKey('items') + row.id, value: serialized(item) });
  }
  return rows;
}
