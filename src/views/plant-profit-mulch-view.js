import { buttonIcons, icon, iconLabel } from '../ui/icons.js';
import { mountTagStudio } from '../services/tag-print-studio.js';
import { harvestEstimate } from '../core/plant-tag-registry.js';
import { listCanonicalFarmRows } from '../engine/canonical-farm-row.js';
import { getSnapshot, subscribe } from '../core/cfo-data-client.js';
import { rejectedWoods, summarizeMulchByBlockAndPhase } from '../core/mulch-calculator-engine.js';
import { today } from '../engine/agronomy-lifecycle-engine.js';
import { phases } from '../engine/planting-schedule-engine.js';
import {
  laborTypes, inputTypes, channels, createStopwatch, profitSnapshot, saveCropLog
} from '../engine/plant-profitability-engine.js';
const styles = `
.profit-hub{display:grid;grid-template-columns:minmax(0,1fr);gap:14px;color:#f8eff3;font-size:14px}.profit-hub :is(form,article,details,section,div,label,select,input){min-width:0}
.profit-hub :is(button,input,select){margin:0;min-height:43px;width:100%;padding:8px;font-size:14px}.profit-hub :is(input,select){font-size:16px;text-overflow:ellipsis}
.profit-hub button{line-height:1.25;font-weight:700}.profit-hub button:is([aria-pressed=true],.primary){border-color:#f34a61;background:linear-gradient(125deg,#cd1633,#921326);color:#fff}.profit-hub button:disabled{opacity:.45}
.profit-hub :is(.stack,form,label){display:grid;gap:10px;align-content:start}.profit-hub label{font-size:12px;font-weight:650;color:#e6ccd3;gap:5px}.profit-hub :is(.pairs,.cols,.tabs,.figures){display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
.profit-hub .tabs{padding:5px;gap:4px;border:1px solid #39232b;border-radius:15px;background:#141216}.profit-hub .tabs button{font-size:12px;border-radius:10px}.profit-hub .cols{grid-template-columns:minmax(0,1fr)}.profit-hub .tabs button[aria-pressed=false]{background:none;border-color:transparent}
.profit-hub :is(h2,h3,p,dl){margin:0}.profit-hub h2{font-size:18px;letter-spacing:-.02em}.profit-hub h3{font-size:15px;color:#ffc8d1}.profit-hub :is(p,small,li){font-size:13px;line-height:1.5;color:#cdbfc7;overflow-wrap:anywhere}
.profit-hub [data-message]:empty{display:none}.profit-hub [data-message]{padding:10px;border-radius:10px;background:#31202a;color:#ffe2bc}
.profit-hub .clock{padding:16px;border-radius:12px;border:1px solid #652330;background:linear-gradient(135deg,#350c15,#170d12);text-align:center}.profit-hub [data-time]{display:block;color:#fff2ed;font-variant-numeric:tabular-nums;font-size:clamp(32px,8vw,48px);font-weight:750;letter-spacing:.04em}
.profit-hub .figures{gap:6px;margin:8px 0}.profit-hub .figures div{background:#201b22;border-radius:9px;padding:9px;overflow-wrap:anywhere}.profit-hub dt{font-size:11px;color:#d6c1cb}.profit-hub dd{margin:5px 0 0;font-size:15px;font-weight:750;font-variant-numeric:tabular-nums}
.profit-hub summary{cursor:pointer;overflow-wrap:anywhere;font-weight:700;line-height:1.5}.profit-hub summary small{display:block;font-weight:500;margin:3px 0}.profit-hub .gain{color:#93edc3}.profit-hub .loss{color:#ff96a4}
.profit-hub .record{border-top:1px solid #ffffff24;padding:10px 0}.profit-hub [hidden]{display:none}
@media(max-width:739px){.profit-hub [data-target],.profit-hub [data-log=labor]{padding:10px;gap:6px}.profit-hub .clock{padding:6px}.profit-hub [data-log=labor] h2{display:none}}
@media(min-width:740px){.profit-hub :is(.figures,.tabs){grid-template-columns:repeat(4,minmax(0,1fr))}.profit-hub .cols{grid-template-columns:repeat(2,minmax(0,1fr));align-items:start}.profit-hub .tabs button{font-size:14px}}
.profit-hub .takeoff{width:100%;table-layout:fixed;border-spacing:0;border:1px solid #56333b;border-radius:12px;overflow:hidden;font-size:13px;font-variant-numeric:tabular-nums}
.takeoff caption{text-align:left;padding:10px 0;font-size:16px;color:#ffd5db;font-weight:700}.takeoff :is(th,td){padding:10px;text-align:right;overflow-wrap:anywhere;border-bottom:1px solid #ffffff14}.takeoff th:first-child{text-align:left;width:32%}
.takeoff thead{background:#39222d;color:#ffdbe2}.takeoff tbody tr:nth-child(odd){background:#ffffff05}.takeoff td{font-weight:650;color:#f9e2b9}.takeoff small{display:block;font-weight:450;color:#d1c4ce}
@media(max-width:520px){.profit-hub .takeoff{font-size:12px}.takeoff :is(th,td){padding:7px 3px}.takeoff th:first-child{width:29%}.profit-hub .takeoff small{font-size:11px}}
`;
const tabs = ['Field Stopwatch & Log', 'Plant & Cultivar P&L', 'Mulch Spec & Application', 'Tag Inventory & Print'];
const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
const money = value => value == null ? '—' : usd.format(value);
const decimal = n => n.toLocaleString('en-US', { maximumFractionDigits: 2 });
const title = value => value.toLowerCase().replaceAll('_', ' ').replace(/\b[a-z]/g, c => c.toUpperCase());
const escape = s => String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const tone = value => value < 0 ? 'loss' : 'gain';

function select(label, name, options) {
  const entries = options.map(value => Array.isArray(value) ? value : [value, title(value)]);
  const choices = entries.map(([value, text]) => `<option value="${escape(value)}">${escape(text)}</option>`);
  return `<label>${label}<select name="${name}" required>${choices.join('')}</select></label>`;
}

function field(label, name, value = '', type = 'number', required = true) {
  const numeric = type === 'number' ? 'min="0" step="any" inputmode="decimal"' : 'maxlength="160"';
  return `<label>${label}<input name="${name}" type="${type}" value="${escape(value)}" ${numeric} ${required ? 'required' : ''}></label>`;
}

function figures(items) {
  return '<dl class="figures">' + items.map(([label, value, cls = '']) =>
    `<div><dt>${label}</dt><dd class="${cls}">${value}</dd></div>`).join('') + '</dl>';
}

function laborForm(worker) {
  return `<form data-log="labor" class="cfo-card">
    <h2>Field stopwatch</h2>${select('Task', 'type', laborTypes)}
    <div class="clock"><small data-clock-state>Ready</small><output data-time>00:00:00</output></div>
    <div class="pairs"><button type="button" data-start class="primary">${icon('play')} Start</button>
      <button type="button" data-pause disabled>Pause</button></div>
    <div class="pairs">${field('Worker', 'worker', worker, 'text')}${field('Hourly rate ($)', 'hourlyRate', 18)}</div>
    ${field('Notes', 'notes', '', 'text', false)}
    <div class="pairs"><button data-timer disabled>Save Timer</button><button type="button" data-reset disabled>Reset</button></div>
    <div class="pairs">${field('Manual minutes', 'minutes', '', 'number', false)}<button data-manual>Log minutes</button></div>
  </form>`;
}
function logPanel(worker) {
  const scopes = [['BLOCK', 'Block'], ['CULTIVAR', 'Cultivar'], ['TAG_ID', 'Plant tag']];
  return `<section class="stack" data-panel="0">
    <div class="cfo-card stack" data-target>
      <div class="pairs">${select('Apply to', 'scope', scopes)}${field('Work date', 'date', today(), 'date')}</div>
      ${select('Target', 'targetKey', [])}<small data-share></small>
    </div>
    <div class="cols">${laborForm(worker)}<div class="stack">
      <form class="cfo-card" data-log="cost"><h2>Log fertilizer, mulch or input</h2>
        ${select('Input', 'type', ['FERTILIZER', 'MULCH', ...inputTypes.filter(t => !['MULCH', 'FERTILIZER'].includes(t))])}
        <div class="pairs">${field('Total paid ($)', 'amountUsd')}${field('Quantity used', 'qtyUsed', 1)}</div>
        <div class="pairs">${field('Unit', 'unit', 'each', 'text')}${field('Vendor', 'vendor', '', 'text', false)}</div>
        <button>Log input cost</button></form>
      <form class="cfo-card" data-log="sale"><h2>Log harvest sale</h2>
        ${select('Sales channel', 'channel', channels.map(c => [c, c === 'UPICK' ? 'U-pick' : title(c)]))}
        <div class="pairs">${field('Gross revenue ($)', 'grossRevenueUsd')}${field('Pounds or units', 'lbsOrUnits')}</div>
        <button>Log harvest sale</button></form>
      <p>Tag purchases, plant costs and revenue saved on individual tags are included. Only log additional amounts here.</p>
    </div></div>
    <article class="cfo-card"><h2>Recent field entries</h2><div data-recent></div></article>
  </section>`;
}
function layout(actor) {
  const sorting = [['netProfit', 'Net profit'], ['profitPerLaborHour', 'Profit / labor hr'],
    ['weedingMin', 'Lowest weeding time'], ['costPerPlant', 'Cost / plant']];
  const stage = [['', 'All phases'], ...phases.map((label, i) => [i, label])];
  return `<style>${styles}</style><nav class="tabs" aria-label="Plant operations">
    ${tabs.map((name, i) => `<button data-tab="${i}" aria-pressed="${i === 0}">${icon(['clock', 'chart', 'box', 'tag'][i])} ${name}</button>`).join('')}</nav>
    <div data-message aria-live="polite"></div>${logPanel(actor.username ?? 'Offline preview')}
    <section class="stack" data-panel="1" hidden>
      <div data-summary></div><div class="pairs">${select('Rank by', 'sort', sorting)}${field('Find a cultivar or block', 'search', '', 'search', false)}</div>
      <p>Shared entries split across active plants, or planned quantities if none are recorded. Break-even uses the first year sales cover setup and running costs, or projects forward using average margin per sales year.
        Undated tag revenue counts this year. A dash means insufficient data or no positive margin.</p>
      <div class="stack" data-score></div></section>
    <section class="stack" data-panel="2" hidden>
      <article class="cfo-card stack" data-citrus hidden><h3>${icon('leaf')} 25-Gal Potted Citrus Media</h3><b></b><small></small></article>
      <div class="cfo-card stack" data-plan>${select('Planting phase', 'phase', stage)}
        ${select('Conifer coverage', 'conifers', [['strip', '3′ continuous strip'], ['ring', '3.5′ tree rings']])}
        <div class="pairs">${field('Price per cu yd ($)', 'pricePerYard', 0)}${field('Depth override (in)', 'depthIn', '', 'number', false)}</div>
        <small>Leave depth blank for crop defaults. Each cell shows cu ft above cu yd. Waiting plants are included in picked up.</small>
        <div data-volume></div></div>
      <div class="stack" data-beds></div>
      <article class="cfo-card stack"><h2>One-person application · Zero shoveling</h2>
        <p><b>Production rows</b> · Load the tow-behind side-discharge row mulcher with the tractor loader. Run down the 8-ft alleys, directing mulch into the selected rings or strips.</p>
        <p><b>Landscape beds</b> · Schedule a commercial mulch blower truck for 3,600 LF. Mark the eight beds and apply 3″ of dark shredded bark. Pin drip tubing on top of the mulch.</p>
        <p>Leave a 3″–4″ bare donut around the trunk flare and graft. Never use hardwood on blueberries.</p>
        <h3>Keep out of the pile</h3><ul>${rejectedWoods.map(wood => '<li>' + wood + '</li>').join('')}</ul></article>
      </section>
    <section class="stack" data-panel="3" hidden>
      <div id="tag-print-studio" data-tag-print-studio></div><div data-inventory></div>
    </section>`;
}
function metrics(row) {
  const totalMinutes = row.mowingMin + row.weedingMin + row.otherLaborMin;
  return figures([['Materials', money(row.totalMaterialCost)], ['Labor', money(row.totalLaborCost)],
    ['Total cost', money(row.totalCost)], ['Cost / plant', money(row.costPerPlant)],
    ['Mowing min', decimal(row.mowingMin)], ['Weeding min', decimal(row.weedingMin)],
    ['Other labor min', decimal(row.otherLaborMin)], ['Labor hrs', decimal(totalMinutes / 60)],
    ['Gross sales', money(row.grossRevenue)], ['Net profit', money(row.netProfit), tone(row.netProfit)],
    ['Net / plant', money(row.netProfitPerPlant)], ['Profit / labor hr', money(row.profitPerLaborHour)],
    ['ROI', row.roiPct == null ? '—' : decimal(row.roiPct) + '%'], ['Break-even year', row.projectedBreakEvenYear ?? '—']]);
}
function scoreCard(row, sort) {
  const value = sort === 'weedingMin' ? decimal(row.weedingMin) + ' min' : money(row[sort]);
  const section = document.createElement('details');
  section.className = 'cfo-card';
  section.innerHTML = `<summary>${escape(row.name)} · <span class="${tone(row[sort])}">${value}</span>
    <small>${escape(row.blockCode)} · ${row.active} active · ${row.tagged.length} tagged · ${row.plantCount || row.targetQty} ${row.plantCount ? 'recorded' : 'planned'}</small></summary>`;
  section.ontoggle = () => {
    if (!section.open || section.childElementCount > 1) return;
    const records = row.tagged.map(tag => `<details class="record"><summary>${escape(tag.tagId)} · ${money(tag.netProfit)} net</summary>
      ${metrics(tag)}</details>`);
    section.insertAdjacentHTML('beforeend', metrics(row) + records.join(''));
  };
  return section;
}
function scoreboard(view) {
  const { groups, find } = view;
  const sort = find('[name=sort]').value;
  const query = find('[name=search]').value.toLowerCase().trim();
  const rows = groups.filter(g => [g.blockCode, g.name, g.itemCode].join(' ').toLowerCase().includes(query));
  const order = ['weedingMin', 'costPerPlant'].includes(sort) ? 1 : -1;
  rows.sort((a, b) => Number(a[sort] == null) - Number(b[sort] == null) || order * (a[sort] - b[sort]));
  const sum = key => rows.reduce((n, row) => n + row[key], 0);
  find('[data-summary]').innerHTML = figures([['Gross sales', money(sum('grossRevenue'))],
    ['Materials', money(sum('totalMaterialCost'))], ['Labor', money(sum('totalLaborCost'))],
    ['Net profit', money(sum('netProfit')), tone(sum('netProfit'))]]);
  find('[data-score]').replaceChildren(...rows.map(row => scoreCard(row, sort)));
  if (!rows.length) find('[data-score]').textContent = 'No matching cultivars.';
}
function inventory({ groups, find }) {
  const crops = groups.filter(group => group.plantingType === 'PRODUCTION' || group.tagged.length);
  const catalog = Map.groupBy(listCanonicalFarmRows(getSnapshot()), row => row.itemCode);
  const tags = crops.flatMap(group => group.tagged.map(tag => {
    const year = tag.estHarvestYear ?? harvestEstimate(tag, tag.containerSize, tag.plantedDate).estHarvestYear;
    return { ...tag, cultivar: group.name, cropGroup: catalog.get(group.itemCode)?.[0].cropGroup, phaseStage: group.phaseStage, estHarvestYear: year };
  }));
  mountTagStudio(find('#tag-print-studio'), tags, phases);
  buttonIcons(find('#tag-print-studio'), { '[data-output=thermal]': 'printer', '[data-output=laser]': 'book', '[data-output=csv]': 'download' });
  const count = crops.reduce((sum, row) => sum + row.tagged.length, 0);
  const missing = crops.reduce((sum, row) => sum + row.untagged, 0);
  const rows = crops.map(row => {
    const height = row.averageHeight == null ? '—' : decimal(row.averageHeight) + '″';
    return `<article class="record"><h3>${escape(row.name)}</h3><small>${escape(row.blockCode)} · ${row.tagged.length} tagged ·
      ${row.untagged} untagged · Avg planted height ${height}</small></article>`;
  });
  find('[data-inventory]').innerHTML = figures([['Tagged', decimal(count)], ['Untagged target', decimal(missing)]])
    + '<a href="#drive-mode">Open Drive Mode for tag intake</a>' + rows.join('');
}
function citrusMedia(host, rows) {
  const media = summarizeMulchByBlockAndPhase(rows.filter(row => row.isPottedContainerCrop)).byBlock['27.CIT-GH'];
  host.hidden = !media;
  if (!media) return;
  host.querySelector('b').textContent = `27.CIT-GH · ${decimal(media.maxGoalPottingCuFt)} cu ft / ${decimal(media.maxGoalPottingCuYd)} cu yd · 0 Mulch`;
  host.querySelector('small').textContent = `On-site mix · ${decimal(media.onSitePottingCuFt)} cu ft / ${decimal(media.onSitePottingCuYd)} cu yd`;
}
function volumeTable(label, entries, keys) {
  const cells = vol => keys.map(k => `<td>${decimal(vol[k + 'CuFt'])}<small>${decimal(vol[k + 'CuYd'])}</small></td>`).join('');
  return `<table class="takeoff"><caption>${label} · cu ft / cu yd</caption>
    <thead><tr><th scope="col">Group</th><th scope="col">Picked up</th><th scope="col">Waiting</th><th scope="col">100% max</th></tr></thead>
    <tbody>${entries.map(([name, vol]) => `<tr><th scope="row">${escape(name)}</th>${cells(vol)}</tr>`).join('')}</tbody></table>`;
}
function woodOrder(row) {
  if (row.plantingType === 'LANDSCAPE') return 'Dark Shredded Bark';
  if (row.mulchWoodType.includes('Hardwood')) return 'Arborist Hardwood Chips';
  return '100% Pine Bark';
}
function totalVolume(entries) {
  const total = {};
  for (const volume of entries) {
    for (const [key, value] of Object.entries(volume)) total[key] = (total[key] ?? 0) + value;
  }
  return total;
}
function phaseName([key, vol]) {
  const [type, stage] = key.split(':');
  return [title(type) + ' · Phase ' + stage, vol];
}
function planTables(rows, keys, host) {
  if (!rows.length) {
    host.replaceChildren();
    return {};
  }
  const { byBlock, byPhase } = summarizeMulchByBlockAndPhase(rows);
  const blocks = Object.entries(byBlock).sort(([a], [b]) => a.localeCompare(b));
  const stages = Object.entries(byPhase).sort(([a], [b]) => a.localeCompare(b)).map(phaseName);
  const woods = Map.groupBy(blocks, ([code]) => woodOrder(rows.find(row => row.blockCode === code)));
  const orders = [...woods].map(([wood, list]) => [wood, totalVolume(list.map(([, vol]) => vol))]);
  host.innerHTML = volumeTable('By phase', stages, keys) + volumeTable('Wood order', orders, keys)
    + '<small>Order assumes pine bark for conifers and hardwood for cane berries. Keep pine fines and mini-nuggets separate.</small>'
    + volumeTable('By block', blocks, keys);
  return totalVolume(Object.values(byBlock));
}
function planner({ find }) {
  const input = Object.fromEntries([...find('[data-plan]').querySelectorAll('input,select')].map(e => [e.name, e.value]));
  const host = find('[data-beds]'), output = find('[data-volume]');
  try {
    const price = Number(input.pricePerYard), depth = Number(input.depthIn);
    if (price < 0 || (input.depthIn && depth <= 0)) throw Error('Check price and mulch depth.');
    const selected = listCanonicalFarmRows(getSnapshot()).filter(r => !input.phase || r.phaseStage === Number(input.phase));
    citrusMedia(find('[data-citrus]'), selected);
    const rows = selected.filter(r => !r.isPottedContainerCrop && r.mulchDepthIn);
    const keys = input.conifers === 'ring' ? ['pickedUpRing', 'waitingRing', 'ring'] : ['pickedUpStrip', 'waitingStrip', 'strip'];
    const totals = planTables(depth ? rows.map(r => ({ ...r, mulchDepthIn: depth })) : rows, keys, host);
    const yards = totals[keys[2] + 'CuYd'] ?? 0;
    const volume = key => decimal(totals[key + 'CuFt'] ?? 0) + ' cu ft / ' + decimal(totals[key + 'CuYd'] ?? 0) + ' cu yd';
    output.innerHTML = figures([['Picked up', volume(keys[0])], ['Waiting', volume(keys[1])], ['100% max goal', volume(keys[2])], ['On-site estimate', money((totals[keys[0] + 'CuYd'] ?? 0) * price)],
      ['Loads · 15 / 80 cu yd', Math.ceil(yards / 15) + ' / ' + Math.ceil(yards / 80)], ['Full goal estimate', money(yards * price)]]);
  } catch (error) {
    host.replaceChildren();
    find('[data-citrus]').hidden = true;
    output.textContent = error.message;
  }
}
function targets({ groups, find }) {
  const scope = find('[name=scope]').value;
  const picker = find('[name=targetKey]');
  const previous = picker.value;
  const options = new Map();
  for (const row of groups) {
    if (scope === 'BLOCK') options.set(row.blockCode, row.blockCode);
    if (scope === 'CULTIVAR') options.set(row.itemCode, row.name + ' · ' + row.blockCode);
    if (scope === 'TAG_ID') for (const tag of row.tagged) options.set(tag.tagId, tag.tagId + ' · ' + row.name);
  }
  const prompt = options.size ? 'Select a target' : 'Add a tag in Drive Mode first';
  picker.replaceChildren(new Option(prompt, ''), ...[...options].map(([key, label]) => new Option(label, key)));
  picker.value = options.has(previous) ? previous : '';
  find('[data-share]').textContent = scope === 'TAG_ID' ? 'Direct entry for one plant.'
    : 'Split across active plants, or planned quantities if none are recorded.';
}

function refresh(view) {
  try {
    const result = profitSnapshot();
    view.groups = result.groups;
    if (!view.frozen) targets(view);
    const latest = result.logs.slice(-6).reverse().map(entry => {
      const amount = entry.minutes ? decimal(entry.minutes) + ' min · ' + escape(entry.worker) : money(entry.amountUsd ?? entry.grossRevenueUsd);
      return `<p class="record">${escape(entry.date)} · ${escape(entry.targetKey)} · ${escape(title(entry.type))} · ${amount}</p>`;
    });
    view.find('[data-recent]').innerHTML = latest.join('') || '<p>No crop entries yet.</p>';
    renderTab(view);
  } catch (error) {
    view.message.textContent = error.message;
  }
}
function renderTab(view) {
  const index = view.active;
  if (index === 1) scoreboard(view);
  if (index === 2) planner(view);
  if (index === 3) inventory(view);
}
function switchTab(view, index) {
  view.active = index;
  for (const button of view.root.querySelectorAll('[data-tab]')) {
    button.setAttribute('aria-pressed', String(Number(button.dataset.tab) === index));
  }
  for (const panel of view.root.querySelectorAll('[data-panel]')) panel.hidden = Number(panel.dataset.panel) !== index;
  renderTab(view);
  scheduleClock(view);
}
function drawClock(view) {
  const seconds = Math.floor(view.timer.elapsed() / 1000);
  const parts = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60];
  view.find('[data-time]').textContent = parts.map(value => String(value).padStart(2, '0')).join(':');
}

function scheduleClock(view) {
  clearInterval(view.interval);
  drawClock(view);
  if (view.signal.aborted || view.active || document.hidden || !view.timer.running()) return;
  // Display only. Elapsed time comes from the clock even after the screen sleeps.
  view.interval = setInterval(() => drawClock(view), 500);
}
function timerState(view) {
  const { timer, find, root } = view;
  const running = timer.running();
  view.frozen = running || timer.elapsed() > 0;
  for (const field of root.querySelectorAll('[data-target] :is(select,input),[data-log=labor] select')) field.disabled = view.frozen;
  find('[data-start]').disabled = running;
  iconLabel(find('[data-start]'), 'play', view.frozen ? 'Resume' : 'Start');
  find('[data-clock-state]').textContent = running ? 'Timing' : view.frozen ? 'Paused' : 'Ready';
  find('[data-pause]').disabled = !running;
  find('[data-reset]').disabled = !view.frozen;
  find('[data-timer]').disabled = !view.frozen;
  find('[data-manual]').disabled = view.frozen;
  find('[name=minutes]').disabled = view.frozen;
  scheduleClock(view);
}

function destination(view) {
  const fields = [...view.root.querySelectorAll('[data-target] :is(select,input)')];
  if (fields.some(field => !field.value || !field.reportValidity())) throw Error('Select a target and work date.');
  return Object.fromEntries(fields.map(field => [field.name, field.value]));
}

function submit(view, event) {
  event.preventDefault();
  const form = event.currentTarget;
  const timed = form.dataset.log === 'labor' && view.frozen;
  try {
    const values = { ...destination(view), ...Object.fromEntries(new FormData(form)) };
    if (form.dataset.log === 'sale') values.type = 'HARVEST_SALE';
    if (timed) {
      view.timer.pause();
      timerState(view);
      values.type = form.elements.type.value;
      values.minutes = view.timer.elapsed() / 60000;
    }
    const entry = saveCropLog(values, view.actor);
    if (timed) view.timer.reset();
    timerState(view);
    for (const field of form.querySelectorAll('[name=minutes],[name=notes],[name=amountUsd],[name=grossRevenueUsd],[name=lbsOrUnits]')) {
      field.value = '';
    }
    const local = view.actor.preview ? 'Offline preview' : 'Saved locally';
    view.message.textContent = local + ' · ' + title(entry.type) + ' · ' + entry.targetKey;
    refresh(view);
  } catch (error) {
    view.message.textContent = error.message;
  }
}

function controlClock(view, action) {
  try {
    if (action === 'start') destination(view);
    view.timer[action]();
    timerState(view);
    view.message.textContent = '';
  } catch (error) {
    view.message.textContent = error.message;
  }
}

function bind(view) {
  const { root, find, signal } = view;
  find('.tabs').onclick = event => {
    const button = event.target.closest('[data-tab]');
    if (button) switchTab(view, Number(button.dataset.tab));
  };
  find('[name=date]').max = today();
  find('[name=scope]').onchange = () => targets(view);
  find('[name=sort]').onchange = () => scoreboard(view);
  find('[name=search]').oninput = () => scoreboard(view);
  find('[data-plan]').oninput = () => planner(view);
  for (const form of root.querySelectorAll('[data-log]')) form.onsubmit = event => submit(view, event);
  for (const action of ['start', 'pause', 'reset']) {
    find('[data-' + action + ']').onclick = () => controlClock(view, action);
  }
  document.addEventListener('visibilitychange', () => scheduleClock(view), { signal });
  const unsubscribe = subscribe(() => refresh(view));
  signal.addEventListener('abort', () => {
    clearInterval(view.interval);
    unsubscribe();
  }, { once: true });
}

export function mountView(container, ctx) {
  const root = document.createElement('section');
  root.className = 'profit-hub';
  root.innerHTML = layout(ctx.state);
  container.replaceChildren(root);
  const find = selector => root.querySelector(selector);
  const scope = new AbortController();
  const view = { root, find, signal: scope.signal, actor: ctx.state, timer: createStopwatch(),
    message: find('[data-message]'), groups: [], active: 0, frozen: false };
  ctx.signal.addEventListener('abort', () => scope.abort(), { once: true });
  bind(view);
  if (!getSnapshot()) view.message.textContent = 'Sign in or open Work Offline Preview to log activity.';
  else if (ctx.state.preview) view.message.textContent = 'Offline preview · Entries stay on this device.';
  refresh(view);
  return () => scope.abort();
}
