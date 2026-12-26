import { getSnapshot, subscribe } from '../core/cfo-data-client.js';
import {
  annualTarget, priorWork, conveyor, filterTasks, harvest, schedule, seasons, updateTask, years
} from '../engine/planting-schedule-engine.js';
import { mountView as mountCard, patchCard, protocol } from './auger-field-card.js';

const styles = `
.cfo-schedule .sf-paper,.cfo-schedule p:empty,.cfo-schedule ul:empty{display:none}
.cfo-page.cfo-schedule .sf-lead{border-top:3px solid var(--crimson-primary)}
.cfo-schedule .sf-kicker{color:#ff94ab;text-transform:uppercase;letter-spacing:.12em;font-size:12px;font-weight:800}
.cfo-schedule .sf-rail{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:5px}
.cfo-schedule .sf-rail button{display:grid;gap:3px;padding:8px 0;font-size:13px}
.cfo-schedule .sf-rail span{font-size:12px}
.cfo-schedule .sf-filters{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));
  gap:8px;padding:12px;margin-top:12px}
.cfo-schedule .sf-tools{display:flex;gap:10px;justify-content:space-between;align-items:center;flex-wrap:wrap;margin:12px 0}
.cfo-schedule .sf-feedback{grid-column:1/-1}
.cfo-schedule article.cfo-card{padding:0;gap:0;overflow:hidden;border-color:#792630}
.cfo-schedule [data-month]{border:1px solid #ad3545;background:#09090b;color:#ffb8b8;padding:5px 10px;border-radius:20px}
.cfo-schedule .sf-protocol{padding:0 12px;background:var(--bg-obsidian);border-radius:10px}
.cfo-schedule .sf-top{display:flex;align-items:center;flex-wrap:wrap;gap:6px 12px;padding:10px 12px;
  background:var(--slate);font-size:13px;font-weight:650;border-left:4px solid var(--crimson-primary)}
.cfo-schedule .sf-top b{margin-left:auto;text-transform:uppercase}
.cfo-schedule .sf-body{padding:14px;display:grid;grid-template-columns:minmax(0,1fr);gap:12px}
.cfo-schedule [data-guide],.cfo-schedule [data-note]{font-size:14px;color:#b3bed1}
.cfo-schedule .sf-crops{display:flex;gap:5px;flex-wrap:wrap;list-style:none;padding:0;font-size:13px}
.cfo-schedule li{border-radius:6px;background:var(--slate);padding:5px 8px}
.cfo-schedule details{border-block:1px solid var(--edge);font-size:14px}
.cfo-schedule [data-score]{color:#ff9999}
.cfo-schedule .sf-steps label{display:flex;gap:10px;align-items:center;min-height:48px;font-weight:500}
.cfo-schedule [data-block]{border-radius:20px;background:#88152d;color:#fff;padding:5px 10px;font-weight:bold}
.cfo-schedule [data-fast]{display:block;margin:14px 0 4px;width:100%;border-color:#be344b}
.cfo-schedule [data-fast][aria-pressed=true]{background:#88152d;color:#fff}
.cfo-schedule .sf-batch{display:grid;gap:8px}
@media(max-width:768px){.cfo-schedule .sf-filters{grid-template-columns:repeat(2,minmax(0,1fr));gap:4px 8px}}
`;

const paper = `
@media print{
  body:has(.cfo-schedule) :is(button,nav):not(:has(.cfo-schedule)),
  :is(body,body *):has(.cfo-schedule)>:not(:has(.cfo-schedule)):not(.cfo-schedule),
  .cfo-schedule :is(.sf-lead,.sf-filters,.sf-tools,details,form,button,a,.cfo-kpi-strip){display:none!important}
  :is(body,body *):has(.cfo-schedule){display:block!important;height:auto!important;max-height:none!important;
    position:static!important;overflow:visible!important;padding:0!important;margin:0!important}
  .cfo-page.cfo-schedule{font-size:10pt;padding:0;overflow:visible}
  .cfo-schedule article[hidden]{display:none!important}
  .cfo-schedule article *, .cfo-schedule .sf-paper *{color:#111!important;background:transparent!important}
  .cfo-schedule .sf-paper,.cfo-schedule .sf-cards{display:block!important}
  .cfo-schedule .sf-paper{line-height:1.7;break-inside:avoid}
  .cfo-schedule .sf-paper ol{margin:4pt 0 10pt;padding-left:18pt}
  .cfo-schedule .sf-paper li{padding:0;background:none}
  .cfo-schedule article{break-inside:avoid;margin:8pt 0;border:1px solid #777;border-radius:0}
  .cfo-schedule .sf-body{padding:6pt;gap:3pt}
  .cfo-schedule .sf-body h3{font-size:12pt}
  .cfo-schedule .sf-top{padding:4pt 6pt;border-bottom:1px solid #aaa}
  .cfo-schedule .sf-crops li{padding:4pt;border:1px dashed #555;break-inside:avoid}
  .cfo-schedule [data-block]{font-size:12pt;border:1px dashed #333}
  .cfo-schedule [data-checkmarks]{white-space:pre-wrap}
}`;

function layout() {
  return `<style>${styles}${paper}</style>
    <dl class="cfo-kpi-strip">
      <div class="cfo-kpi-tile"><dt>Planting year</dt><dd data-season-year></dd></div>
      <div class="cfo-kpi-tile"><dt>Planted this year</dt><dd data-planted></dd></div>
      <div class="cfo-kpi-tile"><dt>Annual target</dt><dd>${annualTarget}</dd></div>
      <div class="cfo-kpi-tile"><dt>Jobs done · filtered</dt><dd data-completed></dd></div>
    </dl>
    <div class="sf-lead cfo-card cfo-panel">
      <div class="sf-kicker">2027–2031 · Conifer conveyor</div>
      <h2>${annualTarget} trees a year · ${(annualTarget * years.length).toLocaleString('en-US')} in five years</h2>
      <p data-allocation></p><p>8′ alleys · BigDog 60″ in years 1–2, then 42″ in years 3–5</p>
      <div class="sf-rail" aria-label="Cumulative planting targets">
        ${years.map(year => `<button type="button" data-year="${year}"><b>${year}</b><span></span></button>`).join('')}
      </div>
      <p data-total></p><p>${harvest}.</p>
    </div>
    <button type="button" data-fast aria-pressed="false">⚡ 2027 Fast-Start Wave 1 · 1,050 plants + terrace</button>
    <details data-prior hidden><summary>Earlier field records · excluded from new targets</summary><p></p></details>
    <div class="sf-filters cfo-card">
      ${['Year', 'Season', 'Zone', 'Status'].map(name => `<label class="cfo-field">${name}<select name="${name.toLowerCase()}"></select></label>`).join('')}
      <div class="sf-feedback" role="status"></div>
    </div>
    <div class="sf-tools"><strong class="cfo-pill" data-count></strong>
      <button type="button" class="cfo-btn-secondary" data-print>🖨️ Print Field Staking Sheet</button>
    </div>
    <div class="sf-paper">
      <h2>Field staking sheet · Westville</h2><strong data-heading></strong>
      <p>Date ____________________ &nbsp; Crew ____________________</p>
      <p>Proposed stake starts · verify corners and capacity on site. Quantities are block targets repeated across jobs.</p>
      <b>Rocky-Soil Auger Checklist · where applicable</b>
      <ol>${protocol.map(text => `<li>${text}</li>`).join('')}</ol>
    </div>
    <p data-empty hidden>No jobs match these filters. Try another season or status.</p>
    <div class="sf-cards cfo-grid-2"></div>`;
}

function populate(root, tasks) {
  const year = root.querySelector('[name=year]');
  years.forEach((value, i) => year.add(new Option(`Year ${i + 1} · ${value}`, value)));
  const current = new Date().getFullYear();
  year.value = String(Math.min(years.at(-1), Math.max(years[0], current)));
  const zones = new Map(tasks.map(task => [task.zone, task.zoneName]));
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
  const wave = tasks.filter(task => task.year === year && task.trees);
  root.querySelector('[data-allocation]').textContent = wave.map(task => task.badge).join(' + ');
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
  filters.fast = root.querySelector('[data-fast]').getAttribute('aria-pressed') === 'true';
  const visible = filterTasks(tasks, filters);
  const prior = priorWork(snapshot, filters.year);
  const history = root.querySelector('[data-prior]');
  history.hidden = !prior.length;
  history.querySelector('p').textContent = prior.map(row => [row.title, row.status, row.notes].join(' · ')).join(' / ');
  const done = visible.filter(task => task.status === 'Done').length;
  const heading = selects.map(select => select.selectedOptions[0].textContent).join(' / ');
  root.querySelector('[data-completed]').textContent = `${done} / ${visible.length}`;
  root.querySelector('[data-count]').textContent = `${visible.length - done} open jobs`;
  root.querySelector('[data-empty]').hidden = Boolean(visible.length);
  root.querySelector('[data-print]').disabled = !visible.length;
  root.querySelector('[data-heading]').textContent = (filters.fast ? 'Fast-Start Wave 1 · ' : '') + heading;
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

function resetToWave(root) {
  for (const select of root.querySelectorAll('select')) select.value = select.name === 'year' ? '2027' : '';
}

function bindActions(root) {
  root.onclick = event => {
    const button = event.target.closest('button');
    if (!button) return;
    if ('print' in button.dataset) window.print();
    if ('fast' in button.dataset) {
      const fast = button.getAttribute('aria-pressed') !== 'true';
      button.setAttribute('aria-pressed', String(fast));
      if (fast) resetToWave(root);
      refresh(root);
    }
    if (button.dataset.year) {
      root.querySelector('[data-fast]').setAttribute('aria-pressed', 'false');
      root.querySelector('[name=year]').value = button.dataset.year;
      refresh(root);
    }
    if (button.dataset.action) dispatch(root, button.closest('article'), button.dataset.action);
  };
  root.onchange = event => {
    const input = event.target;
    if (input.name === 'year') root.querySelector('[data-fast]').setAttribute('aria-pressed', 'false');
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
  root.className = 'cfo-page cfo-schedule';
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
