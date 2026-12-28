import { batchUpsert, getSnapshot, subscribe } from '../core/cfo-data-client.js';
import { state } from '../core/state.js';
import { moduleAccess, requireWrite } from '../core/family-auth.js';
import { hydrateInventory, inventoryBase, inventorySnapshot, inventoryCommand } from '../core/inventory-store.js';

const preview = 'collyge.stockroom.preview.v1';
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

export function sheetsInventory(snapshot) {
  // Match the new batch against saved product codes before adding any defaults.
  const data = inventoryBase();
  for (const name of Object.keys(tableNames)) {
    data[name] = readSettings(snapshot.App_Settings ?? [], name, snapshot[tableNames[name]] ?? data[name]);
  }
  return hydrateInventory(data);
}

export function inventoryChanges(before, after) {
  return Object.keys(tableNames).flatMap(name => changedRows(before, after, name));
}

function localInventory() {
  const raw = localStorage.getItem(preview);
  return raw ? hydrateInventory(JSON.parse(raw)) : inventorySnapshot();
}

export function inventoryAdapter(signal, refresh) {
  const owner = state.username;
  const read = (background = false) => {
    if (owner !== state.username || (signal.aborted && !background)) throw Error('Session changed. Reopen inventory.');
    if (owner && moduleAccess(owner, 'stockroom') === 'HIDDEN') throw Error('Inventory access changed.');
    return owner ? sheetsInventory(getSnapshot()) : localInventory();
  };
  const dispatch = (action, input, background = false) => {
    if (owner) requireWrite('stockroom');
    const snapshot = read(background);
    const { data, result, events } = inventoryCommand(snapshot, action, input);
    if (owner) {
      const rows = inventoryChanges(snapshot, data);
      if (rows.length) batchUpsert('App_Settings', rows);
    } else {
      localStorage.setItem(preview, JSON.stringify(data));
      window.dispatchEvent(new Event('inventory:preview-changed'));
    }
    for (const detail of events) window.dispatchEvent(new CustomEvent('inventory:project-ready', { detail }));
    return result;
  };
  if (owner) signal.addEventListener('abort', subscribe(refresh), { once: true });
  else {
    window.addEventListener('inventory:preview-changed', refresh, { signal });
    window.addEventListener('storage', event => {
      if (event.key === preview || event.key === null) refresh();
    }, { signal });
  }
  const background = { read: () => read(true), dispatch: (action, input) => dispatch(action, input, true) };
  return { read, dispatch, background };
}
