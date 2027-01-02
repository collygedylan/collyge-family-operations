import { icon, chromeLabel } from '../ui/icons.js';
import { farmPhotos } from '../core/farm-photos-catalog.js';
import { placePhoto } from './property-media-hub.js';
import { getSnapshot, subscribe } from '../core/cfo-data-client.js';
import {
  calendarWeeks, countdown, matchesGroup, placement, quickFilters, phStatus, plantReport, plants, readLogs, record, syncAgronomy, targetRange, timeline, today, weekOf
} from '../engine/agronomy-lifecycle-engine.js';
import { harvestActivity, matchesPlanting } from '../engine/planting-schedule-engine.js';
import { listCanonicalFarmRows } from '../engine/canonical-farm-row.js';
import { bindFarmCards, bindPlanting, farmCards, renderFarmCards, plantingControls } from './drive-av-view.js';

const css = `
.agro .harvest{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:5px;margin-top:10px}.agro .harvest button{display:grid;gap:4px;padding:6px 1px;font-size:12px;min-width:0;line-height:1.15}.agro .harvest b{font-size:16px;color:#ffafb8}
.agro .harvest [aria-pressed=true]{border-color:#ff919e;background:#82142b}.agro .harvest [aria-pressed=true] b{color:white}@media(min-width:750px){.agro .harvest{grid-template-columns:repeat(12,minmax(0,1fr))}}
.agro .stake{padding:10px;background:#37151e;border-left:3px solid #f43f5e;font-size:14px;line-height:1.5}
.agro.cfo-page{padding-top:0;display:grid;grid-template-columns:minmax(0,1fr);gap:6px}
.agro .tools{display:flex;gap:6px;align-items:center;flex-wrap:wrap}.agro .tools :is(input,select){flex:1 1 100px;min-width:0;width:auto;min-height:35px;height:35px;margin:0;padding:4px 7px}
.agro .tools [data-count]{font-size:11px}.agro [data-heading]{margin:0}.agro :is([data-heading],[role=status]):empty{display:none}
.agro details.cfo-card{padding:0}.agro details.cfo-card[open]{border-color:#723038;padding-bottom:9px}
.agro details.cfo-card>summary{padding:6px 10px;font-size:13px;font-weight:650;color:#ffd1d9;cursor:pointer}
.agro .references{display:grid;grid-template-columns:1fr 1fr;gap:5px}.agro .references details[open]{grid-column:1/-1}
.agro .references details[open]>:not(summary){margin:8px}
.agro .references details.cfo-card:not([open]){min-height:0;height:34px}
.agro .references details:not([open]) summary{white-space:nowrap;font-size:12px}
.agro .meta{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.agro :is(.body,.stack,.week){display:grid;grid-template-columns:minmax(0,1fr);gap:10px;align-content:start}.agro .body{padding:0 16px 16px}.agro .week{border-top:1px solid var(--edge);padding-top:10px;font-weight:400;font-size:14px}
.agro [data-countdown]{color:#fda4af;font-weight:650;font-variant-numeric:tabular-nums}.agro .calendar p{padding:8px;border-left:3px solid var(--edge)}.agro .calendar [aria-current=true]{border-color:var(--crimson-glow);background:#dc26261c;color:var(--text-primary)}
.agro .inset{background:var(--bg-obsidian);border-radius:12px;padding:14px}.agro .check{display:flex;align-items:start;gap:10px;padding:6px 0;border-bottom:1px solid var(--edge)}.agro .pc-body .check input{width:20px;height:20px;min-height:20px}
.agro .check b{display:block;margin-bottom:3px}.agro .check:has(:checked) b{color:#ff9999}
.agro .range{position:relative;height:9px;background:#363641;border-radius:9px;margin:6px 0}.agro .range span{display:block;position:absolute;height:100%;border-radius:9px;background:var(--crimson-glow)}.agro .range i{position:absolute;top:-4px;height:17px;width:3px;background:var(--text-primary);border-radius:3px}
.agro .week .review{color:#fcd34d}.agro .alert{color:#ffabab}.agro .result{font-size:14px;font-weight:650}.agro .result:empty{display:none}.agro .calendar b{color:#e3e7ee}
.agro .history{max-height:220px;overflow:auto}.agro .history p{padding:9px 0;border-bottom:1px solid var(--edge)}
`;
function layout() {
  const groups = { WEEK: 'Weekly Fertility & pH Log', ...quickFilters };
  const options = Object.keys(groups).filter(k => k !== 'LANDSCAPE').map(key => {
    const qty = plants.filter(p => p.category === 'PRODUCTION' && matchesGroup(p, key)).reduce((n, p) => n + p.qty, 0);
    const label = key === 'WEEK' ? groups[key] : groups[key].replace(/\s*\([^)]*\)$/, '') + ' (' + qty.toLocaleString('en-US') + ')';
    return `<option value="${key}">${label}</option>`;
  });
  return `<style>${css}</style>${plantingControls()}
    <div class="references"><details class="cfo-card" data-strip><summary>Harvest calendar</summary>
      <p>Varieties picking or in cold storage · Tap again to clear</p><div class="harvest"></div></details>
    <details class="cfo-card"><summary>Field notes</summary>
      <p><span data-alerts></span> pH alerts · <span data-jobs></span> feed reviews</p>
      <p data-session></p><p>Westville · Zone 7a. Confirm stake positions on site. Review crop stage, test results and product labels before feeding.
        <a href="https://extension.okstate.edu/fact-sheets/soil-testing" target="_blank" rel="noopener">OSU soil testing ${icon('external')}</a></p>
      <a href="#map-zones/27.PH-POOL">${icon('pin')} 27.PH-POOL · Sunken terrace build</a>
      <details data-archive hidden><summary>Previous group records</summary><p style="white-space:pre-line"></p></details>
    </details></div>
    <div class="tools">
      <select data-group aria-label="View"><option value="">All varieties</option>${options.join('')}</select>
      <input type="search" aria-label="Find a plant or area" placeholder="Search" data-search>
      <span class="cfo-pill" data-count></span><button class="cfo-btn-primary" data-sync hidden>${icon('bolt')} Sync Sheets</button>
    </div>
    <div role="status" aria-live="polite"></div><p data-heading></p><div data-list></div>`;
}
function calendar(plant) {
  const programs = plant.weeklyFertilityPlan.map(program => {
    const dates = program.reviewDates?.join(' · ') || 'No routine feed';
    const feed = program.npk ? `<br>N-P-K · ${program.npk}<br>${program.acidifierMicros}<br>Review dates · ${dates}` : '';
    return `<p data-program="${program.id}"><b>${program.stage} ${program.date ?? ''}</b><br>${program.task}${feed}</p>`;
  });
  return `<section class="stack inset calendar">
    <h3>Weekly fertility schedule</h3>
    <label class="cfo-field">Review month<input type="month" data-month placeholder="YYYY-MM"></label>
    <div class="stack" data-weeks></div>
    <h3>Current program · <span data-current></span></h3>
    <small>Central time · Dates shown as MM-DD</small>${programs.join('')}
  </section>`;
}
function checklist(plant) {
  const steps = plant.processSteps.map(({ stage, task }, i) => `
    <label class="check"><input type="checkbox" data-step="${i}">
      <span><b>${i + 1}. ${stage}</b>${task}</span>
    </label>`);
  return `<section class="stack inset"><h3>Full plant SOP</h3>${steps.join('')}</section>`;
}
function forms(plant) {
  const date = '<label class="cfo-field">Date<input type="date" name="date" min="1900-01-01" required></label>';
  const width = (plant.phMax - plant.phMin) * 100 / 14;
  return `<div class="cfo-grid-2">
    <form class="stack inset" data-type="ph">
      <h3>Soil pH test reading</h3>
      <p>0 · Target ${targetRange(plant)} · 14</p>
      <div class="range" aria-hidden="true"><span style="left:${plant.phMin * 100 / 14}%;width:${width}%"></span><i hidden></i></div>
      ${date}<label class="cfo-field">Measured pH<input name="ph" inputmode="decimal" type="number" step="0.01" min="0" max="14" required></label>
      <div class="result" aria-live="polite"></div>
      <button class="cfo-btn-primary">Log pH test</button>
    </form>
    <form class="stack inset" data-type="feed">
      <h3>Weekly fertility applied</h3>${date}
      <label class="cfo-field">Product / N-P-K<input name="product" required maxlength="80" placeholder="Product and analysis"></label>
      <label class="cfo-field">Actual rate & units<input name="rate" required maxlength="60" placeholder="Amount per plant or area"></label>
      <label class="cfo-field">Applied by<select name="member" required></select></label>
      <button class="cfo-btn-primary">Mark fertility applied</button>
    </form>
  </div>`;
}
function cardFor(plant) {
  const card = document.createElement('details');
  card.dataset.id = plant.id;
  card.className = 'cfo-card';
  card.innerHTML = `<summary>Field log · pH, fertility &amp; checklist</summary>
  <div class="body">
    <span class="stake"><b>${icon('pin')} Where to Plant on Property</b><br><span data-placement></span></span>
    <a class="cfo-btn-primary" href="#map-zones/${plant.blockCode}">${icon('pin')} Highlight Zone on Map</a>
    <span class="meta"><span class="cfo-pill" data-ph></span><small>Target pH ${targetRange(plant)}</small><small data-progress></small></span>
    <span class="week"><b data-action></b><span data-season></span><span data-guidance></span></span>
    <div data-placed hidden></div>
    <p>${plant.mowerDeck ?? 'Maintain by hand'}</p>
    <form class="stack inset" data-type="plant">
      <h3>${plant.category === 'PRODUCTION' ? 'Planting to harvest' : 'Planting to establishment'}</h3>
      <p>${timeline(plant)}</p>
      <label class="cfo-field">Actual planting date<input type="date" name="date" min="1900-01-01" required></label>
      <p data-countdown aria-live="polite"></p><button class="cfo-btn-primary">Save planting date</button>
    </form>
    ${forms(plant)}
    <div class="cfo-grid-2">${checklist(plant)}${calendar(plant)}</div>
    <h3>Field history</h3><div class="history"></div>
  </div>`;
  return card;
}
function agronomyTools(state, row) {
  const item = state.items.find(({ plant }) => plant.id === row.itemCode);
  if (item.card) {
    if (state.tab === 'WEEK') item.card.open = true;
    return item.card;
  }
  item.card = cardFor(item.plant);
  const field = item.card.querySelector('[name=member]');
  field.add(new Option('Choose a family member', ''));
  for (const { display_name, username } of getSnapshot()?.Family_Users ?? []) {
    const selected = username === state.ctx.state?.username;
    field.add(new Option(display_name, username, selected, selected));
  }
  item.card.open = state.tab === 'WEEK';
  refresh(state);
  return item.card;
}
function historyLine(row, plant) {
  const node = document.createElement('p');
  let detail = 'Planted';
  if (row.type === 'ph') detail = 'Soil pH ' + row.ph;
  if (row.type === 'feed') detail = row.product + ' · ' + row.rate + ' · Applied by ' + row.member;
  if (row.type === 'step') detail = plant.processSteps[row.step].stage + (row.done ? ' · Done' : ' · Reopened');
  node.textContent = [row.date, detail, 'Logged by ' + row.user].join(' · ');
  return node;
}
function previewPh(card, plant, value) {
  const marker = card.querySelector('.range i');
  const result = card.querySelector('.result');
  marker.hidden = true;
  result.textContent = '';
  if (value === '') return;
  try {
    const status = phStatus(plant, value);
    marker.style.left = status.ph * 100 / 14 + '%';
    marker.hidden = false;
    result.classList.toggle('alert', !status.inRange);
    result.textContent = chromeLabel(status.message);
  } catch (error) {
    result.textContent = error.message;
  }
}
function patchWeek(card, plant, { ph, week }) {
  const pill = card.querySelector('[data-ph]');
  pill.textContent = ph ? 'pH ' + ph.ph + (ph.inRange ? ' · In range' : ' · Out of range') : 'No test yet';
  pill.classList.toggle('safe', Boolean(ph?.inRange));
  const action = card.querySelector('[data-action]');
  action.textContent = week.action;
  action.classList.toggle('review', week.due);
  card.querySelector('[data-season]').textContent = week.task;
  card.querySelector('[data-guidance]').textContent = chromeLabel(ph?.message ?? 'Test pH before amending.');
  previewPh(card, plant, card.querySelector('[name=ph]').value || (ph?.ph ?? ''));
  for (const row of card.querySelectorAll('[data-program]')) {
    row.setAttribute('aria-current', String(week.programs.has(row.dataset.program)));
  }
}
function patchCalendar(card, plant, history, day) {
  card.querySelector('[data-current]').textContent = day.slice(0, 7);
  const month = card.querySelector('[data-month]').value;
  const list = card.querySelector('[data-weeks]');
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) {
    list.textContent = 'Choose a month.';
    return;
  }
  const rows = calendarWeeks(plant, month, history, day).map(week => {
    const row = document.createElement('p');
    const label = document.createElement('b');
    label.textContent = week.monday.slice(5) + ' – ' + week.end.slice(5) + ' · ';
    row.setAttribute('aria-current', String(week.isCurrent));
    row.append(label, week.action);
    return row;
  });
  list.replaceChildren(...rows);
}

const previewDate = (plant, field) => field.validity.valid ? countdown(plant, field.value) : 'Choose a valid date from 1900 through today.';
function patchCard(item, report, day, editable) {
  const { card, plant } = item;
  const { history, planted } = report;
  card.querySelector('[data-placement]').textContent = placement(plant, getSnapshot());
  patchWeek(card, plant, report);
  const dateInput = card.querySelector('[data-type=plant] input');
  const time = countdown(plant, planted, day);
  card.querySelector('[data-countdown]').textContent = dateInput.dataset.draft ? previewDate(plant, dateInput) : time;
  for (const field of card.querySelectorAll('input:not([data-month]),select,button')) field.disabled = !editable;
  const month = card.querySelector('[data-month]');
  if (!month.dataset.selected) month.value = day.slice(0, 7);
  patchCalendar(card, plant, history, day);
  for (const date of card.querySelectorAll('[name=date]')) {
    date.max = day;
    if (!date.dataset.draft) date.value = date.form.dataset.type === 'plant' ? planted ?? '' : day;
  }
  let done = 0;
  for (const box of card.querySelectorAll('[data-step]')) {
    box.checked = history.some(row => row.step === Number(box.dataset.step) && row.done);
    if (box.checked) done++;
  }
  card.querySelector('[data-progress]').textContent = done + ' / 6 stages';
  const list = card.querySelector('.history');
  list.replaceChildren(...history.map(row => historyLine(row, plant)));
  if (!history.length) list.textContent = 'No activity recorded yet.';
}
function harvestStrip(state, rows) {
  const strip = state.root.querySelector('[data-strip]');
  strip.hidden = state.filters.plantingType !== 'PRODUCTION';
  if (strip.hidden) return;
  const buttons = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ').map((label, i) => {
    const month = i + 1;
    const names = new Set(rows.filter(p => harvestActivity(p, month)).map(p => p.name));
    return `<button data-harvest="${month}" aria-pressed="${state.month === month}">${label}<b>${names.size}</b></button>`;
  });
  strip.querySelector('.harvest').innerHTML = buttons.join('');
}
function filter(state) {
  const term = state.root.querySelector('[data-search]').value.trim().toLowerCase();
  const rows = state.items.filter(item => item.search.includes(term) && matchesPlanting(item.plant, state.filters)
    && (!state.tab || matchesGroup(item.plant, state.tab))).map(item => item.plant);
  harvestStrip(state, rows);
  const visible = rows.filter(p => !state.month || harvestActivity(p, state.month));
  const snapshot = getSnapshot();
  const byCode = Map.groupBy(listCanonicalFarmRows(snapshot), row => row.itemCode);
  const lots = visible.flatMap(plant => byCode.get(plant.id).filter(row => row.blockCode === plant.blockCode));
  const cards = farmCards(lots, snapshot, state);
  renderFarmCards(state.list, cards);
  state.root.querySelector('[data-count]').textContent = cards.length ? cards.length + (cards.length === 1 ? ' card' : ' cards') : 'No matches';
}
function select(state, reset) {
  const group = state.root.querySelector('[data-group]');
  if (reset) {
    group.value = '';
    state.root.querySelector('[data-search]').value = '';
  }
  state.tab = group.value;
  state.month = 0;
  refresh(state);
}
function notice(root, message, error = false) {
  const status = root.querySelector('[role=status]');
  status.textContent = message;
  const active = root.querySelector('.item-sheet[open] [data-status]');
  if (active) active.textContent = message;
  status.dataset.error = String(error);
}
function refresh(state) {
  const { root, ctx, tab } = state;
  const data = getSnapshot();
  const user = ctx.state?.preview ? 'Offline preview' : ctx.state?.username;
  const day = today();
  const week = weekOf(day);
  root.querySelector('[data-heading]').textContent = tab === 'WEEK' ? week.start + ' – ' + week.end + ' · Central time' : '';
  root.querySelector('[data-sync]').hidden = !data || !user || Boolean(ctx.state?.preview);
  const session = root.querySelector('[data-session]');
  session.textContent = data && user ? 'Recording as ' + user : 'Open a family session to record work.';
  if (ctx.state?.preview) session.textContent += ' · Changes stay on this device.';
  else if (data && user) session.textContent += ' · Sync before switching devices. Avoid simultaneous edits to this shared log.';
  try {
    filter(state);
    const photos = farmPhotos(data);
    for (const { card, plant } of state.items) if (card) placePhoto(card.querySelector('[data-placed]'), photos, plant.blockCode);
    const logs = data ? readLogs(data) : [];
    const archive = root.querySelector('[data-archive]');
    const retired = logs.filter(row => !plants.some(plant => plant.id === row.id));
    archive.hidden = !retired.length;
    archive.querySelector('p').textContent = retired.map(row => Object.values(row).join(' · ')).join('\n');
    const reports = state.items.map(item => plantReport(item.plant, logs, day));
    root.querySelector('[data-alerts]').textContent = data ? reports.filter(r => r.ph?.inRange === false).length : '—';
    root.querySelector('[data-jobs]').textContent = reports.filter(r => r.week.due).length;
    for (const [i, item] of state.items.entries()) {
      if (item.card && item.plant.plantingType === state.filters.plantingType) patchCard(item, reports[i], day, Boolean(data && user));
    }
  } catch (error) {
    notice(root, error.message, true);
    for (const host of root.querySelectorAll('[data-placed]')) host.replaceChildren();
    for (const field of root.querySelectorAll('details :is(input,select,button)')) field.disabled = true;
  }
}
function save(state, card, input, form) {
  const { root, ctx } = state;
  try {
    const user = ctx.state?.preview ? 'Offline preview' : ctx.state?.username;
    record({ ...input, id: card.dataset.id }, user);
    if (form) {
      form.reset();
      delete form.elements.date.dataset.draft;
    }
    notice(root, ctx.state?.preview ? 'Recorded in offline preview.' : 'Recorded on this device. Check Home for sync status.');
  } catch (error) {
    notice(root, error.message, true);
  }
  refresh(state);
}

async function sync(state, button) {
  button.disabled = true;
  notice(state.root, 'Syncing Sheets…');
  try {
    await syncAgronomy();
    notice(state.root, 'Sheets sync finished.');
    refresh(state);
  } catch (error) {
    notice(state.root, error.message, true);
  } finally {
    button.disabled = false;
  }
}
function bind(state) {
  const { root } = state;
  root.querySelector('[data-sync]').onclick = event => sync(state, event.currentTarget);
  bindPlanting(root, state.filters, reset => reset ? select(state, true) : filter(state));
  root.querySelector('[data-group]').onchange = () => select(state, false);
  root.querySelector('.harvest').onclick = event => {
    const month = Number(event.target.closest('button')?.dataset.harvest);
    if (!month) return;
    state.month = state.month === month ? 0 : month;
    filter(state);
  };
  root.oninput = ({ target }) => {
    if (target.matches('[data-search]')) return filter(state);
    if (!target.closest('details[data-id]')) return;
    if (target.name === 'date') target.dataset.draft = 'yes';
    if (target.name !== 'ph' && target.form?.dataset.type !== 'plant') return;
    const card = target.closest('details');
    const plant = state.items.find(item => item.card === card).plant;
    if (target.name === 'ph') previewPh(card, plant, target.value);
    else card.querySelector('[data-countdown]').textContent = previewDate(plant, target);
  };
  root.onchange = ({ target }) => {
    if (target.matches('[data-month]')) {
      target.dataset.selected = 'yes';
      return refresh(state);
    }
    if (!target.matches('[data-step]')) return;
    const input = { type: 'step', date: today(), step: Number(target.dataset.step), done: target.checked };
    save(state, target.closest('details'), input);
  };
  root.onsubmit = event => {
    if (!event.target.matches('details[data-id] form[data-type]')) return;
    event.preventDefault();
    const form = event.target;
    const input = { type: form.dataset.type, ...Object.fromEntries(new FormData(form)) };
    save(state, form.closest('details'), input, form);
  };
}

export function mountView(container, ctx) {
  const root = document.createElement('section');
  root.className = 'cfo-page agro';
  root.innerHTML = layout();
  const items = plants.map(plant => ({ plant, search: [plant.name, plant.wholesaleContSize, plant.wholesaleItemSpec,
    plant.id, plant.cropGroup, plant.zoneId, plant.blockCode, plant.whereToPlant].join(' ').toLowerCase() }));
  container.replaceChildren(root);
  const linked = ctx.route?.plantId && items.find(({ plant }) => [plant.id, plant.counterId, plant.blockCode, plant.area.blockId].includes(ctx.route.plantId));
  const state = { root, ctx, items, filters: { plantingType: linked?.plant.category ?? 'PRODUCTION' } };
  state.list = root.querySelector('[data-list]');
  state.cards = [];
  state.error = root.querySelector('[role=status]');
  state.ctx = { ...ctx, refreshDrive: () => refresh(state), agronomyTools: row => agronomyTools(state, row) };
  bindFarmCards(state);
  bind(state);
  select(state, true);
  if (linked) {
    const card = state.cards.find(item => item.row.itemCode === linked.plant.id);
    card?.scrollIntoView({ block: 'center' });
    card?.click();
  } else if (ctx.route?.plantId) notice(root, 'Unknown plant. Choose a group below.', true);
  const lifecycle = new AbortController();
  const update = () => refresh(state);
  window.addEventListener('focus', update, { signal: lifecycle.signal });
  document.addEventListener('visibilitychange', update, { signal: lifecycle.signal });
  lifecycle.signal.addEventListener('abort', subscribe(update), { once: true });
  ctx.signal?.addEventListener('abort', () => lifecycle.abort(), { once: true });
  return () => lifecycle.abort();
}
