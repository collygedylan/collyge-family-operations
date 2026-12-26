import { getSnapshot, subscribe } from '../core/cfo-data-client.js';
import {
  allocations, annualTarget, conveyor, filterTasks, harvest, schedule, seasons, updateTask, years
} from '../engine/planting-schedule-engine.js';
import { mountView as mountCard, patchCard, protocol } from './auger-field-card.js';

const styles = `
.cfo-field .sf-paper,.cfo-field p:empty,.cfo-field ul:empty{display:none}
.cfo-field .sf-lead{border-top:3px solid var(--crimson-primary)}
.cfo-field .sf-kicker{color:#ff94ab;text-transform:uppercase;letter-spacing:.12em;font-size:12px;font-weight:800}
.cfo-field .sf-rail{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:5px}
.cfo-field .sf-rail button{display:grid;gap:3px;padding:8px 0;font-size:13px}
.cfo-field .sf-rail span{font-size:12px}
.cfo-field .sf-filters{background:var(--bg-obsidian);display:grid;grid-template-columns:repeat(4,minmax(0,1fr));
  gap:8px;padding:10px 0;border-bottom:1px solid var(--edge)}
.cfo-field .sf-tools{display:flex;gap:10px;justify-content:space-between;align-items:center;flex-wrap:wrap;margin:12px 0}
.cfo-field .sf-feedback{grid-column:1/-1}
.cfo-field .sf-cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,340px),1fr));gap:14px;align-items:start}
.cfo-field article{padding:0;gap:0;overflow:hidden}
.cfo-field .sf-top{display:flex;align-items:center;flex-wrap:wrap;gap:6px 12px;padding:10px 12px;
  background:var(--slate);font-size:13px;font-weight:650;border-left:4px solid var(--crimson-primary)}
.cfo-field .sf-top b{margin-left:auto;text-transform:uppercase}
.cfo-field .sf-body{padding:14px;display:grid;gap:12px}
.cfo-field [data-guide],.cfo-field [data-note]{font-size:14px;color:#b3bed1}
.cfo-field .sf-crops{display:flex;gap:5px;flex-wrap:wrap;list-style:none;padding:0;font-size:13px}
.cfo-field li{border-radius:6px;background:var(--slate);padding:5px 8px}
.cfo-field details{border-block:1px solid var(--edge);font-size:14px}
.cfo-field [data-score]{color:#ff9999}
.cfo-field .sf-steps label{display:flex;gap:10px;align-items:center;min-height:48px;font-weight:500}
.cfo-field .sf-batch{display:flex;align-items:end;gap:10px}
.cfo-field .sf-batch label{flex:1}
@media(max-width:700px){.cfo-field .sf-filters{grid-template-columns:repeat(2,minmax(0,1fr));gap:4px 8px}}
`;

const paper = `
@media print{
  body:has(.cfo-field) :is(button,nav):not(:has(.cfo-field)),
  :is(body,body *):has(.cfo-field)>:not(:has(.cfo-field)):not(.cfo-field),
  .cfo-field :is(.sf-lead,.sf-filters,.sf-tools,details,form,button,.cfo-kpi-strip){display:none!important}
  :is(body,body *):has(.cfo-field){display:block!important;height:auto!important;max-height:none!important;
    position:static!important;overflow:visible!important;padding:0!important;margin:0!important}
  .cfo-field{font-size:10pt}
  .cfo-field .sf-paper,.cfo-field .sf-cards{display:block!important}
  .cfo-field .sf-paper{line-height:1.7;break-inside:avoid}
  .cfo-field .sf-paper ol{margin:4pt 0 10pt;padding-left:18pt}
  .cfo-field .sf-paper li{padding:0;background:none}
  .cfo-field article{break-inside:avoid;margin:8pt 0;border:1px solid #777;border-radius:0}
  .cfo-field .sf-body{padding:6pt;gap:3pt}
  .cfo-field .sf-body h3{font-size:12pt}
  .cfo-field .sf-top{padding:4pt 6pt;border-bottom:1px solid #aaa}
  .cfo-field .sf-crops li{padding:0 5pt 0 0}
  .cfo-field [data-checkmarks]{white-space:pre-wrap}
}`;

function layout() {
  return `<style>${styles}${paper}</style>
    <dl class="cfo-kpi-strip">
      <div><dt>Planting year</dt><dd data-season-year></dd></div>
      <div><dt>Planted this year</dt><dd data-planted></dd></div>
      <div><dt>Annual target</dt><dd>${annualTarget}</dd></div>
      <div><dt>Jobs done · filtered</dt><dd data-completed></dd></div>
    </dl>
    <div class="sf-lead cfo-panel">
      <div class="sf-kicker">2027–2031 · Conifer conveyor</div>
      <h2>${annualTarget} trees a year · ${(annualTarget * years.length).toLocaleString('en-US')} in five years</h2>
      <p>${allocations.ZONE_1A} north + ${allocations.ZONE_3B} south · 8′ alleys<br>BigDog 60″ in years 1–2, then 42″ in years 3–5</p>
      <div class="sf-rail" aria-label="Cumulative planting targets">
        ${years.map(year => `<button type="button" data-year="${year}"><b>${year}</b><span></span></button>`).join('')}
      </div>
      <p data-total></p><p>${harvest}.</p>
    </div>
    <div class="sf-filters">
      ${['Year', 'Season', 'Zone', 'Status'].map(name => `<label>${name}<select name="${name.toLowerCase()}"></select></label>`).join('')}
      <div class="sf-feedback" role="status"></div>
    </div>
    <div class="sf-tools"><strong class="cfo-pill" data-count></strong>
      <button type="button" data-print>🖨️ Print Field Staking Sheet</button>
    </div>
    <div class="sf-paper">
      <h2>Field staking sheet · Westville</h2><strong data-heading></strong>
      <p>Date ____________________ &nbsp; Crew ____________________</p>
      <b>Rocky-ground protocol</b>
      <ol>${protocol.map(text => `<li>${text}</li>`).join('')}</ol>
    </div>
    <p data-empty hidden>No jobs match these filters. Try another season or status.</p>
    <div class="sf-cards"></div>`;
}

function populate(root, tasks) {
  const year = root.querySelector('[name=year]');
  years.forEach((value, i) => year.add(new Option(`Year ${i + 1} · ${value}`, value)));
  const current = new Date().getFullYear();
  year.value = String(Math.min(years.at(-1), Math.max(years[0], current)));
  const zones = new Map(tasks.filter(task => !task.harvestJob).map(task => [task.zone, task.zoneName]));
  const periods = tasks.some(t => t.season === 'Unscheduled') ? [...seasons, 'Unscheduled'] : seasons;
  const choices = { season: periods, status: ['Open', 'Done'], zone: [...zones.keys()] };
  for (const [key, values] of Object.entries(choices)) {
    const filter = root.querySelector(`[name=${key}]`);
    filter.add(new Option('All ' + (key === 'status' ? 'statuses' : key + 's'), ''));
    for (const value of values) filter.add(new Option(key === 'zone' ? zones.get(value) : value, value));
  }
}

function showTotals(root, tasks, year) {
  const totals = conveyor(tasks);
  for (const line of totals) {
    const button = root.querySelector(`[data-year="${line.year}"]`);
    button.setAttribute('aria-pressed', String(line.year === year));
    button.querySelector('span').textContent = line.target.toLocaleString('en-US');
  }
  const current = totals.find(item => item.year === year);
  root.querySelector('[data-season-year]').textContent = year;
  root.querySelector('[data-planted]').textContent = current.planted;
  root.querySelector('[data-total]').textContent = `Cumulative targets above · ${year} BigDog ${current.deck}″. `
    + `Completed planting jobs cover ${current.planted} of ${annualTarget} trees this year and ${current.total} through ${year}.`;
}

function showJobs(root, tasks, visible, year) {
  const list = root.querySelector('.sf-cards');
  const cards = new Map([...list.children].map(card => [card.dataset.job, card]));
  const matches = new Set(visible.map(task => task.row.id));
  for (const task of tasks) {
    const id = task.row.id;
    let card = cards.get(id);
    if (!card && task.year !== year) continue;
    if (!card) card = mountCard(list, task);
    else if (matches.has(id)) patchCard(card, task);
    card.hidden = !matches.has(id);
    cards.delete(id);
  }
  for (const stale of cards.values()) stale.remove();
}

function refresh(root) {
  const snapshot = getSnapshot();
  if (!snapshot) return;
  const tasks = schedule(snapshot);
  const selects = [...root.querySelectorAll('select')];
  const filters = Object.fromEntries(selects.map(select => [select.name, select.value]));
  const visible = filterTasks(tasks, filters);
  const done = visible.filter(task => task.status === 'Done').length;
  const heading = selects.map(select => select.selectedOptions[0].textContent).join(' / ');
  root.querySelector('[data-completed]').textContent = `${done} / ${visible.length}`;
  root.querySelector('[data-count]').textContent = `${visible.length - done} open jobs`;
  root.querySelector('[data-empty]').hidden = Boolean(visible.length);
  root.querySelector('[data-print]').disabled = !visible.length;
  root.querySelector('[data-heading]').textContent = heading;
  showTotals(root, tasks, Number(filters.year));
  showJobs(root, tasks, visible, Number(filters.year));
}

function dispatch(root, card, action, value) {
  const message = root.querySelector('[role=status]');
  try {
    const draft = card.querySelector('[data-draft]');
    const amount = action === 'done' ? draft?.value : value;
    updateTask(card.dataset.job, action, amount);
    if (draft && ['done', 'cuttings'].includes(action)) delete draft.dataset.draft;
    message.textContent = 'Recorded on this device.';
  } catch (error) {
    message.textContent = error.message;
    refresh(root);
  }
}

function bindActions(root) {
  root.onclick = event => {
    const button = event.target.closest('button');
    if (!button) return;
    if ('print' in button.dataset) window.print();
    if (button.dataset.year) {
      root.querySelector('[name=year]').value = button.dataset.year;
      refresh(root);
    }
    if (button.dataset.action) dispatch(root, button.closest('article'), button.dataset.action);
  };
  root.onchange = event => {
    const input = event.target;
    if (input.matches('select')) refresh(root);
    if (input.matches('[data-step]')) dispatch(root, input.closest('article'), 'check', Number(input.dataset.step));
  };
  root.oninput = event => {
    if (event.target.name === 'amount') event.target.dataset.draft = 'true';
  };
  root.onsubmit = event => {
    event.preventDefault();
    const input = event.target.elements.amount;
    dispatch(root, input.closest('article'), 'cuttings', input.value);
  };
}

export function mountView(container, ctx) {
  const root = document.createElement('section');
  root.className = 'cfo-field';
  root.innerHTML = layout();
  container.replaceChildren(root);
  const snapshot = getSnapshot();
  if (!snapshot) {
    root.textContent = 'Open a family session to see the field schedule.';
    return;
  }
  populate(root, schedule(snapshot));
  bindActions(root);
  refresh(root);
  const unsubscribe = subscribe(() => {
    if (getSnapshot()) refresh(root);
    else dispose();
  });
  const observer = new MutationObserver(() => {
    if (!root.isConnected) dispose();
  });
  const signal = ctx?.signal;
  function dispose() {
    observer.disconnect();
    unsubscribe();
    signal?.removeEventListener('abort', dispose);
  }
  observer.observe(document.body, { childList: true, subtree: true });
  signal?.addEventListener('abort', dispose, { once: true });
  return dispose;
}
