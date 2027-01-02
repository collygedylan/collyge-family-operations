import { icon, iconLabel, chromeLabel } from '../ui/icons.js';
import { canAccess, savedLogin } from '../core/family-auth.js';
import { askGemini } from '../engine/collyge-farm-brain.js';
import { listCanonicalFarmRows } from '../engine/canonical-farm-row.js';
import { plantHistory } from '../engine/gdd-growth-disease-engine.js';
import { analyzeScoutPhoto, canopyHistory, fieldRecords, predictBlockHoldAndYieldRisk, weightedScore,
  scoreLine, labSamples, createLabSampleTicket, recordLabReport } from '../engine/plant-vision-ml-engine.js';
import { completeShearJob, flagForShear, logFlush, guardJob, shearJobs, shearLine } from '../engine/shear-state-engine.js';
import { getSnapshot, subscribe } from '../core/cfo-data-client.js';
import { today } from '../engine/inventory-par-engine.js';
import { dispatchFieldAction, fieldActions, westvilleWeather } from '../engine/weather-gdd-guard-engine.js';

const styles = `
.guard,.guard-list,.guard .cfo-card { display:grid; grid-template-columns:minmax(0,1fr); gap:10px }
.guard .cfo-card { padding:14px; overflow-wrap:anywhere }
.guard .g-tools { display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:8px }
.guard .g-tools a { width:auto; font-size:13px }
.guard .g-tools button { min-height:36px; width:auto; padding:6px 12px; font-size:13px }
.guard small,.guard summary { font-size:13px; color:#d8ccd1; line-height:1.45 }
.guard summary { padding:6px 0; cursor:pointer }
.guard b { line-height:1.35; font-size:15px }
.guard .g-summary { background:linear-gradient(125deg,#370e18,#141219); border:1px solid #772837 }
.guard .g-numbers { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:6px }
.guard .g-numbers span { padding:10px 4px; background:#ffffff09; border-radius:9px; text-align:center; color:#d7c5cc; font-size:11px }
.guard .g-numbers strong { display:block; font-size:clamp(16px,4vw,24px); color:#fff5f6; font-variant-numeric:tabular-nums }
.guard [data-alert=true] { border-left:3px solid #fb465d }
.guard .g-code { color:#ffacb8; font-size:12px; font-weight:700; letter-spacing:.04em }
.guard table { width:100%; border-collapse:collapse; font-size:12px; text-align:right; font-variant-numeric:tabular-nums }
.guard :is(th,td) { text-align:right; padding:6px 2px; border-bottom:1px solid #ffffff10 }
.guard :is(th,td):first-child { text-align:left }
.guard table caption { text-align:left; margin-top:10px; color:#ffadba }
.guard .g-inputs { display:grid; grid-template-columns:1.3fr 1fr; gap:8px }
.guard .g-inputs :is(label,input) { width:100%; min-width:0; font-size:14px }
.guard .g-inputs input { font-size:16px; padding:7px }
.guard [role=status]:empty { display:none }
.guard [data-intelligence] { scroll-margin-top:calc(var(--header-height) + 16px) }
`;

function layout() {
  return `<style>${styles}</style>
    <div class="g-tools"><a href="#docks">Stand &amp; Docks</a><a href="#que">Action Que →</a><button data-review>ML · Labs · Shear ↓</button></div>
    <article class="cfo-card g-summary">
      <div class="g-tools"><b>Westville · OK</b><button data-load>Refresh</button></div>
      <small data-source>Checking forecast…</small>
      <div data-numbers class="g-numbers"></div>
      <details><summary>Daily temperatures &amp; GDD</summary><div data-days></div>
        <small>GDD = max(0, (high + low − 50) ÷ 2). Totals restart for the forecast.</small>
      </details>
      <details><summary>Shear recovery window</summary>
        <div class="g-inputs">
          <label>Target date<input type="date" min="${today()}" data-target></label>
          <label>GDD needed<input type="number" min="1" inputmode="numeric" data-needed></label>
        </div>
        <small>Allow for recovery after the last 92°F day. Unverified recovery keeps the heat hold active.</small>
      </details>
      <small>Weather data by <a href="https://open-meteo.com/" target="_blank" rel="noopener noreferrer">Open-Meteo</a> · Central time</small>
    </article>
    <div role="status"></div><div class="g-tools"><b data-heading></b><small>Priority order</small></div>
    <div class="guard-list"></div>
    <h2>Canopy, lab & shear review</h2><small>Highest screening score per block. Scores are estimates, not probabilities.</small>
    <div class="guard-list" data-intelligence></div>`;
}

function node(tag, text) {
  const result = document.createElement(tag);
  result.textContent = text;
  return result;
}

function dailyTable(days, title) {
  const table = document.createElement('table');
  table.createCaption().textContent = title;
  const header = table.createTHead().insertRow();
  for (const name of ['Date', 'Hi °F', 'Lo °F', 'Rain', 'GDD', 'Total']) header.append(node('th', name));
  const body = table.createTBody();
  for (const day of days) {
    const line = body.insertRow();
    const rain = day.rain == null ? '—' : day.rain + '%';
    const values = [day.date.slice(5), day.high, day.low, rain, day.gdd.toFixed(1), day.cumulative.toFixed(1)];
    for (const value of values) line.insertCell().textContent = value;
  }
  return table;
}

function renderWeather(view) {
  const { status, saved, recent, forecast } = view.weather;
  const stamp = saved && new Date(saved).toLocaleString('en-US', { timeZone: 'America/Chicago' });
  const coverage = forecast.length + '/7 days · ' + (forecast.length < 7 ? 'Incomplete coverage. Verify conditions.' : 'Forecast');
  view.find('[data-source]').textContent = [status, stamp, coverage].filter(Boolean).join(' · ');
  const numbers = view.find('[data-numbers]');
  numbers.replaceChildren();
  const highs = forecast.map(day => day.high);
  const lows = forecast.map(day => day.low);
  const values = [Math.max(...highs), Math.min(...lows), forecast.at(-1)?.cumulative];
  const labels = ['Max °F', 'Min °F', 'Forecast GDD'];
  labels.forEach((label, i) => {
    const cell = node('span', label);
    cell.prepend(node('strong', forecast.length ? values[i].toFixed(1) : '—'));
    numbers.append(cell);
  });
  view.find('[data-days]').replaceChildren(dailyTable(forecast, 'Forecast'), dailyTable(recent, 'Recent daily estimates'));
}

function intelligenceCard(title, detail, alert = false) {
  const card = node('article', '');
  card.className = 'cfo-card';
  card.dataset.alert = String(alert);
  card.append(node('b', title), node('small', detail));
  return card;
}

function riskCards(data, weather) {
  const rows = listCanonicalFarmRows(data).filter(row => row.plantingType !== 'WOODSHOP');
  const scores = canopyHistory(data);
  const reports = fieldRecords(data, 'cfo_disease_scout_json');
  const growth = fieldRecords(data, 'cfo_quarterly_growth_json');
  const blocks = new Map();
  for (const row of rows) {
    const vision = scores.find(item => item.itemCode === row.itemCode && item.blockCode === row.blockCode);
    const scout = reports.find(item => item.itemCode === row.itemCode && !item.closed);
    const risk = predictBlockHoldAndYieldRisk({ ...row, vision, severity: scout?.severity }, weather, growth);
    const rank = Math.max(risk.holdRisk, risk.yieldRisk) + Number(Boolean(vision || scout));
    if (blocks.get(row.blockCode)?.rank >= rank) continue;
    const title = 'ML Risk · ' + row.blockCode + ' · ' + risk.label;
    const detail = [row.name, 'Hold ' + risk.holdRisk + '/100', 'Yield risk ' + risk.yieldRisk + '/100',
      vision ? scoreLine(vision) : 'No canopy reading', scout?.issueType].filter(Boolean).join(' · ');
    blocks.set(row.blockCode, { rank, title, detail, review: risk.review });
  }
  return [...blocks.values()].sort((a, b) => b.rank - a.rank).map(r => intelligenceCard(r.title, r.detail, r.review));
}

function renderIntelligence(view) {
  const data = getSnapshot(), weather = view.weather;
  const jobs = shearJobs(data).map(job => {
    const rows = listCanonicalFarmRows(data, job.blockCode).filter(row => job.scope === 'BLOCK' || row.itemCode === job.itemCode);
    const warning = job.status === '#?' && guardJob(rows, weather, job);
    return intelligenceCard(shearLine(job, weather), chromeLabel(warning || '') || 'Manage from Disease Scout · ' + job.itemCode, Boolean(warning));
  });
  if (!jobs.length) jobs.push(intelligenceCard('#? Needs Shear · #v Sheared', 'No jobs yet. Flag a split from Disease Scout.'));
  const labs = labSamples(data).map(item => intelligenceCard(item.id + ' · ' + item.status,
    [item.blockCode, item.itemCode, item.issue, item.report].filter(Boolean).join(' · ')));
  view.find('[data-intelligence]').replaceChildren(...jobs, ...labs, ...riskCards(data, weather));
}

function shearControls() {
  return `<div class="pc-group" data-shear><h3>${icon('shear')} Shear plan</h3>
    <div class="pc-pair"><label>Scope<select data-scope><option>CULTIVAR</option><option>BLOCK</option><option>TAG</option></select></label>
    <label>Planted split %<input data-pct type="number" min="0.01" max="100" value="100" step="0.01"></label></div>
    <label hidden>Plant tag<select data-shear-tag></select></label>
    <label>GDD remaining to harvest, if known<input type="number" data-load-gdd min="0" step="any" placeholder="Optional"></label>
    <small>Checks Westville highs, the harvest window and forecast GDD before flagging and cutting.</small>
    <button type="button" data-flag>${icon('shear')} Flag #? Needs Shear</button><div class="pc-history" data-jobs></div></div>`;
}

function commandButton(ui, host, label, task) {
  if (!ui.editable) return;
  const button = node('button', label);
  button.type = 'button';
  button.onclick = () => ui.record(task);
  host.append(button);
}

async function shearCommand(ui, job) {
  const weather = await westvilleWeather();
  ui.ctx.signal.throwIfAborted();
  ui.weather = weather;
  if (job?.status === '#v') logFlush(ui.ctx, job.id, weather);
  else if (job) completeShearJob(ui.ctx, job.id, weather);
  else {
    const find = key => ui.shear.querySelector(key);
    const gdd = find('[data-load-gdd]');
    flagForShear(ui.ctx, { scope: find('[data-scope]').value, pct: find('[data-pct]').valueAsNumber,
      tagId: find('[data-shear-tag]').value, remainingGdd: gdd.value === '' ? null : gdd.valueAsNumber }, weather);
  }
}

export function showShear(ui, tags) {
  const select = ui.shear.querySelector('[data-shear-tag]');
  const chosen = select.value || ui.ctx.tagId;
  select.replaceChildren(new Option('Select tag', ''), ...tags.map(tag => new Option(tag.tagId, tag.tagId)));
  if (chosen) select.value = chosen;
  const host = ui.shear.querySelector('[data-jobs]');
  host.replaceChildren();
  for (const job of shearJobs()) {
    if (job.blockCode !== ui.row.blockCode || job.itemCode !== ui.row.itemCode) continue;
    const box = node('div', shearLine(job, ui.weather));
    const label = job.status === '#?' ? 'Flip #v Sheared' : 'Save observed flush GDD';
    commandButton(ui, box, label, () => shearCommand(ui, job));
    host.append(box);
  }
}

export function scoutTools(ui, box, item) {
  const reading = canopyHistory().find(score => score.scoutId === item.id);
  if (reading) box.append(node('small', scoreLine(reading)));
  const ticket = labSamples().find(sample => sample.scoutId === item.id);
  if (!ticket && !item.closed) {
    commandButton(ui, box, 'Issue CFO-LAB Sample ID', () => createLabSampleTicket(ui.ctx, item.id));
  }
  if (!ticket) return;
  box.append(node('strong', ticket.id + ' · ' + ticket.status));
  if (ticket.report) box.append(node('p', ticket.reported + ' · ' + ticket.report));
  if (ticket.report || !ui.editable) return;
  const outcome = document.createElement('input');
  outcome.placeholder = 'Lab report outcome';
  outcome.maxLength = 300;
  outcome.setAttribute('aria-label', 'Lab report outcome for ' + ticket.id);
  box.append(outcome);
  commandButton(ui, box, 'Save lab report', () => recordLabReport(ui.ctx, ticket.id, outcome.value));
}

export function refreshVision(ui) {
  if (!ui.analysis) return;
  const ph = ui.scout.elements.soilPhObserved.value;
  const row = { ...ui.row, soilPh: ph || ui.row.soilPh };
  ui.scores = weightedScore(ui.analysis.scores, row, ui.weather);
  const risk = predictBlockHoldAndYieldRisk({ ...row, ...ui.scores, severity: ui.scout.elements.severity.value },
    ui.weather, plantHistory(ui.row).growth);
  const coverage = ui.weather?.forecast?.length ? ui.scores.gdd + ' forecast GDD' : 'Forecast GDD pending';
  ui.reading.textContent = scoreLine(ui.scores) + ' · ' + risk.label + ' · Yield risk ' + risk.yieldRisk + '/100 · ' + coverage;
}

export function clearVision(ui) {
  ui.scout.querySelector('[data-local-copy]')?.remove();
  ui.analysis = ui.scores = null;
  ui.capture = null;
  ui.consult.hidden = true;
  ui.answer.textContent = '';
  ui.reading.textContent = 'Select a close-up for local color screening. Estimates are not a diagnosis.';
}

async function capture(ui, file) {
  clearVision(ui);
  if (!file) return;
  ui.capture = file;
  ui.reading.textContent = 'Scanning on device…';
  try {
    const result = await analyzeScoutPhoto(file, ui.row, ui.weather);
    if (ui.capture !== file || ui.ctx.signal.aborted) return;
    ui.analysis = result;
    ui.consult.hidden = !ui.editable;
    refreshVision(ui);
  } catch (error) {
    if (ui.capture === file) ui.reading.textContent = error.message;
  }
}

async function consult(ui) {
  const analysis = ui.analysis;
  const login = savedLogin();
  if (!analysis || !login || login.username !== ui.ctx.state.username) return;
  ui.consult.disabled = true;
  ui.answer.textContent = 'Checking with Gemini…';
  try {
    const question = ['Compare this canopy screen with the photo. Explain uncertainty and what to verify.',
      ui.row.name, ui.row.cropGroup, scoreLine(ui.scores), 'Westville forecast GDD ' + ui.scores.gdd,
      'Observed pH ' + (ui.scout.elements.soilPhObserved.value || 'unknown')].join(' ');
    const answer = await askGemini({ ...ui.ctx, question, base64: analysis.jpeg });
    if (analysis === ui.analysis) ui.answer.textContent = answer || 'Gemini unavailable. Local scores retained.';
  } catch (error) {
    if (analysis === ui.analysis) ui.answer.textContent = error.message;
  } finally {
    ui.consult.disabled = false;
  }
}

export function wirePlantTools(ui, record) {
  ui.record = record;
  ui.scout.insertAdjacentHTML('afterend', shearControls());
  ui.shear = ui.body.querySelector('[data-shear]');
  const scope = ui.shear.querySelector('[data-scope]');
  scope.onchange = () => { ui.shear.querySelector('[data-shear-tag]').parentElement.hidden = scope.value !== 'TAG'; };
  const flag = ui.shear.querySelector('[data-flag]');
  flag.disabled = !ui.editable;
  flag.onclick = () => record(() => shearCommand(ui));
  ui.reading = node('output', '');
  ui.answer = node('small', '');
  ui.consult = node('button', 'Compare photo and scores with Gemini');
  ui.consult.type = 'button';
  ui.consult.onclick = () => consult(ui);
  ui.scout.querySelector('.pc-primary').before(ui.reading, ui.consult, ui.answer);
  clearVision(ui);
  ui.scout.addEventListener('change', event => {
    if (event.target.type === 'file') capture(ui, event.target.files[0]);
    if (event.target.name === 'photoId') selectedPhoto(ui);
  }, true);
}

function selectedPhoto(ui) {
  clearVision(ui);
  const id = ui.scout.elements.photoId.value;
  if (!id) return;
  const saved = canopyHistory().find(score => score.photoId === id && score.itemCode === ui.row.itemCode);
  ui.reading.textContent = saved ? 'Saved screen · ' + scoreLine(saved) : 'Choose a local copy to score this Drive photo.';
  const copy = document.createElement('input');
  copy.type = 'file';
  copy.accept = 'image/*';
  copy.setAttribute('aria-label', 'Local copy of selected photo for screening only');
  copy.dataset.localCopy = '';
  ui.reading.after(copy);
}

export function checkScoutWeather(ui) {
  if (ui.weather || ui.checkingWeather) return;
  ui.checkingWeather = true;
  westvilleWeather().then(weather => {
    if (ui.ctx.signal.aborted) return;
    ui.weather = weather;
    refreshVision(ui);
    showShear(ui, plantHistory(ui.row).tags);
  }).catch(error => {
    ui.view.status.textContent = chromeLabel(error.message);
  }).finally(() => { ui.checkingWeather = false; });
}

function actionCard(view, task) {
  const card = document.createElement('article');
  card.className = 'cfo-card';
  card.dataset.alert = String(task.priority < 3);
  card.innerHTML = `<div class="g-tools"><span class="g-code"></span><a>Map ${icon('external')}</a></div>
    <b></b><small></small><div class="g-tools"><small></small><button></button></div>`;
  card.querySelector('span').textContent = task.block;
  card.querySelector('a').href = '#map-zones/' + task.block;
  card.querySelector('b').textContent = chromeLabel(task.title);
  card.querySelector('small').textContent = task.notes;
  card.querySelector('.g-tools small').textContent = task.priority === 0 ? 'Citrus · All lots' : task.name;
  const button = card.querySelector('button');
  const actor = view.ctx.state.username;
  button.hidden = !canAccess(actor, 'view_que') || !canAccess(actor, 'create_request');
  button.disabled = task.queued || view.ctx.state.preview;
  iconLabel(button, task.queued ? 'check' : 'bolt', task.queued ? 'In Que' : 'Send to Que');
  button.onclick = () => {
    try {
      dispatchFieldAction(task, view.ctx.state);
      view.message.textContent = 'Sent to Que · ' + task.block;
    } catch (error) {
      view.message.textContent = error.message;
    }
  };
  return card;
}

function renderActions(view) {
  const list = view.find('.guard-list');
  try {
    const target = view.find('[data-target]').value;
    const required = view.find('[data-needed]').valueAsNumber;
    renderIntelligence(view);
    const actions = fieldActions(getSnapshot(), view.weather, { target, required });
    view.find('[data-heading]').textContent = actions.length + ' field actions';
    list.replaceChildren(...actions.map(task => actionCard(view, task)));
    if (!actions.length) list.append(node('small', 'No actions from the available data.'));
  } catch (error) {
    list.replaceChildren(node('small', error.message));
  }
}

async function refresh(view) {
  view.button.disabled = true;
  view.weather = await westvilleWeather();
  if (view.ctx.signal.aborted) return;
  view.button.disabled = false;
  renderWeather(view);
  renderActions(view);
}

export function mountView(container, ctx) {
  if (!getSnapshot()) {
    container.textContent = 'Open a family session for Smart Field.';
    return;
  }
  const root = document.createElement('section');
  root.className = 'guard';
  root.innerHTML = layout();
  container.replaceChildren(root);
  const find = key => root.querySelector(key);
  const view = { ctx, find, button: find('[data-load]'), message: find('[role=status]'), weather: { forecast: [] } };
  view.button.onclick = () => refresh(view);
  find('[data-review]').onclick = () => find('[data-intelligence]').scrollIntoView({ block: 'start' });
  root.onchange = () => renderActions(view);
  const unsubscribe = subscribe(() => renderActions(view));
  ctx.signal.addEventListener('abort', unsubscribe, { once: true });
  renderActions(view);
  return refresh(view);
}
