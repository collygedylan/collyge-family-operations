import { locationChange, stockTarget } from '../core/inventory-locations.js';
import { inventoryCommand } from '../core/inventory-store.js';
import { format } from '../engine/inventory-catalog.js';
import { metricTile, openFieldKeypad } from './field-keypad.js';
import { escapeHtml as h } from './stockroom-icons.js';

const bins = ['Wood Shop', 'Well House', 'Barn', 'Green House'];
const low = item => item.qty_on_hand <= 1;

export function projectedCatalog({ filter, pending, catalog }) {
  const items = catalog.items.map(item => pending.get(item.id) ?? item)
    .filter(item => !filter.low || low(item) || item.id === filter.retainedId);
  return { ...catalog, items };
}

function breakdown(item, values) {
  const location_balances = { ...item.location_balances };
  bins.forEach((name, index) => { location_balances[name] = values[index]; });
  const input = { id: item.id, updated_at: item.updated_at, operation: 'breakdown', location_balances };
  const next = locationChange(item, input);
  return JSON.stringify(next.location_balances) === JSON.stringify(item.location_balances) ? null : input;
}

function stockPill(name, count, active) {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = name + ' · ';
  const badge = document.createElement('span');
  badge.textContent = count;
  button.append(badge);
  button.setAttribute('aria-pressed', String(active));
  return button;
}

export function buildingFilters(root, catalog, filter, locations) {
  const rail = root.querySelector('.sr-buildings');
  const additional = rail.querySelector('[data-building="Pool House"]');
  const count = catalog.items.filter(item => stockTarget(item, bins[3]).count > 0).length;
  const house = stockPill(bins[3], count, filter.location === bins[3]);
  house.dataset.building = bins[3];
  if (!locations.includes(bins[3])) locations.push(bins[3]);
  const warning = stockPill('Low / 0 Stock', catalog.items.filter(low).length, filter.low);
  warning.dataset.low = '';
  warning.title = 'One unit or less across all locations';
  rail.firstElementChild.firstChild.textContent = 'All · ';
  if (filter.low) rail.firstElementChild.setAttribute('aria-pressed', 'false');
  rail.append(house, warning, additional);
}

export function specifications(item) {
  const attributes = Object.entries(item.specs_json).filter(([, v]) => v && typeof v !== 'object');
  const extra = attributes.map(([key, value]) => key.replaceAll('_', ' ') + ' ' + value);
  const specs = [item.brand, item.upc, ...extra].filter(Boolean).join(' · ');
  const tiles = bins.map((name, i) => metricTile(name, format(stockTarget(item, name).count), i));
  return `<section class="stock-specs"><strong>${h(item.name)}</strong><p>${h(specs)}</p>
    <div>${tiles.join('')}</div>
    <div><button data-specs>Edit item</button><button data-bulk>Adjust / transfer</button></div></section>`;
}

function settle(view, id, error) {
  view.pending.delete(id);
  if (view.signal.aborted) return;
  view.refresh();
  if (error) view.message(error.message);
}

function submit(view, action, input) {
  view.signal.throwIfAborted();
  const { id } = input;
  if (view.pending.has(id)) throw Error('Wait for the current count to sync.');
  const work = view.dispatch(action, input);
  if (!work?.then) return;
  work.then(() => settle(view, id), error => settle(view, id, error));
  const { data } = inventoryCommand(view.data, action, input);
  view.pending.set(id, data.items.find(item => item.id === id));
  view.draw();
}

export function stepStock(view, id, delta) {
  submit(view, 'step', { id, delta, to: view.filter.location });
}

export function editStock(view, id, start) {
  if (view.pending.has(id)) throw Error('Wait for the current count to sync.');
  const item = view.data.items.find(row => row.id === id);
  const counts = bins.map(name => stockTarget(item, name).count);
  const extra = Object.keys(item.location_balances).filter(name => !bins.includes(name));
  const selected = bins.indexOf(view.filter.location);
  openFieldKeypad({
    title: item.name, context: 'Stock Room · ' + item.unit_label, signal: view.signal,
    labels: bins, values: counts, decimal: true, start: start ?? Math.max(0, selected),
    hint: extra.length ? 'Other locations stay unchanged · ' + extra.join(', ') : 'Enter the count in each building.',
    commit(values) {
      const latest = view.adapter.read().items.find(row => row.id === id);
      if (!latest || JSON.stringify(latest.location_balances) !== JSON.stringify(item.location_balances)) {
        throw Error('Stock changed. Reopen the item to review the latest counts.');
      }
      const input = breakdown(item, values);
      if (input) submit(view, 'manageStock', input);
    }
  });
}
