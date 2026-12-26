import { getSnapshot, subscribe } from '../core/cfo-data-client.js';
import {
  allocations, annualTarget, conveyor, filterTasks, harvest, schedule, seasons, updateTask, years
} from '../engine/planting-schedule-engine.js';
import { mountView as mountCard, patchCard, protocol } from './auger-field-card.js';

const styles = `
.cfo-field{--ink:#1c1619;--red:#ab1034;--rule:#e0d8d9;background:#f6f3f2;color:var(--ink);
  border-radius:18px;font:16px/1.4 system-ui,sans-serif;padding:clamp(10px,2vw,24px);text-align:left}
.cfo-field *{box-sizing:border-box}
.cfo-field [hidden],.cfo-field .sf-paper,.cfo-field p:empty,.cfo-field ul:empty{display:none!important}
.cfo-field h2,.cfo-field h3,.cfo-field p{margin:0;color:inherit;line-height:1.35}
.cfo-field :is(select,button,input){font:inherit;color:inherit;background:white;min-height:44px;
  border:1px solid #cdbfc2;border-radius:9px;padding:8px;min-width:0}
.cfo-field :is(button,summary,select,label){cursor:pointer;touch-action:manipulation}
.cfo-field :focus-visible{outline:3px solid #3983c9;outline-offset:2px}
.cfo-field .sf-lead{background:var(--ink);border-radius:14px;padding:16px;color:#fff;border-top:5px solid var(--red)}
.cfo-field .sf-lead h2{font-size:clamp(19px,3vw,26px);margin:4px 0 8px}
.cfo-field .sf-lead p{font-size:14px;color:#f1e7e9}
.cfo-field .sf-kicker{color:#ff94ab;text-transform:uppercase;letter-spacing:.12em;font-size:12px;font-weight:800}
.cfo-field .sf-rail{display:grid;grid-template-columns:repeat(5,1fr);gap:5px;margin:14px 0 10px}
.cfo-field .sf-rail button{display:grid;gap:3px;background:#372f32;border:1px solid #514044;
  font-size:13px;color:white;padding:8px 0;font-variant-numeric:tabular-nums}
.cfo-field .sf-rail button[aria-pressed=true]{background:var(--red);border-color:#ffa0b3}
.cfo-field .sf-rail span{font-size:12px}
.cfo-field .sf-filters{background:#f6f3f2;display:grid;grid-template-columns:repeat(4,minmax(0,1fr));
  gap:8px;position:sticky;top:0;z-index:3;padding:10px 0;border-bottom:1px solid var(--rule)}
.cfo-field label{font-weight:650;font-size:14px}
.cfo-field select,.cfo-field .sf-batch input{display:block;width:100%;margin-top:3px;font-size:16px;text-overflow:ellipsis}
.cfo-field .sf-tools{display:flex;gap:10px;justify-content:space-between;align-items:center;flex-wrap:wrap;margin:12px 0}
.cfo-field .sf-tools button,.cfo-field .sf-batch button{font-size:14px;font-weight:700}
.cfo-field .sf-feedback:not(:empty){padding:8px;background:#ffe4ea;color:#81102b;border-radius:6px;grid-column:1/-1;font-size:14px}
.cfo-field .sf-feedback:empty{display:none}
.cfo-field .sf-cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,340px),1fr));gap:14px;align-items:start}
.cfo-field article{border-radius:13px;overflow:hidden;background:white;border:1px solid var(--rule);min-width:0}
.cfo-field .sf-top{display:flex;align-items:center;flex-wrap:wrap;gap:6px 12px;padding:10px 12px;
  color:white;background:var(--ink);font-size:13px;font-weight:650;border-left:6px solid var(--red)}
.cfo-field .sf-top b{color:#ffadbd;margin-left:auto;text-transform:uppercase;font-size:12px}
.cfo-field .sf-body{padding:14px;display:grid;gap:12px;overflow-wrap:anywhere}
.cfo-field .sf-body h3{font-size:18px}
.cfo-field [data-guide],.cfo-field [data-note]{font-size:14px;color:#5d4d50}
.cfo-field .sf-crops{display:flex;gap:5px;flex-wrap:wrap;list-style:none;padding:0;margin:0;font-size:13px}
.cfo-field li{border-radius:6px;background:#f6f1f0;padding:5px 8px}
.cfo-field details{border-block:1px solid var(--rule);font-size:14px}
.cfo-field summary{padding:13px 0;font-weight:650;min-height:46px}
.cfo-field [data-score]{color:var(--red);white-space:nowrap}
.cfo-field .sf-steps label{display:flex;gap:10px;padding:10px 2px;align-items:center;min-height:48px;font-weight:500}
.cfo-field .sf-steps input{margin:0;min-height:23px;height:23px;width:23px;flex:none;accent-color:var(--red)}
.cfo-field .sf-action{background:var(--red);border:0;font-weight:750;color:white;min-height:48px}
.cfo-field .sf-batch{display:flex;align-items:end;gap:10px}
.cfo-field .sf-batch label{flex:1;min-width:0}
.cfo-field [data-state=Done] .sf-top{border-color:#30725c}
.cfo-field [data-state=Done] .sf-top b{color:#96ecc9}
.cfo-field [data-state=Done] .sf-action{background:#efeae9;color:var(--ink)}
@media(max-width:700px){.cfo-field .sf-filters{grid-template-columns:repeat(2,minmax(0,1fr));gap:4px 8px}}
`;

const paper = `
@media print{
  body:has(.cfo-field) :is(button,nav):not(:has(.cfo-field)),
  :is(body,body *):has(.cfo-field)>:not(:has(.cfo-field)):not(.cfo-field),
  .cfo-field :is(.sf-lead,.sf-filters,.sf-tools,details,form,button){display:none!important}
  :is(body,body *):has(.cfo-field){display:block!important;height:auto!important;max-height:none!important;
    position:static!important;overflow:visible!important;padding:0!important;margin:0!important}
  .cfo-field{background:white;color:black;padding:0;font-size:10pt}
  .cfo-field .sf-paper,.cfo-field .sf-cards{display:block!important}
  .cfo-field .sf-paper{line-height:1.7;break-inside:avoid}
  .cfo-field .sf-paper ol{margin:4pt 0 10pt;padding-left:18pt}
  .cfo-field .sf-paper li{padding:0;background:none}
  .cfo-field article{break-inside:avoid;margin:8pt 0;border:1px solid #777;border-radius:0}
  .cfo-field .sf-body{padding:6pt;gap:3pt}
  .cfo-field .sf-body h3{font-size:12pt}
  .cfo-field .sf-top,.cfo-field .sf-top b,.cfo-field [data-state=Done] .sf-top b{background:white;color:black}
  .cfo-field .sf-top{padding:4pt 6pt;border-bottom:1px solid #aaa}
  .cfo-field .sf-crops li{padding:0 5pt 0 0}
  .cfo-field [data-checkmarks]{white-space:pre-wrap}
}`;

function layout() {
  return `<style>${styles}${paper}</style>
    <div class="sf-lead">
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
    <div class="sf-tools"><strong data-count></strong>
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
  root.querySelector('[data-count]').textContent = `${done} of ${visible.length} jobs done`;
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
