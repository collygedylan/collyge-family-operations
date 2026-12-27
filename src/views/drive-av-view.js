import { readPlantTags, tagSummaries } from '../core/plant-tag-registry.js';
import { computePlantProgressAndCuttings } from '../engine/dynamic-cutting-engine.js';
import { summarizeMulchByBlockAndPhase } from '../core/mulch-calculator-engine.js';
import * as client from '../core/cfo-data-client.js';
import { accounts, canAccess } from '../core/family-auth.js';
import { assignFarmBlock, farmKey, listCanonicalFarmRows, resolveCanonicalFarmRow } from '../engine/canonical-farm-row.js';
import { matchesPlanting, phases, plantingMonths, plantingGroups } from '../engine/planting-schedule-engine.js';
import { quantity } from '../engine/agronomy-lifecycle-engine.js';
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
.drive{display:grid;gap:12px;grid-template-columns:minmax(0,1fr)}.drive .drive-switch{display:grid;grid-template-columns:1fr 1fr;border-radius:15px}.drive .drive-switch a{color:inherit;font-size:13px;text-decoration:none;border-radius:11px}
.drive-filters{position:sticky;z-index:2;padding:7px;border-radius:14px;border:1px solid var(--edge);background:#130f14f5;backdrop-filter:blur(16px);top:calc(var(--header-height) + var(--banner-height,0px) + env(safe-area-inset-top) + 4px);display:grid;gap:6px;grid-template-columns:repeat(3,minmax(0,1fr))}
.drive-filters input{grid-column:1/-1;font-size:16px;min-height:38px;margin:0;padding:6px 10px}.drive-filters button{justify-content:space-between;padding:5px;min-height:36px;font-size:12px;gap:3px}.drive-filters button span{overflow-wrap:anywhere}.drive-filters button::after{content:"▾";color:var(--rose)}
.drive [data-summary]{font-size:12px;color:#e0c6cc}.drive [data-error]:empty{display:none}.drive [data-error]{color:#ff96a4}
.drive .op-list{align-items:start}.drive .cfo-op-card{cursor:pointer;gap:8px;padding:11px}.drive .cfo-op-card:hover{border-color:#e3425988}
.drive .op-head{display:grid;grid-template-columns:auto minmax(0,1fr) auto}.drive .op-head b{font-size:14px}.drive .op-head .op-zone{color:#ff9aaa;background:#690f2459;padding:5px 6px;border-radius:8px;font-size:11px}
.drive .op-owner{min-height:32px}.drive .op-head small{display:block;font-size:11px;margin-top:3px;color:#c3b6c2;font-weight:450}
.drive .cfo-six-metrics{background:#ffffff05;border-radius:9px;padding:6px 0}.drive .cfo-six-metrics dt{line-height:1.15;min-height:23px;display:grid;align-items:center}.drive .cfo-six-metrics dd{margin-top:4px;font-size:14px}.drive .cfo-six-metrics [data-alert=true]{color:#ffc26f}
.drive .tag-info{display:grid;gap:4px;font-size:12px;color:#ffced6}
.drive .drive-tail{display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:12px;color:#e0d6de}.drive-tail span:first-child{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.drive-tail b{color:#ffbf89;font-size:11px;flex:none}.drive-tail [data-done=true]{color:#87e5be}
.drive-photos{display:flex;gap:8px;max-width:100%;overflow:auto}.drive-photos:empty{display:none}.drive-photos a{display:grid;gap:3px;flex:none;color:#79e7b2;font-size:10px;text-decoration:none;font-weight:700}.drive-photos img{width:78px;height:48px;border-radius:7px;object-fit:cover}
@media(min-width:740px){.drive-filters{grid-template-columns:repeat(3,1fr) 1.6fr}.drive-filters input{grid-column:auto}}
@media(max-width:420px){.drive .op-head .op-zone{font-size:10px}.drive .op-head b{font-size:14px}.drive .op-head{gap:6px}.drive .cfo-op-card{padding:9px 7px}.drive .cfo-six-metrics dt{font-size:9px}.drive .cfo-six-metrics dd{font-size:12px}}
`;
function picker(name, label) {
  return `<button type="button" data-filter="${name}" aria-label="${label}" aria-haspopup="dialog"><span></span></button>`;
}
function layout(av) {
  const catalog = listCanonicalFarmRows();
  const shop = catalog.filter(row => row.plantingType === 'WOODSHOP').length;
  const active = 'aria-current="page"';
  return `<style>${css}</style>
    <nav class="drive-switch cfo-tab-bar" aria-label="Field mode">
      <a href="#drive-mode" ${av ? '' : active}>🚜 Drive Mode<br>Field &amp; Shop</a>
      <a href="#av" ${av ? active : ''}>📦 Crop &amp; Stand AV<br>Ready Stock</a>
    </nav>
    ${plantingControls([['WOODSHOP', '🪚 Wood Shop', shop], ['', 'All', catalog.length]])}
    <div class="drive-filters">
      ${picker('zone', 'Zone or block')}${picker('owner', 'Assigned owner')}${picker('status', 'Status')}
      <input type="search" autocomplete="off" placeholder="Search zone, crop, SKU or note" aria-label="Search rows">
    </div>
    <div data-summary aria-live="polite"></div><div role="alert" data-error></div><div class="op-list"></div>`;
}
export function driveRows(snapshot, av) {
  const rows = listCanonicalFarmRows(snapshot);
  if (av) return rows.filter(row => row.readyMatchQty > 0).sort((a, b) => b.readyMatchQty - a.readyMatchQty);
  return rows.sort((a, b) => a.blockCode.localeCompare(b.blockCode));
}
function phAlert(row) {
  return row.phStatus === 'HIGH_ADD_SULFUR' || row.phStatus === 'LOW_ADD_LIME';
}
function matches(row, filter, username) {
  if (!matchesPlanting(row, filter)) return false;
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
  const cards = view.cards.filter(card => card.search.includes(term) && matches(card.row, view.filters, view.ctx.state.username));
  const elements = new Map(cards.map(card => [card.row, card]));
  view.list.replaceChildren(...groupedCards([...elements.keys()], row => elements.get(row)));
  const label = view.av ? 'ready rows' : 'field & shop rows';
  const summary = cards.length + ' of ' + view.cards.length + ' ' + label;
  view.summary.textContent = summary + (cards.length ? ' · Tap a row for Item Detail' : ' · No matches');
}
function bindFilters(view) {
  const items = { zone: zones, owner: owners, status: statuses };
  for (const button of view.root.querySelectorAll('[data-filter]')) {
    const key = button.dataset.filter;
    const labels = new Map(items[key]);
    const options = items[key].map(([value, label]) => ({ value, label }));
    button.querySelector('span').textContent = options[0].label;
    button.onclick = () => renderCustomDropdown(button, options, value => {
      view.filters[key] = value;
      button.querySelector('span').textContent = labels.get(value);
      filterCards(view);
    }, view.filters[key], button.getAttribute('aria-label'));
  }
  bindPlanting(view.root, view.filters, changed => {
    if (changed) {
      view.search.value = '';
      view.filters.zone = '';
      view.root.querySelector('[data-filter=zone] span').textContent = zones[0][1];
    }
    filterCards(view);
  });
  view.search.oninput = () => filterCards(view);
}
export function rowMetrics(row) {
  const strip = document.createElement('dl');
  strip.className = 'cfo-six-metrics';
  const labels = ['Target / Need', row.category === 'WOODSHOP' ? 'On hand' : 'Planted', 'Available',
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
  const detail = subtitle(row);
  card.className = 'cfo-op-card';
  card.row = row;
  card.tabIndex = 0;
  card.setAttribute('aria-label', 'Item Detail · ' + row.name + ' · ' + row.blockCode);
  card.innerHTML = `<div class="op-head"><span class="op-zone"></span>
    <div><b></b><small></small></div><button class="op-owner" aria-haspopup="dialog"></button></div>
    <div class="drive-tail"><span></span><b></b></div><div class="drive-photos"></div>`;
  const words = [row.blockCode, row.lotCode, row.itemCode, row.name, row.wholesaleContSize, row.wholesaleItemSpec, detail, row.spec, row.avNote, row.evalOwner.displayName];
  card.search = words.join(' ').toLowerCase();
  card.querySelector('.op-zone').textContent = row.blockCode;
  card.querySelector('.op-head b').textContent = [row.wholesaleContSize, row.name].filter(Boolean).join(' ');
  card.querySelector('small').textContent = detail;
  const owner = card.querySelector('.op-owner');
  owner.textContent = 'EVAL: ' + row.evalOwner.displayName.split(' ')[0];
  owner.title = row.evalOwner.label;
  const tail = card.querySelector('.drive-tail');
  if (row.plantingType !== 'WOODSHOP') tail.before(planStrip([row]));
  tail.before(rowMetrics(row));
  tail.firstChild.textContent = [row.spec || 'No spec', row.avNote || 'No AV note'].join(' · ');
  tail.lastChild.dataset.done = String(row.completedLock.locked);
  const status = row.photos.length || !row.readyMatchQty ? '📷 Photo Expired' : '📷 Photo needed';
  tail.lastChild.textContent = row.completedLock.locked ? row.status : row.freshnessExpired ? status : '';
  showPhotos(card.lastChild, row.photos);
  return card;
}
function patchTags(card, summary) {
  if (card.row.plantingType !== 'PRODUCTION') return;
  let info = card.querySelector('.tag-info');
  if (!info) {
    info = document.createElement('div');
    info.className = 'tag-info';
    card.querySelector('.drive-tail').before(info);
  }
  const count = summary?.count ?? 0;
  const height = count ? (summary.height / count).toFixed(1) + '″' : '—';
  info.textContent = summary === null ? '🏷️ Tags unavailable' : '🏷️ ' + count + ' Tagged · Avg Ht ' + height;
}
function refresh(view) {
  if (view.ctx.signal.aborted) return;
  const snapshot = client.getSnapshot();
  if (!snapshot) {
    view.summary.textContent = 'Sign in or open a preview to view farm rows.';
    view.cards = [];
    view.list.replaceChildren();
    return;
  }
  try {
    const rows = driveRows(snapshot, view.av);
    const canAssign = canAccess(view.ctx.state.username, 'edit_any_row');
    view.error.textContent = '';
    let summaries;
    try {
      summaries = tagSummaries(snapshot);
    } catch (error) {
      view.error.textContent = 'Plant tags unavailable · ' + error.message;
    }
    const existing = new Map(view.cards.map(card => [farmKey(card.row), card]));
    view.cards = rows.map(row => {
      const previous = existing.get(farmKey(row));
      const same = previous && JSON.stringify(previous.row) === JSON.stringify(row);
      const card = same ? previous : cardFor(row);
      patchTags(card, summaries ? summaries.get(row.itemCode) : null);
      card.querySelector('.op-owner').disabled = row.completedLock.locked || !canAssign;
      return card;
    });
    filterCards(view);
    if (view.scan && summaries) openScan(view, snapshot);
  } catch (error) {
    view.error.textContent = error.message;
  }
}
function openScan(view, snapshot) {
  const tag = readPlantTags(snapshot).find(t => t.tagId === view.scan);
  if (!tag) {
    view.error.textContent = 'Plant tag not found. Sync and check the printed ID.';
    return;
  }
  const card = view.cards.find(c => c.row.itemCode === tag.itemCode && c.row.blockCode === tag.blockCode);
  if (!card) throw Error('Tag cultivar unavailable. Sync and retry.');
  view.scan = '';
  view.filters.plantingType = card.row.plantingType;
  syncPlanting(view.root, view.filters);
  filterCards(view);
  card.style.outline = '2px solid #ffab76';
  card.scrollIntoView({ block: 'center' });
  openDetail(view.root, { ...view.ctx, row: card.row, tagId: tag.tagId });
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
  const view = { root, ctx, av, scan: ctx.route.tagId, search: root.querySelector('input'), list: root.querySelector('.op-list'),
    summary: root.querySelector('[data-summary]'), error: root.querySelector('[data-error]'), cards: [], filters: { plantingType: 'PRODUCTION' } };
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
const number = n => n.toLocaleString('en-US');
export const plantingCss = `
.plant-controls{display:grid;gap:10px;min-width:0}.plant-types{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));padding:4px;border-radius:14px;gap:4px;background:#191820}
.plant-types button{min-width:0;min-height:42px;padding:7px 3px;border-radius:10px;font-size:13px;color:#e8dae1;background:transparent;border:1px solid transparent}.plant-types button[aria-pressed=true]{background:linear-gradient(120deg,#b31935,#8c1226);border-color:#f05f73;color:#fff}.plant-types button:hover{border-color:#e66277}
.plant-selects{display:grid;gap:9px;grid-template-columns:minmax(0,1.4fr) minmax(0,1fr)}.plant-selects label{display:grid;gap:5px;color:#dacbd2;font-size:12px;font-weight:650;min-width:0}.plant-selects select{min-width:0;width:100%;min-height:41px;margin:0;font-size:14px;padding:7px;text-overflow:ellipsis}
h3.plant-heading{display:flex;flex-wrap:wrap;gap:4px 10px;justify-content:space-between;grid-column:1/-1;border-left:3px solid #eb485f;padding:3px 10px;margin:10px 0 0;color:#ffd9df;font-size:14px;line-height:1.4}.plant-heading span{font-size:12px;font-weight:550;color:#d2c3cf;font-variant-numeric:tabular-nums}
@media(min-width:700px){.plant-types{grid-auto-flow:column;grid-template-columns:none;grid-auto-columns:1fr}.plant-selects{grid-template-columns:repeat(2,minmax(0,1fr))}}@media print{.plant-controls{display:none}h3.plant-heading{break-after:avoid;color:inherit}.plant-heading span{color:inherit}}
.plant-plan{display:grid;grid-template-columns:minmax(0,1fr);gap:6px;min-width:0;width:100%;white-space:pre-line;font:500 12px/1.45 system-ui;color:#e8d7ce;overflow-wrap:anywhere;font-variant-numeric:tabular-nums}
.plan-line{display:flex;justify-content:space-between;gap:3px 10px;flex-wrap:wrap;color:#ffe3e8}.plan-line b+b{color:#ffc48d}.at-goal .plan-line b+b{background:#064832;color:#9bf6cf;padding:1px 6px;border-radius:6px}
.plant-plan progress{width:100%;height:6px;border:0;appearance:none;background:#47303c;border-radius:8px;overflow:hidden}.plant-plan progress::-webkit-progress-bar{background:#47303c}.plant-plan progress::-webkit-progress-value{background:linear-gradient(90deg,#eb5168,#ffc380)}.at-goal progress::-webkit-progress-value{background:#45dfa6}
.field-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,220px),1fr));gap:5px}.field-grid>span{background:#ffffff08;padding:6px 9px;border-radius:8px}.field-grid strong{display:block;color:#f9bbbe;font-size:12px;margin-bottom:2px}
.plant-heading .plant-plan{color:#ecd5b7;flex-basis:100%}.plant-heading .plan-line{color:#f8e3e9}
`;
function selector(key, label, all, options) {
  const items = options.map((name, i) => `<option value="${key === 'phaseStage' ? i : name}">${name}</option>`);
  return `<label>${label}<select data-plant-filter="${key}"><option value="">${all}</option>${items.join('')}</select></label>`;
}
export function plantingControls(extra = []) {
  const types = [
    ['PRODUCTION', '🌱 Production', quantity('PRODUCTION')],
    ['LANDSCAPE', '🌸 Landscape', quantity('LANDSCAPE')], ...extra
  ];
  const buttons = types.map(([key, name, count]) => `<button type="button" data-plant-type="${key}" aria-pressed="${key === 'PRODUCTION'}">
    ${name}${count == null ? '' : ' (' + number(count) + ')'}</button>`);
  return `<style>${plantingCss}</style><div class="plant-controls">
    <div class="plant-types" role="group" aria-label="Planting Type">${buttons.join('')}</div>
    <div class="plant-selects">
      ${selector('phaseStage', 'Phase', 'All Phases', phases)}
      ${selector('plantingMonth', 'Planting Month', 'All Months', plantingMonths)}
    </div></div>`;
}
export function syncPlanting(root, filters) {
  for (const button of root.querySelectorAll('[data-plant-type]')) {
    button.setAttribute('aria-pressed', String(filters.plantingType === button.dataset.plantType));
  }
  for (const select of root.querySelectorAll('[data-plant-filter]')) {
    select.value = filters[select.dataset.plantFilter] ?? '';
    select.disabled = ['WOODSHOP', 'FIELD'].includes(filters.plantingType);
  }
}
export function bindPlanting(root, filters, update) {
  const controls = root.querySelector('.plant-controls');
  controls.onclick = event => {
    const button = event.target.closest('[data-plant-type]');
    if (!button) return;
    Object.assign(filters, { plantingType: button.dataset.plantType, phaseStage: '', plantingMonth: '' });
    syncPlanting(root, filters);
    update(true);
  };
  controls.onchange = ({ target }) => {
    filters[target.dataset.plantFilter] = target.value;
    update(false);
  };
  syncPlanting(root, filters);
}
export function subtitle(row) {
  if (row.plantingType === 'WOODSHOP') return 'Wood Shop · ' + row.itemCode;
  const details = [row.cropGroup, 'Plant: ' + row.plantingMonth];
  if (row.harvestWindow && row.harvestWindow !== 'N/A') details.push('Harvest: ' + row.harvestWindow);
  else if (row.bloomWindow) details.push('Bloom: ' + row.bloomWindow);
  if (row.lotCode) details.push(row.lotCode);
  return details.join(' · ');
}
const volumeFormat = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });
function mulchLine(vol, trees, divider = ' · ') {
  const size = key => volumeFormat.format(vol[key + 'CuFt']) + ' cu ft (' + volumeFormat.format(vol[key + 'CuYd']) + ' cu yd)';
  const pair = (live, max) => 'On-Site: ' + size(live) + divider + '100% Max Goal: ' + size(max);
  if (!trees) return pair('pickedUp', 'maxGoal');
  return '3.5′ Rings · ' + pair('pickedUpRing', 'ring') + '\n3′ Strips · ' + pair('pickedUpStrip', 'strip');
}
function supply(row, plan) {
  const pack = [row.lotCode, row.wholesaleContSize, row.wholesaleItemSpec && '(' + row.wholesaleItemSpec + ')'].filter(Boolean).join(' ');
  if (plan.isComplete100) return pack + ' · Goal reached';
  if (!plan.remainingForMax) return pack + ' · All on site';
  return pack + (plan.buyBalance ? ' · Buy ' + plan.buyBalance : ` · ${plan.cuttingsToHarvest} cuttings · ${plan.linersToStick} liners`);
}
export function planStrip(rows, header = false) {
  const row = rows[0], box = document.createElement('span');
  const sum = key => rows.reduce((n, item) => n + item[key], 0);
  const pickedUpQty = sum('pickedUpQty'), plantedQty = sum('plantedQty'), maxGoalQty = sum('maxGoalQty');
  const plan = header ? computePlantProgressAndCuttings({ pickedUpQty, plantedQty, maxGoalQty }) : row.progressPlan;
  const pct = plan.goalPlantedPct, trees = rows.some(r => r.staggerWave === 'CONIFER');
  box.className = 'plant-plan' + (plan.isComplete100 ? ' at-goal' : '');
  box.innerHTML = `<span class="plan-line"><b></b><b></b></span><progress aria-label="Max goal" value="${pct}" max="100"></progress>`;
  const [left, right] = box.querySelectorAll('b');
  if (header) {
    left.textContent = `Planted: ${number(plantedQty)} / ${number(maxGoalQty)} (${pct}%)`;
    right.textContent = 'On-Site: ' + number(pickedUpQty);
    const totals = summarizeMulchByBlockAndPhase(rows).byPhase[row.plantingType + ':' + row.phaseStage];
    box.append('🪵 Phase Mulch — ' + mulchLine(totals, trees));
    return box;
  }
  left.textContent = `Planted: ${plan.stagedRatio} picked up (${plan.waitingToPlant} waiting)`;
  right.textContent = plan.isComplete100 ? '✅ 100% MAX PRODUCTION' : `Max Goal: ${plan.goalRatio} (${pct}%)`;
  const support = row.trellisSpec || row.hedgeSpec || 'No trellis';
  const grid = document.createElement('span');
  grid.className = 'field-grid';
  for (const [label, value] of [
    ['🪴 Wholesale & Cuttings/Buy', supply(row, plan)],
    ['📐 Spacing & Trellis/Hedge', `${row.rowWidthFt}′ × ${row.inRowSpacingFt}′ · ${support}`],
    ['🪵 Mulch', `${row.mulchWoodType} · ${row.mulchDepthIn}″\n${mulchLine(row.mulchVol, trees, '\n')}`],
    ['💧 Poly & Emitters', row.polyLateralSize + ' · ' + row.emitterSpec.replace(/ on top of mulch$/i, '') + ' · On top of mulch']
  ]) {
    const cell = document.createElement('span');
    cell.innerHTML = '<strong>' + label + '</strong>';
    cell.append(value);
    grid.append(cell);
  }
  box.append(grid);
  return box;
}
function heading(rows) {
  const title = document.createElement('h3'), first = rows[0];
  title.className = 'plant-heading';
  const count = document.createElement('span');
  if (first.plantingType === 'WOODSHOP') {
    title.append('🪚 Wood Shop');
    count.textContent = rows.length + ' SKUs';
  } else {
    const total = rows.reduce((sum, row) => sum + (row.targetQty ?? row.qty ?? row.quantity), 0);
    const names = new Set(rows.flatMap(row => row.crops?.map(crop => crop.name) ?? [row.name]));
    const phase = first.plantingType === 'LANDSCAPE' ? 'Phase ' + first.phaseStage + ' · ' + first.phaseLabel : phases[first.phaseStage];
    title.append([first.plantingType, phase, first.plantingMonth].filter(Boolean).join(' · '));
    count.textContent = number(total) + ' plants (' + names.size + (names.size === 1 ? ' variety)' : ' varieties)');
  }
  title.append(count);
  if (first.progressPlan && first.plantingType !== 'WOODSHOP') title.append(planStrip(rows, true));
  return title;
}
export function groupedCards(rows, render, lots) {
  return plantingGroups(rows).flatMap(group => [heading(lots ? group.flatMap(lots) : group), ...group.map(render)]);
}
