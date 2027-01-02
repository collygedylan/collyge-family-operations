import { plantingZones } from '../core/planting-zones.js';
import { logZoneChange } from '../engine/dynamic-cutting-engine.js';
import { canEditRow } from '../core/family-auth.js';
import { mapDrawer, showMap, staking } from './drive-zone-map.js';

export const zoneOptions = [['', 'All Zones'], ...Object.entries(plantingZones).map(([id, zone]) => [id, zone.name])];

export function driveTools() {
  return `<div class="field-tools">${mapDrawer()}
    <div class="quick-plant"><button data-quick="">All Zones · By Variety</button>
    <button data-quick="week">Week 1 Priority (Block 1 + Flowerbeds)</button>
    <button data-quick="need">Need to Buy (&gt;0)</button><button data-quick="ready">On-Hand Ready to Plant (&gt;0)</button>
    <select aria-label="Plant family"><option value="">All Families</option></select></div></div>`;
}

export function scopedHeading(row, filters) {
  const part = scoped(row, filters);
  return part?.zone ? { ...row, fullProdGoalQty: part.fullGoal, plantedQty: part.planted } : row;
}

export function scoped(row, filters) {
  if (filters.zone) return row.allocations.find(p => p.zone === filters.zone);
  if (filters.quick === 'week' && row.category !== 'LANDSCAPE') return row.allocations.find(p => p.zone === 'B1');
  return row.funnel;
}

export function matchesField(row, filters) {
  if (filters.family && filters.family !== row.cropGroup) return false;
  if (!filters.quick && !filters.zone) return true;
  const counts = scoped(row, filters);
  if (!counts) return false;
  if (filters.quick === 'need') return counts.stillNeed > 0;
  if (filters.quick === 'ready') return counts.onHand > 0;
  return true;
}

function select(view, zone, quick) {
  const { filters, root } = view;
  const plantingType = plantingZones[zone]?.length ? 'LANDSCAPE' : 'PRODUCTION';
  Object.assign(filters, { zone, quick, family: '', phaseStage: '', plantingMonth: '', owner: '', status: '' });
  if (zone) filters.plantingType = plantingType;
  if (quick === 'week') filters.plantingType = '';
  view.search.value = '';
  for (const key of ['owner', 'status']) {
    const label = root.querySelector('[data-filter=' + key + '] span');
    label.textContent = key === 'owner' ? 'All Family' : 'All statuses';
  }
  view.mapMode = zone ? 'layout' : 'farm';
  root.querySelector('.zone-drawer').open = Boolean(zone);
}

export function bindTools(view, update) {
  const tools = view.root.querySelector('.field-tools');
  const family = tools.querySelector('select');
  family.onchange = () => {
    view.filters.family = family.value;
    update();
  };
  tools.onclick = event => {
    const target = event.target.closest('[data-zone],[data-mode],[data-quick]');
    if (!target) return;
    const { zone, mode, quick } = target.dataset;
    if (mode) view.mapMode = mode;
    else if (quick === 'ready' || quick === 'need') view.filters.quick = view.filters.quick === quick ? '' : quick;
    else select(view, zone ?? '', quick ?? '');
    update();
  };
  tools.onkeydown = event => {
    if (!event.target.matches('svg [data-zone]') || !['Enter', ' '].includes(event.key)) return;
    event.preventDefault();
    select(view, event.target.dataset.zone, '');
    update();
  };
  view.chooseZone = id => {
    select(view, id, '');
    update();
  };
}

export function syncTools(view) {
  const { root, filters, cards } = view;
  const tools = root.querySelector('.field-tools');
  if (!tools) return;
  tools.hidden = filters.plantingType === 'WOODSHOP';
  const family = tools.querySelector('select');
  const families = cards.filter(c => c.row.allocations.length && (!filters.plantingType || c.row.category === filters.plantingType))
    .map(c => c.row.cropGroup);
  for (const option of [...family.options]) option.hidden = Boolean(option.value && !families.includes(option.value));
  for (const group of new Set(families)) {
    if (![...family.options].some(opt => opt.value === group)) family.add(new Option(group, group));
  }
  family.value = filters.family ?? '';
  const zone = filters.zone;
  root.querySelector('[data-filter=zone] span').textContent = plantingZones[zone]?.name ?? 'All Zones';
  for (const button of tools.querySelectorAll('[data-quick]')) {
    button.setAttribute('aria-pressed', String(button.dataset.quick === (filters.quick || (zone ? null : ''))));
  }
  showMap(tools, zone, cards, view.mapMode ?? 'farm');
}

function metrics(counts) {
  const { fullGoal, liveGot, stillNeed, onHand, plantedLabel, cuttingsRooting, rooted } = counts;
  const items = [
    ['Full Goal', fullGoal], ['Got (Live)', liveGot], ['Need to Buy', stillNeed], ['On-Hand', onHand],
    ['Planted (X/Got)', plantedLabel], ['Cuttings (Root/Live)', cuttingsRooting + '/' + rooted]
  ];
  return items.map(([label, value]) => `<div><dt>${label}</dt><dd>${value}</dd></div>`).join('');
}

export function decorateCard(card, view) {
  const { row } = card;
  const counts = scoped(row, view.filters);
  const part = counts.zone ? counts : row.allocations[0];
  card.classList.add('funnel-card');
  const head = card.querySelector('.op-head');
  head.querySelector('.op-zone').textContent = counts.zone || row.allocations.map(p => p.zone).join('/');
  head.querySelector('small').textContent = 'Rooting: ' + counts.cuttingsRooting + ' · Goal ' + counts.seasonLabel + ' · Lost ' + counts.dead;
  const button = document.createElement('button');
  button.className = 'log-plant';
  button.textContent = '+ Log';
  button.disabled = view.ctx.state.preview || row.completedLock.locked || !canEditRow(row, view.ctx.state.username);
  head.append(button);
  const strip = document.createElement('div');
  strip.className = 'stake-strip';
  strip.textContent = staking(part);
  card.querySelector('dl').innerHTML = metrics(counts);
  card.append(strip);
}

function formMarkup(row, zone) {
  const options = row.allocations.map(p => `<option value="${p.zone}" ${p.zone === zone ? 'selected' : ''}>
    ${plantingZones[p.zone].name} · ${p.onHand} on hand</option>`);
  return `<form><strong id="log-title"></strong><label>Destination<select name="zone">
    ${row.allocations.length > 1 ? '<option value="">All · fill in schedule order</option>' : ''}${options.join('')}</select></label>
    <label>Action<select name="action"><option value="bought">+ Bought</option><option value="planted">+ Planted</option>
    <option value="cuttingsRooting">+ Cuttings · Z1 mist bench</option><option value="rooted">Promote Rooted</option>
    <option value="dead">+ Dead · staged</option><option value="lostPlanted">+ Dead · planted</option></select></label>
    <div class="stepper"><button type="button" data-step="-1" aria-label="Decrease">−</button>
    <input aria-label="Signed quantity" type="number" step="1" value="1" name="delta" required>
    <button type="button" data-step="1" aria-label="Increase">+</button></div>
    <div>${[1,5,10,25].map(n => `<button type="button" data-amount="${n}">+${n}</button>`).join('')}</div>
    <small>Use a negative number to correct an entry.</small><output role="alert"></output>
    <div><button type="button" data-cancel>Cancel</button><button type="submit">Save log</button></div></form>`;
}

export function openPlantLog(view, row) {
  const dialog = document.createElement('dialog');
  dialog.className = 'plant-log';
  dialog.setAttribute('aria-labelledby', 'log-title');
  dialog.innerHTML = formMarkup(row, scoped(row, view.filters).zone);
  dialog.querySelector('strong').textContent = row.name;
  const form = dialog.querySelector('form');
  const amount = form.elements.delta;
  const actor = view.ctx.state.username;
  dialog.onclick = ({ target }) => {
    if (target.hasAttribute('data-cancel')) dialog.close();
    if (target.dataset.step) amount.value = Number(amount.value) + Number(target.dataset.step);
    if (target.dataset.amount) amount.value = target.dataset.amount;
  };
  form.onsubmit = event => {
    event.preventDefault();
    try {
      view.ctx.signal.throwIfAborted();
      if (view.ctx.state.username !== actor) throw Error('Reopen this card in the current session.');
      const change = Object.fromEntries(new FormData(form));
      logZoneChange(row, { ...change, delta: Number(change.delta) }, view.ctx.state);
      dialog.close();
      view.ctx.refreshDrive();
    } catch (error) {
      form.querySelector('output').textContent = error.message;
    }
  };
  dialog.onclose = () => dialog.remove();
  view.root.append(dialog);
  dialog.showModal();
}
