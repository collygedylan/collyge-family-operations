import * as client from '../core/cfo-data-client.js';
import { accounts, canAccess } from '../core/family-auth.js';
import { assignFarmBlock, farmKey, listCanonicalFarmRows, resolveCanonicalFarmRow } from '../engine/canonical-farm-row.js';
import { plants } from '../engine/agronomy-lifecycle-engine.js';
import { renderCustomDropdown } from '../ui/cfo-custom-controls.js';
import { mountView as openDetail, showPhotos } from './item-detail-keypad-sheet.js';

const zones = [
  ['', 'All zones'], ['27.CT-', '27.CT*'], ['27.LS-', '27.LS*'], ['27.BR-', '27.BR*'],
  ['27.CIT-GH', '27.CIT-GH'], ['27.CH-Z2', '27.CH-Z2'], ['28.OR-', '28.OR*'], ['BLD-SHP', 'Wood Shop SKUs']
];
const statuses = [['', 'All statuses'], ['open', 'Open'], ['locked', '✅ Completed'],
  ['alert', 'pH Alert'], ['stale', 'Fresh Photo Needed']];
const members = accounts.map(user => ({ label: user.display_name, value: user.username }));
const owners = [['', 'All Family'], ['mine', 'My Blocks'], ...members.map(user => [user.value, user.label])];

const css = `
.drive { display:grid; gap:12px; grid-template-columns:minmax(0,1fr); }
.drive .drive-switch { display:grid; grid-template-columns:1fr 1fr; border-radius:15px; }
.drive .drive-switch a { color:inherit; font-size:13px; text-decoration:none; border-radius:11px; }
.drive-filters { position:sticky; z-index:2; padding:7px; border-radius:14px; border:1px solid var(--edge);
  background:#130f14f5; backdrop-filter:blur(16px); top:calc(var(--header-height) + var(--banner-height,0px) + env(safe-area-inset-top) + 4px);
  display:grid; gap:6px; grid-template-columns:repeat(3,minmax(0,1fr)); }
.drive-filters input { grid-column:1/-1; font-size:16px; min-height:38px; margin:0; padding:6px 10px; }
.drive-filters button { justify-content:space-between; padding:5px; min-height:36px; font-size:12px; gap:3px; }
.drive-filters button span { overflow-wrap:anywhere; }
.drive-filters button::after { content:"▾"; color:var(--rose); }
.drive [data-summary] { font-size:12px; color:#e0c6cc; }
.drive [data-error]:empty { display:none; }
.drive [data-error] { color:#ff96a4; }
.drive .op-list { align-items:start; }
.drive .cfo-op-card { cursor:pointer; gap:8px; padding:11px; }
.drive .cfo-op-card:hover { border-color:#e3425988; }
.drive .op-head { display:grid; grid-template-columns:auto minmax(0,1fr) auto; }
.drive .op-head b { font-size:14px; }
.drive .op-head .op-zone { color:#ff9aaa; background:#690f2459; padding:5px 6px; border-radius:8px; font-size:11px; }
.drive .op-owner { min-height:32px; }
.drive .op-head small { display:block; font-size:11px; margin-top:3px; color:#c3b6c2; font-weight:450; }
.drive .cfo-six-metrics { background:#ffffff05; border-radius:9px; padding:6px 0; }
.drive .cfo-six-metrics dt { line-height:1.15; min-height:23px; display:grid; align-items:center; }
.drive .cfo-six-metrics dd { margin-top:4px; font-size:14px; }
.drive .cfo-six-metrics [data-alert=true] { color:#ffc26f; }
.drive .drive-tail { display:flex; align-items:center; justify-content:space-between; gap:8px; font-size:12px; color:#e0d6de; }
.drive-tail span:first-child { white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.drive-tail b { color:#ffbf89; font-size:11px; flex:none; }
.drive-tail [data-done=true] { color:#87e5be; }
.drive-photos { display:flex; gap:8px; max-width:100%; overflow:auto; }
.drive-photos:empty { display:none; }
.drive-photos a { display:grid; gap:3px; flex:none; color:#79e7b2; font-size:10px; text-decoration:none; font-weight:700; }
.drive-photos img { width:78px; height:48px; border-radius:7px; object-fit:cover; }
@media(min-width:740px) {
  .drive-filters { grid-template-columns:repeat(3,1fr) 1.6fr; }
  .drive-filters input { grid-column:auto; }
}
@media(max-width:420px) {
  .drive .op-head .op-zone { font-size:10px; }
  .drive .op-head b { font-size:12px; }
  .drive .op-head { gap:6px; }
  .drive .cfo-op-card { padding:9px 7px; }
  .drive .cfo-six-metrics dt { font-size:9px; }
  .drive .cfo-six-metrics dd { font-size:12px; }
}
`;

function picker(name, label) {
  return `<button type="button" data-filter="${name}" aria-label="${label}" aria-haspopup="dialog"><span></span></button>`;
}

function layout(av) {
  const active = 'aria-current="page"';
  return `<style>${css}</style>
    <nav class="drive-switch cfo-tab-bar" aria-label="Field mode">
      <a href="#drive-mode" ${av ? '' : active}>🚜 Drive Mode<br>By YY.CODE Zone</a>
      <a href="#av" ${av ? active : ''}>📦 Crop &amp; Stand AV<br>Ready Stock</a>
    </nav>
    <div class="drive-filters">
      ${picker('zone', 'Zone or block')}${picker('owner', 'Assigned owner')}${picker('status', 'Status')}
      <input type="search" autocomplete="off" placeholder="Search zone, crop, SKU or note" aria-label="Search rows">
    </div>
    <div data-summary aria-live="polite"></div><div role="alert" data-error></div><div class="op-list"></div>`;
}

const cultivars = new Map(plants.map(plant => [plant.id, plant.cultivars?.join(', ') || '']));

export function driveRows(snapshot, av) {
  const rows = listCanonicalFarmRows(snapshot);
  if (av) return rows.filter(row => row.readyMatchQty > 0).sort((a, b) => b.readyMatchQty - a.readyMatchQty);
  return rows.sort((a, b) => a.blockCode.localeCompare(b.blockCode));
}

function phAlert(row) {
  return row.phStatus === 'HIGH_ADD_SULFUR' || row.phStatus === 'LOW_ADD_LIME';
}

function matches(row, filter, username) {
  const owner = filter.owner === 'mine' ? username : filter.owner;
  if (owner && row.ownerUsername !== owner) return false;
  if (filter.zone && !row.blockCode.startsWith(filter.zone)) return false;
  if (filter.status === 'locked') return row.completedLock.locked;
  if (filter.status === 'open') return !row.completedLock.locked;
  if (filter.status === 'alert') return phAlert(row);
  if (filter.status === 'stale') return row.freshnessExpired;
  return true;
}

function filterCards(view) {
  const term = view.search.value.trim().toLowerCase();
  let count = 0;
  for (const card of view.list.children) {
    const visible = card.search.includes(term) && matches(card.row, view.filters, view.ctx.state.username);
    if (visible) count++;
    if (card.hidden === visible) card.hidden = !visible;
  }
  const category = view.av ? 'ready' : 'field & shop';
  const label = category + (view.list.childElementCount === 1 ? ' row' : ' rows');
  const summary = count + ' of ' + view.list.childElementCount + ' ' + label;
  view.summary.textContent = count ? summary + ' · Tap a row for Item Detail' : summary + ' · No matches';
}

function bindFilters(view) {
  const items = { zone: zones, owner: owners, status: statuses };
  for (const button of view.root.querySelectorAll('[data-filter]')) {
    const key = button.dataset.filter;
    const options = items[key].map(([value, label]) => ({ value, label }));
    button.querySelector('span').textContent = options[0].label;
    button.onclick = () => renderCustomDropdown(button, options, value => {
      view.filters[key] = value;
      button.querySelector('span').textContent = options.find(item => item.value === value).label;
      filterCards(view);
    }, view.filters[key], button.getAttribute('aria-label'));
  }
  view.search.oninput = () => filterCards(view);
}

export function rowMetrics(row) {
  const strip = document.createElement('dl');
  strip.className = 'cfo-six-metrics';
  const labels = ['Target', row.category === 'WOODSHOP' ? 'On hand' : 'Planted', 'Available',
    'Ready Match', 'Soil pH', 'On Stand / Orders'];
  const values = [row.targetQty, row.plantedQty, row.availableQty, row.readyMatchQty, row.soilPh, row.standReservedQty];
  labels.forEach((label, index) => {
    const tile = document.createElement('div');
    tile.innerHTML = '<dt></dt><dd></dd>';
    tile.firstChild.textContent = label;
    tile.lastChild.textContent = values[index] ?? '—';
    if (index === 3) tile.lastChild.textContent += ' · ' + row.matchPct + '%';
    if (index === 4) tile.dataset.alert = String(phAlert(row));
    strip.append(tile);
  });
  return strip;
}

function cardFor(row) {
  const card = document.createElement('article');
  const cultivar = cultivars.get(row.itemCode);
  card.className = 'cfo-op-card';
  card.row = row;
  card.tabIndex = 0;
  card.setAttribute('aria-label', 'Item Detail · ' + row.name + ' · ' + row.blockCode);
  card.innerHTML = `<div class="op-head"><span class="op-zone"></span>
    <div><b></b><small></small></div><button class="op-owner" aria-haspopup="dialog"></button></div>
    <div class="drive-tail"><span></span><b></b></div><div class="drive-photos"></div>`;
  const words = [row.blockCode, row.lotCode, row.itemCode, row.name, cultivar, row.spec, row.avNote, row.evalOwner.displayName];
  card.search = words.join(' ').toLowerCase();
  card.querySelector('.op-zone').textContent = row.blockCode;
  card.querySelector('.op-head b').textContent = row.name;
  card.querySelector('small').textContent = [row.lotCode, cultivar || row.itemCode].filter(Boolean).join(' · ');
  const owner = card.querySelector('.op-owner');
  owner.textContent = 'EVAL: ' + row.evalOwner.displayName.split(' ')[0];
  owner.title = row.evalOwner.label;
  const tail = card.querySelector('.drive-tail');
  tail.before(rowMetrics(row));
  tail.firstChild.textContent = [row.spec || 'No spec', row.avNote || 'No AV note'].join(' · ');
  tail.lastChild.dataset.done = String(row.completedLock.locked);
  const status = row.photos.length || !row.readyMatchQty ? '📷 Photo Expired' : '📷 Photo needed';
  tail.lastChild.textContent = row.completedLock.locked ? row.status : row.freshnessExpired ? status : '';
  showPhotos(card.lastChild, row.photos);
  return card;
}

function refresh(view) {
  if (view.ctx.signal.aborted) return;
  const snapshot = client.getSnapshot();
  if (!snapshot) {
    view.summary.textContent = 'Sign in or open a preview to view farm rows.';
    view.list.replaceChildren();
    return;
  }
  try {
    const rows = driveRows(snapshot, view.av);
    const canAssign = canAccess(view.ctx.state.username, 'edit_any_row');
    view.error.textContent = '';
    const existing = new Map(Array.from(view.list.children, card => [farmKey(card.row), card]));
    for (const [index, row] of rows.entries()) {
      const id = farmKey(row);
      const previous = existing.get(id);
      existing.delete(id);
      const same = previous && JSON.stringify(previous.row) === JSON.stringify(row);
      const card = same ? previous : cardFor(row);
      card.querySelector('.op-owner').disabled = row.completedLock.locked || !canAssign;
      if (!same && previous) previous.replaceWith(card);
      const next = view.list.children[index];
      if (card !== next) view.list.insertBefore(card, next ?? null);
    }
    for (const stale of existing.values()) stale.remove();
    filterCards(view);
  } catch (error) {
    view.error.textContent = error.message;
  }
}

function reassign(view, button, row) {
  renderCustomDropdown(button, members, username => {
    try {
      assignFarmBlock(row, username, view.ctx.state, client);
      refresh(view);
    } catch (error) {
      view.error.textContent = error.message;
    }
  }, row.ownerUsername, 'Assign evaluator');
}

function selectCard(view, event) {
  const card = event.target.closest('article');
  if (!card || event.target.closest('a')) return;
  const owner = event.target.closest('.op-owner');
  view.error.textContent = '';
  try {
    const row = resolveCanonicalFarmRow(card.row, client.getSnapshot());
    if (!row) throw Error('This row changed. Run sync.');
    if (owner) return reassign(view, owner, row);
    openDetail(view.root, { ...view.ctx, row });
  } catch (error) {
    view.error.textContent = error.message;
  }
}

function observe(view) {
  const signal = view.ctx.signal;
  let frame;
  const update = () => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => refresh(view));
  };
  const unsubscribe = client.subscribe(update);
  document.addEventListener('cfo:row-patched', update, { signal });
  document.addEventListener('visibilitychange', update, { signal });
  signal.addEventListener('abort', () => {
    cancelAnimationFrame(frame);
    unsubscribe();
  }, { once: true });
}

export function mountView(container, ctx) {
  const av = ctx.route.mode === 'av';
  const root = document.createElement('section');
  root.className = 'drive';
  root.innerHTML = layout(av);
  container.replaceChildren(root);
  const view = { root, ctx, av, search: root.querySelector('input'), list: root.querySelector('.op-list'),
    summary: root.querySelector('[data-summary]'), error: root.querySelector('[data-error]'), filters: {} };
  view.list.onclick = event => selectCard(view, event);
  view.list.onkeydown = event => {
    if (event.target.tagName !== 'ARTICLE' || !['Enter', ' '].includes(event.key)) return;
    event.preventDefault();
    selectCard(view, event);
  };
  bindFilters(view);
  observe(view);
  refresh(view);
}
