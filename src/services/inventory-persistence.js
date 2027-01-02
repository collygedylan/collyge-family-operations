import { batchUpsert, getSnapshot, subscribe } from '../core/cfo-data-client.js';
import { state } from '../core/state.js';
import { moduleAccess, requireWrite } from '../core/family-auth.js';
import { hydrateInventory, inventorySnapshot, inventoryCommand } from '../core/inventory-store.js';
import { sheetsInventory, inventoryChanges } from './inventory-sync.js';
import { stockFields } from '../core/inventory-locations.js';
import { familySession, watchFamily } from './family-session.js';
export { sheetsInventory, inventoryChanges };

const preview = 'collyge.stockroom.preview.v1';
const locations = { wood_shop: 'Wood Shop', well_house: 'Well House', barn: 'Barn', green_house: 'Green House' };
const newAisles = { 'Caulking Tools': 'Ratchet Caulk Guns', 'Pipe Cutters': 'Pliers & Pipe Wrenches' };

export function hasFamilyStock() {
  return Boolean(familySession(state.username));
}

function stockProduct(row, categories) {
  const aisle = newAisles[row.category] ?? row.category;
  const category = categories.find(entry => entry.subcategory === aisle);
  if (!category) throw Error('New inventory category unavailable. Reload the catalog.');
  const local = /^\.\/assets\/inventory-stock\/[a-z0-9-]+\.webp$/i.test(row.image_path);
  const photo = local ? row.image_path : null;
  return {
    id: row.id, name: row.name, unit_label: row.unit_label, brand: row.brand,
    model_number: row.model, item_number: row.item_number, primary_category_id: category.id,
    cross_listed_category_ids: [], specs_json: {}, upc: null, length_ft_each: null,
    raw_photo_url: null, stock_photo_url: photo, photo_status: photo ? 'READY' : 'NONE'
  };
}

function productCounts(row, base) {
  const balances = { ...row.other_balances };
  for (const [field, name] of Object.entries(locations)) balances[name] = Number(row[field]);
  const stock = stockFields({ location_balances: balances, storage_location: base.storage_location });
  return {
    ...base, ...stock, unit_price: row.unit_price == null ? null : Number(row.unit_price),
    total_length_ft: base.length_ft_each ? base.length_ft_each * stock.quantity : null
  };
}

export function familyInventory(snapshot, rows) {
  if (!rows?.length) throw Error('Family stock is not available yet.');
  const prior = new Map(snapshot.items.map(item => [item.id, item]));
  const items = rows.map(row => {
    const base = prior.get(row.id) ?? stockProduct(row, snapshot.categories);
    return productCounts(row, base);
  });
  return { ...snapshot, items };
}

export function stockMutation(snapshot, action, input) {
  if (!['step', 'manageStock'].includes(action)) throw Error('Only count changes and moves are available here.');
  const { data, result, events } = inventoryCommand(snapshot, action, input);
  const before = snapshot.items.find(item => item.id === input.id);
  const after = data.items.find(item => item.id === input.id);
  const expected = before.location_balances;
  const replacement = after.location_balances;
  return { result, events, args: { stock_id: before.id, expected, replacement } };
}

async function saveStock(scope, snapshot, action, input) {
  if (!scope.person.can_edit_stockroom) throw Error('Stock access is read-only.');
  const { args, result, events } = stockMutation(snapshot, action, input);
  const { data, error } = await scope.client.rpc('change_stock_counts', args);
  if (error || data !== input.id) {
    await scope.sync.refresh(['cfo_stock_items']);
    throw Error('Stock change not confirmed. Check the latest count and ledger before retrying.');
  }
  scope.signal.throwIfAborted();
  await scope.sync.refresh(['cfo_stock_items']);
  scope.signal.throwIfAborted();
  reportProjects(events);
  return result;
}

function reportProjects(events) {
  for (const detail of events) window.dispatchEvent(new CustomEvent('inventory:project-ready', { detail }));
}

function localInventory() {
  const raw = localStorage.getItem(preview);
  if (!raw) return inventorySnapshot();
  const saved = JSON.parse(raw);
  const before = saved.items;
  const data = hydrateInventory(saved);
  const changed = data.items.some((row, i) => !before[i]?.location_balances ||
    row.specs_json.shop_batch_three !== before[i].specs_json?.shop_batch_three ||
    row.stock_photo_url !== before[i]?.stock_photo_url ||
    row.photo_status !== before[i]?.photo_status);
  if (changed) localStorage.setItem(preview, JSON.stringify(data));
  return data;
}

function watchPreview(signal, refresh) {
  window.addEventListener('inventory:preview-changed', refresh, { signal });
  window.addEventListener('storage', event => {
    if (event.key === preview || event.key === null) refresh();
  }, { signal });
}

export function inventoryAdapter(signal, refresh) {
  const owner = state.username;
  const scope = familySession(owner);
  const read = (background = false) => {
    if (owner !== state.username || (signal.aborted && !background)) throw Error('Session changed. Reopen inventory.');
    if (owner && moduleAccess(owner, 'stockroom') === 'HIDDEN') throw Error('Inventory access changed.');
    if (scope !== familySession(owner)) throw Error('Family connection changed. Reopen inventory.');
    if (scope) return familyInventory(inventorySnapshot(), scope.tables.cfo_stock_items);
    return owner ? sheetsInventory(getSnapshot()) : localInventory();
  };
  const dispatch = (action, input, background = false) => {
    if (owner) requireWrite('stockroom');
    const snapshot = read(background);
    if (scope) return saveStock(scope, snapshot, action, input);
    const { data, result, events } = inventoryCommand(snapshot, action, input);
    if (owner) {
      const rows = inventoryChanges(snapshot, data);
      if (rows.length) batchUpsert('App_Settings', rows);
    } else {
      localStorage.setItem(preview, JSON.stringify(data));
      window.dispatchEvent(new Event('inventory:preview-changed'));
    }
    reportProjects(events);
    return result;
  };
  if (scope) watchFamily(signal, refresh);
  else if (owner) signal.addEventListener('abort', subscribe(refresh), { once: true });
  else watchPreview(signal, refresh);
  const background = { read: () => read(true), dispatch: (action, input) => dispatch(action, input, true) };
  return { read, dispatch, background };
}
