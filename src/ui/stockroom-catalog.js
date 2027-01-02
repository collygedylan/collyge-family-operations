import { locationPills } from './stockroom-locations.js';
import { buildingFilters, projectedCatalog, specifications } from './field-keypad-stock.js';
import { portals, stores } from '../services/hub-portals.js';
import { studioPhoto } from '../core/inventory-seed.js';
import { progressiveMarkup } from './mobile-nav.js';
import { stockTabs as tabs } from '../core/stockroom-overview.js';
import { format, matchingItems, footage, visibleItems, singularUnit } from '../engine/inventory-catalog.js';
import { escapeHtml as h, icon } from './stockroom-icons.js';
import { showStoredPhotos } from '../services/intake-media.js';
import { hasFamilyStock, inventoryAdapter } from '../services/inventory-persistence.js';
import { connectInventory } from '../services/intake-client.js';

export async function openStockroomAdapter(signal, refresh, report) {
  if (hasFamilyStock()) return inventoryAdapter(signal, refresh);
  try {
    const server = await connectInventory(signal, refresh);
    if (server) return server;
  } catch (error) {
    if (!signal.aborted) report('Local server unavailable. Using separate browser storage. ' + error.message);
  }
  if (!signal.aborted) return inventoryAdapter(signal, refresh);
}

export function stockroomTab(hash) {
  const tab = new URLSearchParams(hash.split('?')[1]).get('tab');
  return Object.hasOwn(tabs, tab) ? tab : 'ALL';
}

const symbols = { ALL: 'Grid', TOOLS: 'Tools', SUPPLIES: 'Box', EQUIPMENT: 'Trees', HOLIDAY_DECOR: 'TreePine', PROJECTS: 'Clipboard' };
export const modes = {
  rapid: 'Rapid Shop Walkaround', single: 'Single Item Photo', receipt: 'Scan Store Receipt', manual: 'Manual Entry'
};

export function intakeOptions() {
  return Object.entries(modes).map(([mode, label], index) =>
    `<button type="button" data-mode="${mode}">${icon(['Camera', 'Box', 'Clipboard', 'Plus'][index])}${label}</button>`).join('');
}

export function layout() {
  return `<div class="sr-top"><nav class="sr-wrap sr-pills" aria-label="Inventory tabs"></nav>
      <div class="sr-wrap sr-totals"></div></div>
    <div class="sr-wrap sr-body">
      <div class="sr-catalog">
        <nav class="sr-buildings" aria-label="Stock by location"></nav>
        <div class="sr-lane"><nav class="sr-depts" aria-label="Departments"></nav>
          <button data-scroll="-1" aria-label="Previous departments">${icon('Down')}</button>
          <button data-scroll="1" aria-label="More departments">${icon('Down')}</button></div>
        <nav class="sr-chips" aria-label="Aisles"></nav>
        <div class="sr-toolbar">
          <div class="sr-search">${icon('Search', 21)}
            <input type="search" aria-label="Search inventory" placeholder="Search paint, caulk, lumber, item #..." autocomplete="off">
            <button data-mic aria-label="Voice search">${icon('Mic')}</button>
            <button data-filter aria-label="Filter inventory" aria-expanded="false">${icon('Filter')}</button>
          </div>
          <div class="sr-split">
            <button data-intake>${icon('Camera', 22)} Add / Audit</button>
            <button data-options aria-label="Add or audit options" aria-expanded="false">${icon('Down', 19)}</button>
            <div class="sr-options" hidden>${intakeOptions()}
              <button type="button" data-backfill>${icon('Studio')}<span></span></button>
            </div>
          </div>
        </div>
        <div class="sr-filters" hidden></div>
      </div>
      <div class="sr-note" role="status"></div>
    <div class="sr-queue" aria-live="polite"></div>
    <div class="sr-results"></div>
    </div>
    <div class="sr-banner" aria-live="polite"></div>
    <nav class="sr-bottom" aria-label="Inventory navigation"></nav>
    <dialog aria-labelledby="sr-dialog-title"></dialog>`;
}

function tabButtons(active, ready, bottom) {
  return Object.entries(tabs).map(([key, label]) => {
    const project = key === 'PROJECTS';
    const compact = { HOLIDAY_DECOR: 'Holiday', ALL: 'All', EQUIPMENT: 'Equip.' };
    const name = bottom ? compact[key] ?? label : label;
    const count = project && !bottom ? `<span class="sr-ready" data-on="${ready > 0}">• ${ready} Ready</span>` : '';
    return `<button data-page="${key}" aria-pressed="${active === key}">${icon(symbols[key])}${name}${count}</button>`;
  }).join('');
}

function totals(tab, catalog, projects) {
  const { items, categories, departments, ready } = catalog;
  const entries = tab === 'PROJECTS'
    ? ['Total Projects: ' + projects.length, projects.filter(row => row.status === 'IN_PROGRESS').length + ' In Progress',
      projects.filter(row => row.status === 'COMPLETED').length + ' Completed']
    : ['Total ' + tabs[tab] + ': ' + items.length + (items.length === 1 ? ' Item' : ' Items'),
      departments.size + ' Departments', categories.length + ' Aisles'];
  entries.push(ready.length + (ready.length === 1 ? ' Ready Project' : ' Ready Projects'));
  if (tab === 'HOLIDAY_DECOR') {
    entries.push('Total Light Footage: ' + footage(items, categories, 'Christmas Lights') + ' ft');
    entries.push('Extension Cords: ' + footage(items, categories, 'Power & Mounting') + ' ft');
  }
  return entries.map(text => '<span>' + text + '</span>').join('');
}

function banner(ready) {
  if (!ready.length) return '';
  const [project] = ready;
  const more = ready.length > 1 ? ' (+' + (ready.length - 1) + ')' : '';
  return `<div>${icon('Bulb', 27)}<div><b>Project Ready: ${h(project.title)}${more}</b>
    <span>All required supplies &amp; tools on hand</span></div>
    <button class="sr-start" data-start="${h(project.id)}">Start Project ${icon('Arrow', 17)}</button></div>`;
}

export function navigation(root, tab, catalog, projects) {
  root.querySelector('.sr-pills').innerHTML = tabButtons(tab, catalog.ready.length, false);
  root.querySelector('.sr-bottom').innerHTML = `<a href="#home">${icon('Home')}Dashboard</a>` +
    tabButtons(tab, catalog.ready.length, true);
  root.querySelector('.sr-totals').innerHTML = totals(tab, catalog, projects);
  const zone = root.querySelector('.sr-banner');
  const html = banner(catalog.ready);
  if (zone.innerHTML !== html) zone.innerHTML = html;
  root.classList.toggle('sr-has-ready', Boolean(catalog.ready.length));
}

function departmentButtons(catalog, selected) {
  const groups = [['', 'Grid'], ...catalog.departments];
  return groups.map(([name, symbol]) => {
    const categories = catalog.categories.filter(row => !name || row.department === name);
    const n = matchingItems(catalog.items, categories).length;
    return `<button data-dept="${h(name)}" aria-pressed="${selected === name}">${icon(symbol, 27)}
      <b>${h(name || 'All Departments')}</b><small>${n} ${n === 1 ? 'item' : 'items'}</small></button>`;
  }).join('');
}

function chips(catalog, { department, aisle }) {
  const group = catalog.categories.filter(row => !department || row.department === department);
  const name = department === 'Paint, Caulk & Sundries' ? 'Paint & Sundries' : department;
  const all = `<button data-aisle="" aria-pressed="${!aisle}">All ${h(name || 'Aisles')} (${matchingItems(catalog.items, group).length})</button>`;
  const rows = group.map(row => `<button data-aisle="${h(row.id)}" aria-pressed="${aisle === row.id}">
    ${h(row.subcategory)} (${matchingItems(catalog.items, [row]).length})</button>`);
  return all + rows.join('') + '<button data-new-aisle>+ New Aisle</button>';
}

export function railButtons(root) {
  const rail = root.querySelector('.sr-depts');
  root.querySelector('[data-scroll="-1"]').hidden = rail.scrollLeft < 2;
  root.querySelector('[data-scroll="1"]').hidden = rail.scrollWidth - rail.clientWidth - rail.scrollLeft < 2;
}

export function directory(root, catalog, filter) {
  const rail = root.querySelector('.sr-depts');
  rail.innerHTML = departmentButtons(catalog, filter.department);
  requestAnimationFrame(() => {
    if (root.isConnected) railButtons(root);
  });
  const chipsRow = root.querySelector('.sr-chips');
  chipsRow.innerHTML = chips(catalog, filter);
  const locations = locationPills(root, catalog.items, filter.location);
  buildingFilters(root, catalog, filter, locations);
  const fields = root.querySelector('.sr-filters');
  fields.innerHTML = `<select name="stock" aria-label="Stock status"><option value="">All stock</option>
    <option value="in">In stock</option><option value="out">Out of stock</option></select>
    <select name="location" aria-label="Storage location"><option value="">All locations</option>
    ${locations.map(value => '<option>' + h(value) + '</option>').join('')}</select><button data-clear>Reset</button>`;
  for (const field of fields.querySelectorAll('select')) field.value = filter[field.name];
}

function thumbnail(item, category, index) {
  const raw = item.raw_photo_url;
  const url = item.photo_status === 'USE_RAW' ? raw : item.stock_photo_url || raw;
  const bundled = studioPhoto(item.id);
  const fallback = raw && raw !== url ? raw : (bundled !== url && bundled) || '';
  const src = url?.startsWith('local-photo:') ? 'data-device-photo' : 'src';
  const loading = index < 8 ? 'eager' : 'lazy';
  const symbol = category.department_icon;
  const image = url ? `<img width="56" height="56" decoding="async" loading="${loading}" referrerpolicy="no-referrer"
    ${src}="${h(url)}" data-fallback="${h(fallback)}" data-symbol="${h(symbol)}" alt="">` : icon(symbol, 44);
  return `<span class="sr-photo">${image}${photoBadge(item)}</span>`;
}

function photoBadge(item) {
  if (['CLEANING', 'QUEUED'].includes(item.photo_status)) return '<small data-cleaning>Cleaning</small>';
  if (item.photo_status === 'USE_RAW') return '';
  if (item.stock_photo_url?.includes('&generated=1')) return '<small>AI preview</small>';
  return item.stock_photo_url && !item.raw_photo_url && item.stock_photo_url.startsWith('/inventory-stock/')
    ? '<small>Preview</small>' : '';
}

export function photoFallback(event) {
  const img = event.target;
  if (!img.matches?.('.sr-photo img')) return;
  const next = img.dataset.fallback;
  if (!next) {
    img.outerHTML = icon(img.dataset.symbol, 44);
    return;
  }
  img.dataset.fallback = '';
  if (next.startsWith('local-photo:')) {
    img.dataset.devicePhoto = next;
    showStoredPhotos(img.parentElement);
  } else img.src = next;
}

function subtitle(item) {
  const parts = [];
  if (Number.isFinite(item.unit_price)) parts.push('$' + item.unit_price.toFixed(2));
  if (item.length_ft_each) {
    const unit = singularUnit(item.unit_label);
    parts.push(format(item.length_ft_each) + ' ft/' + unit, format(item.total_length_ft) + ' ft total');
  }
  if (item.model_number) parts.push('Model #' + item.model_number);
  if (item.item_number) parts.push('Item #' + item.item_number);
  if (!parts.length) parts.push(item.specs_json.notes || item.specs_json.size_or_volume || item.brand || item.unit_label);
  return h(parts.join(' • '));
}

const reorderButtons = stores.map(store =>
  `<button type="button" data-reorder="${store}" data-view>${h(portals[store].title)}</button>`).join('');

function card({ item, primary, category, target, location, expanded, pending }, index) {
  const local = location ? `<strong>${format(target.count)} in ${h(location)} · ${format(item.qty_on_hand)} total</strong>` : '';
  const id = h(item.id);
  const cross = primary.id !== category.id ? `<span class="sr-cross">Cross-Listed in ${tabs[primary.top_tab]}</span>` : '';
  return `<article class="sr-product" data-id="${id}" aria-busy="${pending}">
    <button class="sr-open" data-edit="${id}" aria-expanded="${expanded}">${thumbnail(item, category, index)}
      <span class="sr-details"><strong>${h(item.name)}</strong><span>${subtitle(item)}</span>${cross}
      </span>
    </button>
    <button type="button" class="sr-location" data-manage="${id}" aria-haspopup="dialog">
      ${icon('Pin', 15)}<span>${h(item.storage_location)}</span>${local}
    </button>
    <div class="sr-base"><span class="sr-crumb">${h(category.department)} › ${h(category.subcategory)}</span>
      <div class="sr-step">
        <button aria-label="Decrease ${h(item.name)} in ${h(target.name)}" data-delta="-1" ${target.count ? '' : 'disabled'}>−</button>
        <button type="button" data-increase="${id}" aria-haspopup="dialog"
          aria-label="Enter building counts for ${h(item.name)}, ${format(item.qty_on_hand)} ${h(item.unit_label)} on hand">
          <b>${format(location ? target.count : item.qty_on_hand)}</b><span>${pending ? 'Saving' : 'Bins'}</span>
        </button>
        <button aria-label="Increase ${h(item.name)} in ${h(target.name)}" data-delta="1">+</button>
      </div></div>
    ${expanded ? specifications(item) : ''}
    <div class="sr-reorder" role="group" aria-label="Reorder ${h(item.name)}">${reorderButtons}</div>
  </article>`;
}

function patchProducts(results, previous, label, rows) {
  if (!previous || previous.label !== label || !rows.length || previous.rows.length !== rows.length) return false;
  const grid = results.querySelector('.sr-grid');
  if (!grid || grid.childElementCount !== rows.length || grid.querySelector('template')) return false;
  if (rows.some((row, i) => row.item.id !== previous.rows[i].item.id)) return false;
  for (const [index, row] of rows.entries()) {
    if (JSON.stringify(row) === JSON.stringify(previous.rows[index])) continue;
    grid.children[index].outerHTML = card(row, index);
    showStoredPhotos(grid.children[index]);
  }
  return true;
}

export function renderItems(view) {
  const rows = visibleItems(view.data, projectedCatalog(view), view.filter).map(row => ({
    ...row, expanded: view.expanded.has(row.item.id), pending: view.pending.has(row.item.id)
  }));
  const results = view.root.querySelector('.sr-results');
  const title = view.catalog.categories.find(row => row.id === view.filter.aisle)?.subcategory;
  const label = title || view.filter.department || (view.tab === 'ALL' ? 'All items' : 'All ' + tabs[view.tab]);
  const previous = view.renderedItems;
  // A Sheets upsert may move the edited row to the end of the response.
  if (previous?.label === label && view.filter.retainedId) {
    const order = new Map(previous.rows.map(({ item }, index) => [item.id, index]));
    rows.sort((a, b) => (order.get(a.item.id) ?? rows.length) - (order.get(b.item.id) ?? rows.length));
  }
  view.renderedItems = { label, rows };
  if (patchProducts(results, previous, label, rows)) return;
  let index = 0;
  results.innerHTML = `<div class="sr-heading"><h2>${h(label)}</h2><span>${rows.length} ${rows.length === 1 ? 'item' : 'items'}</span></div>
    <div class="sr-grid">${progressiveMarkup(rows, row => card(row, index++), showStoredPhotos)}</div>`;
  showStoredPhotos(results);
  if (!rows.length) results.insertAdjacentHTML('beforeend', `<div class="sr-empty">${icon('Box', 38)}
    <h3>No items here yet</h3><button data-clear>Clear filters</button><button class="sr-primary" data-mode="manual">Add item</button></div>`);
}
