import { batchUpsert, getSnapshot, subscribe } from '../core/cfo-data-client.js';
import { state } from '../core/state.js';
import { moduleAccess, requireWrite } from '../core/family-auth.js';
import { hydrateInventory, inventorySnapshot, inventoryCommand } from '../core/inventory-store.js';
import { sheetsInventory, inventoryChanges } from './inventory-sync.js';
export { sheetsInventory, inventoryChanges };

const preview = 'collyge.stockroom.preview.v1';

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
