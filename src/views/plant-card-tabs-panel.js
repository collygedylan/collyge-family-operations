import { saveScoredScout } from '../engine/plant-vision-ml-engine.js';
import { wirePlantTools, showShear, scoutTools, refreshVision, clearVision, checkScoutWeather } from './smart-field-guard-view.js';
import { summarizeMulchByBlockAndPhase } from '../core/mulch-calculator-engine.js';
import { plants, programFor } from '../engine/agronomy-lifecycle-engine.js';
import { getSnapshot } from '../core/cfo-data-client.js';
import { listCanonicalFarmRows, resolveCanonicalFarmRow } from '../engine/canonical-farm-row.js';
import { driveId } from '../core/farm-photos-catalog.js';
import {
  computeGddGrowthVelocity, diagnoseSymptomOffline, fieldDate, issues, laborTypes, logCounter,
  logWork, plantHistory, saveGrowth, stages, timeline, updateScout
} from '../engine/gdd-growth-disease-engine.js';

const number = n => n.toLocaleString('en-US', { maximumFractionDigits: 2 });
function volume(vol, key) {
  return number(vol[key + 'CuFt']) + ' cu ft (' + number(vol[key + 'CuYd']) + ' cu yd)';
}
function materials(row) {
  const vol = row.mulchVol;
  if (row.isPottedContainerCrop) {
    const block = listCanonicalFarmRows(getSnapshot(), row.blockCode);
    const totals = summarizeMulchByBlockAndPhase(block).byBlock[row.blockCode];
    const pots = block.reduce((n, item) => n + item.fullProdGoalQty, 0);
    return ['🪴 Final Container & Potting Mix', [
      row.finalContainerLabel.replace(/ Pot$/, ' Nursery Pots') + ' · ' + row.pottingMediaPerPotCuFt + ' cu ft/pot',
      row.pottingMediaType, 'On-Site: ' + volume(vol, 'onSitePotting'), 'Cultivar goal: ' + volume(vol, 'maxGoalPotting'),
      'Full ' + pots + '-Pot Goal: ' + volume(totals, 'maxGoalPotting'), 'No Mulch · ' + vol.maxGoalCuFt + ' cu ft'
    ].join('\n')];
  }
  const pair = (live, max) => 'On-Site: ' + volume(vol, live) + '\nFull goal: ' + volume(vol, max);
  const amounts = row.staggerWave === 'CONIFER'
    ? '3.5′ Rings · ' + pair('pickedUpRing', 'ring') + '\n3′ Strips · ' + pair('pickedUpStrip', 'strip')
    : pair('pickedUp', 'maxGoal');
  return ['🪵 Mulch', row.mulchWoodType + ' · ' + row.mulchDepthIn + '″\n' + amounts];
}
function supply(row) {
  const plan = row.progressPlan;
  const pack = [row.lotCode, row.wholesaleContSize, row.wholesaleItemSpec].filter(Boolean).join(' ');
  if (plan.isComplete100) return pack + ' · Goal reached';
  if (!plan.remainingForMax) return pack + ' · All on site. Finish planting.';
  if (!row.canPropagate) return pack + ' · Patented / Grafted — buy ' + plan.buyBalance + ' finished plants to reach ' + row.fullProdGoalQty + '.';
  const action = row.onSiteQty ? 'Use on-site mothers' : 'Pick up mother plants';
  return pack + ' · ' + action + ' and root ' + plan.cuttingsToHarvest + ' cuttings (1.10× buffer). Stick ' + plan.linersToStick
    + ' liners (1.05×), or buy up to ' + plan.remainingForMax + ' finished plants to reach ' + row.fullProdGoalQty + '.';
}
function livePlan(row) {
  const plan = row.progressPlan;
  const box = document.createElement('div');
  box.className = 'plant-plan';
  const summary = document.createElement('div');
  summary.className = 'plan-line';
  for (const [label, qty] of [['Full Production Goal', row.fullProdGoalQty], ['Picked Up (On-Site)', row.onSiteQty],
    ['Planted', row.plantedQty], ['Waiting in Pots', row.waitingQty]]) {
    const stat = document.createElement('span');
    stat.textContent = label + ': ' + number(qty);
    summary.append(stat);
  }
  const bar = document.createElement('progress');
  bar.setAttribute('aria-label', 'Full production goal planted');
  bar.max = 100;
  bar.value = plan.goalPlantedPct;
  box.append(summary, bar, plan.goalPlantedPct + '% planted');
  const support = row.trellisSpec || row.hedgeSpec || 'No trellis';
  const grid = document.createElement('div');
  grid.className = 'field-grid';
  for (const [label, value] of [
    ['🪴 Wholesale & Propagation Plan', supply(row)],
    ['📐 Spacing & Trellis/Hedge', row.rowWidthFt + '′ × ' + row.inRowSpacingFt + '′ · ' + support],
    materials(row), ['💧 Poly & Emitters', row.polyLateralSize + ' + ' + row.emitterSpec]
  ]) {
    const cell = document.createElement('div');
    const heading = document.createElement('strong');
    heading.textContent = label;
    cell.append(heading, value);
    grid.append(cell);
  }
  box.append(grid);
  return box;
}

const tabs = ['📋 Blueprint', '⚡ Log & Plant', '📈 Qtr GDD Growth', '🩺 Disease Scout'];
const style = `
.item-sheet.command[open],.item-sheet.command[open]:has(.plant-panel details[open]){
 width:min(100%,590px);height:min(890px,96svh);grid-template-rows:auto auto minmax(0,1fr) auto;overflow:hidden;gap:8px}
.item-sheet.command [hidden]{display:none!important}
.command .pc-tabs,.command .pc-pair{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px}
.command .pc-tabs button{padding:5px 2px;font-size:13px;border:1px solid #633441;background:#23171e;border-radius:11px;min-height:41px}
.command .pc-tabs [aria-pressed=true],.pc-group .pc-primary{background:#99142d;border-color:#ef536b;color:white}
.command .pc-body{overflow:auto;overscroll-behavior:contain;scrollbar-gutter:stable;overflow-wrap:anywhere;font:500 14px/1.45 system-ui;color:#f4ecf1}
.pc-body>section,.pc-group,.pc-body .pc-editor,.pc-history{display:grid;grid-template-columns:minmax(0,1fr);gap:9px}
.pc-group,.pc-body .pc-editor{padding:11px;background:#19151b;border:1px solid #452533;border-radius:14px}
.pc-body .pc-editor .num{min-height:235px}
.pc-group h3{font-size:14px;margin:0;color:#ffb0bc}
.pc-group p,.pc-history p{margin:0;white-space:pre-line}
.pc-body .files{flex-wrap:wrap}
.pc-body .drive-photos{flex-basis:100%}
.pc-body .plant-plan,.pc-body .field-grid{display:grid;gap:7px;white-space:pre-line;font-size:13px}
.pc-body .field-grid>div{background:#ffffff08;padding:8px 10px;border-radius:9px}
.pc-body .field-grid strong{display:block;margin-bottom:4px;color:#ffb7c2}
.pc-body .plan-line{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px;color:#ffddbb;font-weight:650;font-variant-numeric:tabular-nums}
.pc-body progress{width:100%;height:7px;appearance:none;border:none;border-radius:6px;overflow:hidden;accent-color:#f66980}
.pc-body progress::-webkit-progress-bar{background:#47303c}.pc-body progress::-webkit-progress-value{background:linear-gradient(90deg,#eb5168,#ffc380)}
.command .pc-body :is(input,select){width:100%;min-width:0;max-width:100%;font-size:16px;margin:4px 0 0}
.command .pc-body :is(label,button,form,section){min-width:0}
.pc-body :is(button,a){touch-action:manipulation}
.pc-body a{color:#ffb9c4;font-weight:700}
.pc-group button{padding:7px;min-height:44px;font-size:13px}
.pc-group small,.pc-history{color:#dac9d5;font-size:13px}
.pc-history>div{display:grid;gap:7px;padding:10px;border:1px solid #57323d;border-radius:10px}
.pc-group output{border-left:3px solid #f3a54d;padding:8px 10px;background:#33251d;color:#ffd69b;font-size:13px}
.command [data-status]{min-height:19px;max-height:46px}
`;

function input(name, title, attrs = '') {
  return `<label>${title}<input name="${name}" ${attrs}></label>`;
}

function select(name, title, values) {
  return `<label>${title}<select name="${name}">${values.map(v => '<option>' + v + '</option>').join('')}</select></label>`;
}

const amount = 'type="number" min="0" step="0.01" inputmode="decimal" required';
const dateField = () => input('date', 'Date', 'type="date" required max="' + fieldDate() + '" value="' + fieldDate() + '"');
const notes = input('notes', 'Notes', 'maxlength="140"');

function logLayout() {
  return `<form class="pc-group" data-command="counter">
    <div class="pc-pair">${input('delta', 'Plants to add', 'type="number" min="1" step="1" required inputmode="numeric" value="1"')}
      <label>Pickup source<select name="source"><option value="NURSERY">Nursery</option><option value="PROPAGATED">Rooted</option></select></label></div>
    <div class="pc-pair"><button class="pc-primary" value="pickup">+ Log Pickup</button><button class="pc-primary" value="plant">+ Log Planted Today</button></div>
    <details><summary>Date & notes</summary>${dateField()}${notes}</details></form>
    <div class="pc-group"><div data-counts></div><div class="pc-history" data-recent></div></div>
    <div data-tools></div><div data-camera></div>
    <form class="pc-group" data-command="labor"><div class="pc-pair">${select('type', 'Work Done', laborTypes)}
      ${input('minutes', 'Minutes', 'type="number" min="1" inputmode="numeric" required')}</div>${notes}<button>Log work</button></form>
    <form class="pc-group" data-command="fertility"><div class="pc-pair">
      ${input('rate', 'Fertility rate + unit', 'required maxlength="100"')}${input('cost', 'Cost ($)', amount.replace('min="0"', 'min="0.01"'))}</div>
      <button>Log fertilizer cost</button></form><div class="pc-editor"><h3>Field evaluation</h3></div>`;
}

function growthLayout() {
  return `<form class="pc-group" data-command="growth"><h3>Westville · Quarterly measurements</h3>
    ${select('tagId', 'Plant Tag ID', [])}
    <div class="pc-pair">${select('stage', 'Stage', stages)}${dateField()}</div>
    <div class="pc-pair">${input('heightIn', 'Height (in)', amount)}${input('widthIn', 'Width (in)', amount)}</div>
    <div data-camera></div>${select('photoId', 'Measurement photo', [])}
    <button class="pc-primary">Save growth reading</button>
    <small>GDD starts seven days before the first reading and runs through the previous day. Westville weather and historical gaps use Open-Meteo.</small>
    <button type="button" data-weather hidden>Retry pending GDD</button></form>
    <div class="pc-history" data-growth></div>`;
}

function scoutLayout() {
  return `<form class="pc-group" data-command="scout"><h3>Ozark field scout</h3>
    <div class="pc-pair">${select('issueType', 'Suspected issue', issues)}${select('severity', 'Severity', ['LOW','WATCH','ACTION'])}</div>
    <div class="pc-pair">${input('soilPhObserved', 'Observed pH', 'type="number" step="0.01" min="0" max="14" inputmode="decimal"')}
      ${input('treatmentCost', 'Treatment cost ($)', amount + ' value="0"')}</div>
    <output data-hint></output>${notes}<div data-camera></div>${select('photoId', 'Close-up photo', [])}
    <button class="pc-primary">Save scout report</button></form><div class="pc-history" data-scouts></div>`;
}

function blueprint(host, row) {
  const crop = plants.find(item => item.id === row.itemCode);
  const feed = programFor(crop, 'active');
  host.innerHTML = `<div class="pc-group"><div data-live></div></div>
    <div class="pc-group"><h3>Where to plant · <a>📍 Map</a></h3><p></p></div>
    <div class="pc-group"><h3>Target pH & fertility</h3><p></p></div>`;
  const link = host.querySelector('a');
  link.href = '#map-zones/' + encodeURIComponent(row.blockCode);
  link.onclick = () => host.closest('dialog').close();
  const [where, fertility] = host.querySelectorAll('p');
  where.textContent = [row.blockCode, row.plantingMonth, crop.whereToPlant, crop.rowLayout].join(' · ');
  fertility.textContent = [crop.phMin + '–' + crop.phMax, feed.npk, feed.task, feed.acidifierMicros].filter(Boolean).join('\n');
}

function entry(host, text, row, photoId) {
  const box = document.createElement('div');
  const note = document.createElement('p');
  note.textContent = text;
  box.append(note);
  const photo = photoId && row.photos.find(p => p.id === photoId);
  if (photo && driveId(photo.url)) {
    const link = document.createElement('a');
    link.href = 'https://drive.google.com/file/d/' + driveId(photo.url) + '/view';
    link.textContent = '📷 View Drive photo';
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    box.append(link);
  }
  host.append(box);
  return box;
}

function showGrowth(ui, growth) {
  const form = ui.growth;
  const series = timeline(growth, form.elements.tagId.value);
  const host = ui.body.querySelector('[data-growth]');
  host.textContent = series.length ? '' : 'No measurements yet. Start with a planted height and width.';
  const next = stages.indexOf(series.at(-1)?.stage) + 1;
  form.elements.stage.value = stages[next] ?? 'Q1';
  form.querySelector('[data-weather]').hidden = !series.some(r => r.cumulativeGdd == null);
  for (const item of computeGddGrowthVelocity(series).reverse()) {
    const rate = item.inchesPer100Gdd;
    const speed = rate == null ? '—' : rate.toFixed(2) + ' in / 100 GDD';
    const text = item.stage + ' · ' + item.date + ' · ' + item.heightIn + '″ H × ' + item.widthIn + '″ W';
    entry(host, text + '\nWestville GDD ' + (item.cumulativeGdd ?? 'pending') + ' · ' + speed, ui.row, item.photoId);
  }
}

function showScouts(ui, scouts) {
  const host = ui.body.querySelector('[data-scouts]');
  host.textContent = scouts.length ? '' : 'No scout reports yet.';
  for (const item of scouts) {
    const detail = [item.notes, item.soilPhObserved && 'pH ' + item.soilPhObserved, '$' + item.treatmentCost.toFixed(2)];
    const label = [item.date, item.severity, item.issueType, ...detail].filter(Boolean).join(' · ');
    const box = entry(host, label, ui.row, item.photoId);
    scoutTools(ui, box, item);
    if (item.holdId) box.append('⚠️ Hold sent to Que');
    if (item.closed) box.append('Closed · ' + item.closed);
    else if (ui.editable) {
      if (!item.holdId) addAction(box, item.id, 'hold', '⚠️ Send Hold Tag to Que');
      addAction(box, item.id, 'close', 'Close scout report');
    }
  }
}

function addAction(box, id, action, label) {
  const button = document.createElement('button');
  button.dataset.scout = id;
  button.value = action;
  button.textContent = label;
  box.append(button);
}

function showProgress(ui, row) {
  const { view, body } = ui;
  const history = plantHistory(row);
  ui.row = row;
  body.querySelector('[data-live]').replaceChildren(livePlan(row));
  body.querySelector('[data-counts]').textContent = row.onSiteQty + ' on site · ' + row.plantedQty + ' planted · ' + row.waitingQty + ' waiting';
  const recent = body.querySelector('[data-recent]');
  recent.textContent = history.recent.length ? 'Recent activity' : 'No pickup or planting entries yet.';
  for (const log of history.recent) {
    const day = new Date(log.date + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    entry(recent, day + ' · +' + log.delta + ' ' + log.verb + (log.source ? ' · ' + log.source : ''), row);
  }
  const tags = ui.growth.elements.tagId;
  const selected = tags.options.length ? tags.value : view.ctx.tagId;
  tags.replaceChildren(new Option('Cultivar sample', ''), ...history.tags.map(tag => new Option(tag.tagId, tag.tagId)));
  if (selected && history.tags.some(t => t.tagId === selected)) tags.value = selected;
  showGrowth(ui, history.growth);
  showScouts(ui, history.scouts);
  showShear(ui, history.tags);
}

function photoOptions(ui, row, savedId, purpose) {
  ui.row = row;
  for (const form of [ui.growth, ui.scout]) {
    const picker = form.elements.photoId;
    const selected = purpose === ui.pages.indexOf(form.parentElement) ? savedId : picker.value;
    const choices = row.photos.filter(p => p.id).map((p, i) => new Option('Photo ' + (i + 1) + ' · ' + (p.uploadedAt ?? '').slice(0, 10), p.id));
    picker.replaceChildren(new Option('No photo', ''), ...choices);
    picker.value = selected || '';
  }
}

function switchTab(ui, index) {
  const { view, pages, body } = ui;
  const files = view.photo.parentElement;
  pages.forEach((page, i) => {
    page.hidden = i !== index;
    ui.buttons[i].setAttribute('aria-pressed', String(i === index));
  });
  view.activeTab = index;
  if (index) {
    view.photo.textContent = ['','📷 Planting-day photo','📷 Growth photo','📷 Close-up photo'][index];
    pages[index].querySelector('[data-camera]').append(files);
  }
  if (index === 3) checkScoutWeather(ui);
  if (index === 2) showProgress(ui, resolveCanonicalFarmRow(ui.row, getSnapshot()));
  body.scrollTop = 0;
}

function refreshHint(ui) {
  const fields = ui.scout.elements;
  ui.scout.querySelector('output').textContent = diagnoseSymptomOffline(ui.row.cropGroup, fields.issueType.value, fields.soilPhObserved.value);
}

function dispatch(ui, form, action) {
  const { view, ctx } = ui;
  const input = Object.fromEntries(new FormData(form));
  const command = form.dataset.command;
  if (command === 'growth') {
    return saveGrowth(ctx, input, action === 'retry').then(warning => {
      if (action !== 'retry') form.elements.photoId.value = '';
      return warning;
    });
  }
  if (command === 'counter') {
    const row = logCounter(ctx, action, input);
    const planted = view.inputs.plantedQty;
    planted.defaultValue = planted.value = row.plantedQty;
    ui.refreshReady(view);
  } else if (command === 'scout') {
    const warning = saveScoredScout(ctx, input, ui.scores);
    form.reset();
    clearVision(ui);
    refreshHint(ui);
    return warning;
  } else logWork(ctx, command === 'fertility' ? { ...input, type: 'FERTILIZER' } : input);
  form.reset();
}

async function run(ui, task) {
  const { view, ctx } = ui;
  if (ui.busy || !ui.editable || ctx.state.cameraCaptureInFlight) return;
  ui.busy = true;
  view.status.textContent = 'Saving…';
  try {
    const result = task();
    if (result instanceof Promise) {
      view.status.textContent = 'Checking Westville GDD…';
      ui.body.inert = true;
      for (const button of ui.buttons) button.disabled = true;
    }
    const warning = result instanceof Promise ? await result : result;
    showProgress(ui, resolveCanonicalFarmRow(ctx.row, getSnapshot()));
    ctx.refreshDrive?.();
    view.status.textContent = typeof warning === 'string' && warning || '✓ Recorded on this device.';
  } catch (error) {
    view.status.textContent = error.message;
  } finally {
    ui.body.inert = false;
    for (const button of ui.buttons) button.disabled = false;
    ui.busy = false;
  }
}

function bindCommands(ui) {
  const { body, view, scout, growth } = ui;
  ui.buttons.forEach((button, i) => { button.onclick = () => switchTab(ui, i); });
  for (const form of body.querySelectorAll('[data-command]')) {
    for (const button of form.querySelectorAll('button')) button.disabled = !ui.editable;
    form.onsubmit = event => {
      event.preventDefault();
      run(ui, () => dispatch(ui, form, event.submitter?.value));
    };
  }
  wirePlantTools(ui, task => run(ui, task));
  scout.oninput = () => {
    refreshHint(ui);
    refreshVision(ui);
  };
  scout.elements.soilPhObserved.value = ui.row.soilPh ?? '';
  refreshHint(ui);
  growth.elements.tagId.onchange = () => showGrowth(ui, plantHistory(ui.row).growth);
  growth.querySelector('[data-weather]').onclick = () => run(ui, () => dispatch(ui, growth, 'retry'));
  body.querySelector('[data-scouts]').onclick = event => {
    const button = event.target.closest('[data-scout]');
    if (button) run(ui, () => updateScout(ui.ctx, button.dataset.scout, button.value));
  };
  view.photoSaved = (row, id, purpose) => photoOptions(ui, row, id, purpose);
}

export function mountView(view, { editable, refreshReady }) {
  const { dialog, row } = view;
  const tools = dialog.querySelector('.plant-panel');
  const editor = [view.ready.parentElement.parentElement, view.pad, view.info, view.prev.parentElement];
  const title = dialog.querySelector('.line');
  title.querySelector('b').textContent = [row.wholesaleContSize, row.name].filter(Boolean).join(' ');
  dialog.classList.add('command');
  dialog.setAttribute('aria-label', 'Plant Command Card · ' + row.name);
  const nav = document.createElement('div');
  nav.className = 'pc-tabs';
  nav.innerHTML = tabs.map(name => '<button type="button">' + name + '</button>').join('');
  const body = document.createElement('div');
  body.className = 'pc-body';
  body.innerHTML = `<style>${style}</style><section></section><section>${logLayout()}</section>
    <section>${growthLayout()}</section><section>${scoutLayout()}</section>`;
  const pages = [...body.querySelectorAll('section')];
  const ctx = { ...view.ctx, actor: view.actor, row };
  const ui = { body, pages, view, ctx, row, editable, refreshReady, buttons: [...nav.children],
    growth: body.querySelector('[data-command=growth]'), scout: body.querySelector('[data-command=scout]') };
  blueprint(pages[0], row);
  for (const button of [view.photo, view.retry]) button.type = 'button';
  pages[1].querySelector('[data-camera]').append(view.photo.parentElement);
  pages[1].querySelector('.pc-editor').append(...editor);
  tools.querySelector('[data-progress]')?.remove();
  pages[1].querySelector('[data-tools]').append(tools);
  if (ctx.agronomyTools) pages[1].querySelector('[data-tools]').after(ctx.agronomyTools(row));
  dialog.replaceChildren(dialog.firstElementChild, title, nav, body, view.status);
  bindCommands(ui);
  showProgress(ui, row);
  photoOptions(ui, row);
  switchTab(ui, ctx.tagId ? 1 : 0);
}
