import { renderRouteList } from '../ui/mobile-nav.js';
import { readPlantTags, tagSummaries } from '../core/plant-tag-registry.js';
import { healthAlerts } from '../engine/gdd-growth-disease-engine.js';
import * as client from '../core/cfo-data-client.js';
import { accounts, canAccess } from '../core/family-auth.js';
import { assignFarmBlock, farmKey, listCanonicalFarmRows, resolveCanonicalFarmRow } from '../engine/canonical-farm-row.js';
import { matchesPlanting, phases, plantingMonths, plantingGroups } from '../engine/planting-schedule-engine.js';
import { quantity } from '../engine/agronomy-lifecycle-engine.js';
import { renderCustomDropdown } from '../ui/cfo-custom-controls.js';
import { attachCardPhoto } from '../ui/gesture-photo-viewer.js';
import { mountView as openDetail } from './item-detail-keypad-sheet.js';
const zones = [
  ['', 'All zones'], ['27.CT-', '27.CT*'], ['27.LS-', '27.LS*'], ['27.BR-', '27.BR*'],
  ['27.CIT-GH', '27.CIT-GH'], ['27.CH-Z2', '27.CH-Z2'], ['28.OR-', '28.OR*'], ['BLD-SHP', 'Wood Shop SKUs']
];
const statuses = [['', 'All statuses'], ['open', 'Open'], ['locked', '✅ Completed'],
  ['alert', 'pH Alert'], ['stale', 'Fresh Photo Needed']];
const members = accounts.map(user => ({ label: user.display_name, value: user.username }));
const owners = [['', 'All Family'], ['mine', 'My Blocks'], ...members.map(user => [user.value, user.label])];
const css = `
.drive{display:grid;gap:6px;grid-template-columns:minmax(0,1fr)}
.drive .drive-switch{display:grid;grid-template-columns:1fr 1fr;border-radius:15px}
.drive .drive-switch a{padding:6px 2px;min-height:34px;color:inherit;font-size:13px;text-decoration:none;border-radius:11px}
.drive-filters{position:sticky;z-index:2;background:#130f14f5;top:calc(var(--header-height) + var(--banner-height,0px) + env(safe-area-inset-top) + 4px);display:grid;gap:4px;grid-template-columns:minmax(0,1fr) auto auto auto;align-items:center}
.drive-filters input{min-width:0;width:100%;height:35px;min-height:35px;font-size:16px;margin:0;padding:6px 10px}
.drive-filters button{justify-content:space-between;padding:5px;min-height:35px;max-width:145px;font-size:12px;gap:3px}
.drive-filters button span{white-space:nowrap;text-overflow:ellipsis;overflow:hidden}.drive-filters button::after{content:"▾";color:var(--rose)}
.drive [data-summary]{font-size:12px;color:#e0c6cc}.drive [data-error]:empty{display:none}.drive [data-error]{color:#ff96a4}
@media(max-width:600px){
 .drive-filters button{max-width:86px;font-size:11px}
 .drive [data-summary]:has(~ .op-list .farm-card){position:absolute;clip-path:inset(50%);width:1px;height:1px;overflow:hidden}
}
`;
function picker(name, label) {
  return `<button type="button" data-filter="${name}" aria-label="${label}" aria-haspopup="dialog"><span></span></button>`;
}
function layout(av, catalog) {
  const shop = catalog.filter(row => row.plantingType === 'WOODSHOP').length;
  const active = 'aria-current="page"';
  return `<style>${css}</style>
    <nav class="drive-switch cfo-tab-bar" aria-label="Field mode">
      <a href="#drive-mode" ${av ? '' : active}>🚜 Drive Mode</a>
      <a href="#av" ${av ? active : ''}>📦 Crop &amp; Stand AV</a>
    </nav>
    ${plantingControls([['WOODSHOP', '🪚 Shop', shop], ['', 'All', catalog.length]])}
    <div class="drive-filters">
      <input type="search" autocomplete="off" placeholder="Search" aria-label="Search zone, crop, SKU or note">
      ${picker('zone', 'Zone or block')}${picker('owner', 'Assigned owner')}${picker('status', 'Status')}
    </div>
    <div data-summary aria-live="polite"></div><div role="alert" data-error></div><div class="op-list"></div>`;
}
export function driveRows(snapshot, av, rows = listCanonicalFarmRows(snapshot)) {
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
  const cards = view.cards.filter(card => (!term || searchable(card.row).includes(term)) && matches(card.row, view.filters, view.ctx.state.username));
  renderFarmCards(view.list, cards, Boolean(view.scan));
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
function goalTile(row) {
  if (row.progressPlan.isComplete100) return '✓ Done';
  if (!row.progressPlan.remainingForMax) return 'On site';
  if (row.canPropagate && !row.onSiteQty) return 'Cut ' + row.progressPlan.cuttingsToHarvest;
  return row.toReachGoalShort;
}
export function rowMetrics(row, av = false) {
  const strip = document.createElement('dl');
  strip.className = 'cfo-six-metrics';
  const showPh = !av && row.soilPh != null;
  const metrics = row.category === 'WOODSHOP' ? [
    ['Target', row.targetQty], ['On hand', row.plantedQty], ['Available', row.availableQty],
    ['Match', row.matchPct + '%'], ['Reserved', row.standReservedQty], ['Ready', row.readyMatchQty]
  ] : [
    ['Full Goal', row.fullProdGoalQty], ['On-Site', row.onSiteQty], ['Planted', row.plantedQty],
    ['Waiting', row.waitingQty], ['To Goal', goalTile(row)], showPh ? ['pH', row.soilPh] : ['Ready', row.readyMatchQty]
  ];
  strip.innerHTML = '<div><dt></dt><dd></dd></div>'.repeat(metrics.length);
  for (const [index, [label, value]] of metrics.entries()) {
    const tile = strip.children[index];
    tile.firstChild.textContent = label;
    tile.lastChild.textContent = value ?? '—';
    if (label === 'To Goal') tile.title = row.toReachGoalShort;
    if (label === 'pH') tile.dataset.alert = String(phAlert(row));
  }
  return strip;
}
function searchable(row) {
  return [row.blockCode, row.lotCode, row.itemCode, row.name, row.cropGroup, row.wholesaleContSize,
    row.wholesaleItemSpec, subtitle(row), row.spec, row.avNote, row.evalOwner.displayName].join(' ').toLowerCase();
}
function cardFor(row, av) {
  const card = document.createElement('article');
  card.className = 'cfo-op-card farm-card';
  card.row = row;
  card.tabIndex = 0;
  card.dataset.item = row.itemCode;
  card.setAttribute('aria-label', 'Item Detail · ' + row.name + ' · ' + row.blockCode);
  card.innerHTML = `<div class="op-head"><span class="op-zone"></span><b></b>
    <button class="op-owner" aria-haspopup="dialog"></button><small></small><span class="op-state"></span></div>`;
  card.querySelector('.op-zone').textContent = row.blockCode;
  const title = card.querySelector('b');
  title.title = title.textContent = [row.wholesaleContSize, row.name].filter(Boolean).join(' ');
  card.querySelector('small').textContent = subtitle(row);
  const owner = card.querySelector('.op-owner');
  owner.textContent = 'EVAL: ' + row.evalOwner.displayName.split(' ')[0] + ' ▾';
  owner.title = row.evalOwner.label;
  attachCardPhoto(card, row.photos);
  card.append(rowMetrics(row, av));
  return card;
}
function statusText(row, alerts, tags) {
  if (alerts) return '🩺 ' + alerts;
  if (row.progressPlan.isComplete100) return '✅ 100%';
  if (tags) return '🏷️ ' + tags;
  return row.completedLock.locked ? '🔒' : '';
}
export function renderFarmCards(list, cards, immediate = false) {
  const elements = new Map(cards.map(card => [card.row, card]));
  const content = groupedCards([...elements.keys()], row => () => elements.get(row).build());
  renderRouteList(list, content, immediate || Boolean(cards[0]?.linked));
}
export function farmCards(rows, snapshot, view) {
  const canAssign = !view.ctx.state.preview && canAccess(view.ctx.state.username, 'edit_any_row');
  let summaries, alerts;
  try {
    summaries = tagSummaries(snapshot);
    alerts = healthAlerts(snapshot);
  } catch (error) {
    view.error.textContent = 'Tags or health logs unavailable · ' + error.message;
  }
  const existing = new Map(view.cards.map(card => [farmKey(card.row), card]));
  view.cards = rows.map(row => {
    const previous = existing.get(farmKey(row));
    const status = statusText(row, alerts?.get(row.itemCode), summaries?.get(row.itemCode)?.count);
    const disabled = row.completedLock.locked || !canAssign;
    if (previous && previous.status === status && previous.disabledOwner === disabled &&
        JSON.stringify(previous.row) === JSON.stringify(row)) return previous;
    let card;
    const build = () => {
      if (card) return card;
      card = cardFor(row, view.av);
      card.querySelector('.op-state').textContent = status;
      card.querySelector('.op-owner').disabled = disabled;
      return card;
    };
    const linked = view.ctx.route?.plantId;
    const entry = { row, status, disabledOwner: disabled, build, linked };
    return linked ? Object.assign(build(), entry) : entry;
  });
  return view.cards;
}
function refresh(view, catalog) {
  if (view.ctx.signal.aborted) return;
  const snapshot = client.getSnapshot();
  if (!snapshot) return view.list.replaceChildren();
  try {
    const rows = driveRows(snapshot, view.av, catalog);
    view.error.textContent = '';
    farmCards(rows, snapshot, view);
    filterCards(view);
    if (view.scan) openScan(view, snapshot);
  } catch (error) {
    view.error.textContent = error.message;
  }
}
function openScan(view, snapshot) {
  const tag = readPlantTags(snapshot).find(t => t.tagId === view.scan);
  if (!tag) throw Error('Plant tag not found. Sync and check the printed ID.');
  const card = view.cards.find(c => c.row.itemCode === tag.itemCode && c.row.blockCode === tag.blockCode)?.build();
  if (!card) throw Error('Tag cultivar unavailable. Sync and retry.');
  view.filters.plantingType = card.row.plantingType;
  syncPlanting(view.root, view.filters);
  filterCards(view);
  view.scan = '';
  card.style.outline = '2px solid #ffab76';
  card.scrollIntoView({ block: 'center' });
  openDetail(view.root, { ...view.ctx, row: card.row, tagId: tag.tagId });
}
function reassign(view, button, row) {
  renderCustomDropdown(button, members, username => {
    try {
      assignFarmBlock(row, username, view.ctx.state, client);
      view.ctx.refreshDrive();
    } catch (error) {
      view.error.textContent = error.message;
    }
  }, row.ownerUsername, 'Assign evaluator');
}
function selectCard(view, event) {
  const card = event.target.closest('.farm-card');
  if (!card || event.target.closest('a,.op-thumb')) return;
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
export function bindFarmCards(view) {
  view.list.onclick = event => selectCard(view, event);
  view.list.onkeydown = event => {
    if (event.target.tagName !== 'ARTICLE' || !['Enter', ' '].includes(event.key)) return;
    event.preventDefault();
    selectCard(view, event);
  };
}
function observe(view) {
  const signal = view.ctx.signal;
  let frame;
  const update = () => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => refresh(view));
  };
  view.ctx = { ...view.ctx, refreshDrive() {
    cancelAnimationFrame(frame);
    refresh(view);
  } };
  signal.addEventListener('abort', client.subscribe(update), { once: true });
  document.addEventListener('cfo:row-patched', update, { signal });
  document.addEventListener('visibilitychange', update, { signal });
  signal.addEventListener('abort', () => cancelAnimationFrame(frame), { once: true });
}
export function mountView(container, ctx) {
  const av = ctx.route.mode === 'av';
  const root = document.createElement('section');
  root.className = 'drive';
  const catalog = listCanonicalFarmRows(client.getSnapshot());
  root.innerHTML = layout(av, catalog);
  container.replaceChildren(root);
  const view = { root, ctx, av, scan: ctx.route.tagId, search: root.querySelector('input'), list: root.querySelector('.op-list'),
    summary: root.querySelector('[data-summary]'), error: root.querySelector('[data-error]'), cards: [], filters: { plantingType: 'PRODUCTION' } };
  bindFarmCards(view);
  bindFilters(view);
  observe(view);
  refresh(view, catalog);
}
const number = n => n.toLocaleString('en-US');
export const plantingCss = `
.plant-controls{display:grid;gap:5px;min-width:0}.plant-types{display:flex;padding:3px;border-radius:14px;gap:3px;background:#191820}
.plant-types button{flex:auto;min-width:0;min-height:32px;padding:4px;border-radius:10px;font-size:12px;color:#e8dae1;background:transparent;border:1px solid transparent}.plant-types button[aria-pressed=true]{background:linear-gradient(120deg,#b31935,#8c1226);border-color:#f05f73;color:#fff}.plant-types button:hover{border-color:#e66277}
.plant-selects{display:grid;gap:9px;grid-template-columns:minmax(0,1.4fr) minmax(0,1fr)}.plant-selects label{display:grid;gap:5px;color:#dacbd2;font-size:12px;font-weight:650;min-width:0}.plant-selects select{min-width:0;width:100%;min-height:34px;height:34px;margin:0;font-size:13px;padding:4px 7px;text-overflow:ellipsis}
.farm-card.cfo-op-card{cursor:pointer;backdrop-filter:none;display:grid;grid-template-columns:minmax(0,1fr);gap:4px;padding:6px 8px;min-width:0;align-content:start;border-radius:13px;background:#211820;border:1px solid #ffffff21}
.farm-card:is(:hover,:focus-visible){border-color:#e9516d}
.farm-card:has(.op-thumb){grid-template-columns:34px minmax(0,1fr);column-gap:6px}.farm-card .cfo-six-metrics{grid-column:1/-1}
@media(max-width:440px){.farm-card:has(.op-thumb) .op-head b{font-size:12px}.farm-card:has(.op-thumb) button.op-owner{font-size:10px}}
.farm-card .op-thumb button,.farm-card .op-thumb img{display:block;min-height:0;width:34px;height:33px;margin:0;padding:0;border:0;border-radius:7px;object-fit:cover;font-size:10px;overflow:hidden}
.farm-card .op-head{display:grid;grid-template-columns:auto minmax(0,1fr) auto;grid-template-rows:19px 13px;gap:1px 6px;align-items:center}
.farm-card .op-head :is(b,small){min-width:0;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
.farm-card .op-head b{font-size:14px;line-height:18px;letter-spacing:-.2px;color:#fff5f7}
.farm-card .op-head small{grid-column:1/3;color:#d4c3cc;font-size:11px;line-height:13px}
.farm-card .op-zone,.farm-card .op-state{font-size:10px;font-weight:700;line-height:13px;white-space:nowrap}
.farm-card .op-zone{color:#ffe2e7;background:#961832;padding:2px 7px;border-radius:10px}
.farm-card .op-state{justify-self:end;color:#ffddab;background:#ffc47417;border-radius:7px;padding:0 5px}.farm-card .op-state:empty{display:none}
.farm-card button.op-owner{padding:0 4px;min-height:23px;font-size:11px;line-height:1;background:#ffffff08;color:#ffd2db;border:1px solid #fa8fa547;border-radius:7px;opacity:1;white-space:nowrap}
.farm-card .op-owner::after{content:none}
.farm-card .cfo-six-metrics{display:grid;grid-template-columns:repeat(4,minmax(0,1fr)) minmax(0,1.3fr) minmax(0,1fr);gap:4px;margin:0;padding:0;text-align:center;font-variant-numeric:tabular-nums}
.farm-card .cfo-six-metrics>div{min-width:0;padding:2px 0;background:#2b2229;border-radius:4px}
.farm-card .cfo-six-metrics :is(dt,dd){margin:0;white-space:nowrap;text-transform:none;letter-spacing:0}
.farm-card .cfo-six-metrics dt{font:500 10px/12px system-ui;color:#d9ccd6}
.farm-card .cfo-six-metrics dd{font:700 13px/16px system-ui;color:#fff5f7}
.farm-card .cfo-six-metrics :is(div:nth-child(5),[data-alert=true]) dd{color:#ffca8d}
:is(.drive .op-list,.agro [data-list]){display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,430px),1fr));align-items:start;gap:6px}
h3.plant-heading{display:flex;gap:6px;justify-content:space-between;align-items:center;grid-column:1/-1;margin:0;border-left:3px solid #eb485f;padding:3px 7px;background:#761a302e;color:#ffd9df;font:700 13px/17px 'Segoe UI',system-ui;white-space:nowrap}
.plant-heading b{overflow:hidden;text-overflow:ellipsis}.plant-heading span{font-weight:500;color:#dfcdd7;font-variant-numeric:tabular-nums}
@media(max-width:600px){
 @supports (anchor-name:--farm-title){
  body:has(.drive,.agro) main h1{anchor-name:--farm-title;padding-right:84px;font-size:clamp(15px,4.3vw,21px)}
  body:has(.drive,.agro) #farm-brain-launch{position:absolute;position-anchor:--farm-title;top:anchor(center);bottom:auto;translate:0 -50%;min-height:33px;padding:5px 8px;font-size:12px}
 }
}
@media(max-width:520px){
 .farm-card.cfo-op-card{padding:4px 8px}
 .farm-card .op-head b{font-size:13px}.farm-card .cfo-six-metrics{gap:3px}.farm-card .cfo-six-metrics dt{font-size:9px}.farm-card .cfo-six-metrics dd{font-size:12px}
 h3.plant-heading{font-size:10.5px;padding:2px 5px;gap:4px}
 .farm-card .op-head small{font-size:10.5px}
}
@media(min-width:900px){:is(.drive,.agro) .plant-controls{grid-template-columns:1.35fr 1fr;align-items:center}}
@media(max-width:600px){.plant-controls .plant-types button{font-size:11px}.drive .plant-types small{display:none}}
@media print{.plant-controls{display:none}h3.plant-heading{break-after:avoid;color:inherit}.plant-heading span{color:inherit}}
`;
function selector(key, label, all, options) {
  const items = options.map((name, i) => `<option value="${key === 'phaseStage' ? i : name}">${name}</option>`);
  return `<label><select aria-label="${label}" data-plant-filter="${key}"><option value="">${all}</option>${items.join('')}</select></label>`;
}
export function plantingControls(extra = []) {
  const types = [
    ['PRODUCTION', '🌱 Production', quantity('PRODUCTION')],
    ['LANDSCAPE', '🌸 Landscape', quantity('LANDSCAPE')], ...extra
  ];
  const buttons = types.map(([key, name, count]) => `<button type="button" data-plant-type="${key}" aria-pressed="${key === 'PRODUCTION'}">
    ${name}${count == null ? '' : '<small> (' + number(count) + ')</small>'}</button>`);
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
  const details = ['Plant: ' + row.plantingMonth];
  if (row.harvestWindow && row.harvestWindow !== 'N/A') details.push('Harvest: ' + row.harvestWindow);
  else if (row.bloomWindow) details.push('Bloom: ' + row.bloomWindow);
  if (row.lotCode) details.push(row.lotCode);
  return details.join(' · ');
}
function heading(rows) {
  const title = document.createElement('h3'), first = rows[0];
  title.className = 'plant-heading';
  const name = document.createElement('b');
  const count = document.createElement('span');
  if (first.plantingType === 'WOODSHOP') {
    name.textContent = '🪚 Wood Shop';
    count.textContent = rows.length + ' SKUs';
  } else {
    const total = rows.reduce((sum, row) => sum + (row.fullProdGoalQty ?? row.targetQty ?? row.qty ?? row.quantity), 0);
    const phase = first.plantingType === 'LANDSCAPE' ? 'Phase ' + first.phaseStage + ' · ' + first.phaseLabel : phases[first.phaseStage];
    name.title = name.textContent = phase + ' (' + first.plantingMonth + ')';
    const planted = rows.reduce((sum, row) => sum + (row.plantedQty ?? 0), 0);
    const progress = first.progressPlan ? number(planted) + '/' + number(total) + ' Planted' : number(total) + ' plants';
    count.textContent = progress + ' · ' + rows.length + (rows.length === 1 ? ' item' : ' items');
  }
  title.append(name, count);
  return title;
}
export function groupedCards(rows, render, lots) {
  return plantingGroups(rows).flatMap(group => [heading(lots ? group.flatMap(lots) : group), ...group.map(render)]);
}
