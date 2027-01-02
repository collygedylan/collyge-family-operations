import { icon, iconLabel, chromeLabel } from '../ui/icons.js';
import { renderRouteList } from '../ui/mobile-nav.js';
import { monthlyRoadmap, roadmapDone, setRoadmapTask } from '../core/monthly-ops-roadmap.js';
import { getSnapshot, subscribe } from '../core/cfo-data-client.js';
import {
  annualTarget, priorWork, conveyor, filterTasks, harvest, schedule, seasons, updateTask, years
} from '../engine/planting-schedule-engine.js';
import { bindPlanting, groupedCards, plantingControls, syncPlanting } from './drive-av-view.js';
import { mountView as mountCard, patchCard, protocol } from './auger-field-card.js';

const styles = `
.cfo-schedule [hidden]{display:none!important}
.cfo-schedule .sf-tabs,.sf-plan-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
.sf-tabs button,.sf-plan .sf-rail button{border:1px solid var(--edge);background:var(--slate);color:inherit;min-height:44px;border-radius:12px;font-weight:700}
.sf-tabs button[aria-pressed=true],.sf-plan button[aria-pressed=true]{background:#88152d;color:white;border-color:#e55a70}
.sf-plan{overflow-wrap:anywhere}
.sf-plan .sf-rail button{display:block;border-radius:25px;min-width:0}
.sf-plan progress{width:100%;height:10px;accent-color:#34d399}
.sf-plan .sf-lead{padding:16px;display:grid;gap:10px;margin:12px 0}
.sf-plan [data-note]{line-height:1.5}
.sf-plan details{background:var(--bg-obsidian);border:1px solid var(--edge);border-radius:14px;margin-bottom:10px}
.sf-plan summary{cursor:pointer;padding:14px;line-height:1.5;font-weight:700}
.sf-plan summary span{display:block;font-weight:500;color:#b3bed1}
.sf-plan summary b{float:right;color:#75e7be;font-variant-numeric:tabular-nums}
.sf-plan-grid{padding:0 12px 12px}
.sf-plan-grid section{border-radius:10px;background:var(--slate);padding:12px;min-width:0}
.sf-plan-grid h3{font-size:15px;margin:0 0 6px;color:#ffb8c5}
.sf-plan-grid label{display:flex;gap:10px;align-items:start;cursor:pointer;line-height:1.5;padding:10px 0;font-weight:500}
.sf-plan-grid label+label{border-top:1px solid var(--edge)}
.sf-plan-grid input[type=checkbox]{flex:0 0 20px;width:20px;height:20px;margin:1px 0;accent-color:#34d399}
.sf-plan-grid label:has(:checked){color:#75e7be}
.sf-mulch{margin:0 12px 12px;background:#132b25;border-radius:10px;padding:12px;line-height:1.6;color:#ccf8e8}
.sf-mulch div{display:flex;justify-content:space-between;gap:2px 12px;flex-wrap:wrap}
@media(max-width:720px){.cfo-schedule .sf-tabs,.sf-plan-grid{grid-template-columns:1fr;gap:6px}}
.cfo-schedule .plant-controls{margin-bottom:12px}
.cfo-schedule .sf-cards>h2{grid-column:1/-1;font-size:18px;break-after:avoid}
.cfo-schedule .sf-paper,.cfo-schedule p:empty,.cfo-schedule ul:empty{display:none}
.cfo-page.cfo-schedule .sf-lead{border-top:3px solid var(--crimson-primary)}
.cfo-schedule .sf-kicker{color:#ff94ab;text-transform:uppercase;letter-spacing:.12em;font-size:12px;font-weight:800}
.cfo-schedule .sf-rail{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:5px}
.cfo-schedule .sf-rail button{display:grid;gap:3px;padding:8px 0;font-size:13px}
.cfo-schedule .sf-rail span{font-size:12px}
.cfo-schedule .sf-filters{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;padding:12px;margin-top:12px}
.cfo-schedule .sf-tools{display:flex;gap:10px;justify-content:space-between;align-items:center;flex-wrap:wrap;margin:12px 0}
.cfo-schedule .sf-feedback{grid-column:1/-1}
.cfo-schedule article.cfo-card{padding:0;gap:0;overflow:hidden;border-color:#792630}
.cfo-schedule [data-month]{border:1px solid #ad3545;background:#09090b;color:#ffb8b8;padding:5px 10px;border-radius:20px}
.cfo-schedule .sf-protocol{padding:0 12px;background:var(--bg-obsidian);border-radius:10px}
.cfo-schedule .sf-top{display:flex;align-items:center;flex-wrap:wrap;gap:6px 12px;padding:10px 12px;background:var(--slate);font-size:13px;font-weight:650;border-left:4px solid var(--crimson-primary)}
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
  .cfo-schedule .sf-cards :is(h2,.plant-heading,.plant-heading span), .cfo-schedule article *, .cfo-schedule .sf-paper *{color:#111!important;background:transparent!important}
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
    ${plantingControls([['FIELD', 'Field work'], ['', 'All jobs']])}
    <dl class="cfo-kpi-strip">
      <div class="cfo-kpi-tile"><dt>Planting year</dt><dd data-season-year></dd></div>
      <div class="cfo-kpi-tile"><dt>Planting jobs · units</dt><dd data-planted></dd></div>
      <div class="cfo-kpi-tile"><dt>Season target</dt><dd>${annualTarget}</dd></div>
      <div class="cfo-kpi-tile"><dt>Jobs done · filtered</dt><dd data-completed></dd></div>
    </dl>
    <div class="sf-lead cfo-card cfo-panel">
      <div class="sf-kicker">2027–2031 · Planting progress</div>
      <h2>${annualTarget.toLocaleString('en-US')} plants · 81 field rows, citrus pad &amp; 3 flowerbeds</h2>
      <p data-allocation></p><p>81″ and 87″ grass lanes · BigDog 60″</p>
      <div class="sf-rail" aria-label="Cumulative planting targets">
        ${years.map(year => `<button type="button" data-year="${year}"><b>${year}</b><span></span></button>`).join('')}
      </div>
      <p data-total></p><p>${harvest}.</p>
    </div>
    <button type="button" data-fast aria-pressed="false">${icon('bolt')} 2027 Fast-Start Wave 1 · 1,050 plants + terrace</button>
    <details data-prior hidden><summary>Earlier field records · excluded from new targets</summary><p></p></details>
    <div class="sf-filters cfo-card">
      ${['Year', 'Season', 'Zone', 'Status'].map(name => `<label class="cfo-field">${name}<select name="${name.toLowerCase()}"></select></label>`).join('')}
      <div class="sf-feedback" role="status"></div>
    </div>
    <div class="sf-tools"><strong class="cfo-pill" data-count></strong>
      <button type="button" class="cfo-btn-secondary" data-print>${icon('printer')} Print Field Staking Sheet</button>
    </div>
    <div class="sf-paper">
      <h2>Field staking sheet · Westville</h2><strong data-heading></strong>
      <p>Date ____________________ &nbsp; Crew ____________________</p>
      <p>Proposed stake starts · verify corners and capacity on site. Planting totals count each cultivar once. Other field jobs repeat targets for reference.</p>
      <b>Rocky-Soil Auger Checklist · where applicable</b>
      <ol>${protocol.map(text => `<li>${text}</li>`).join('')}</ol>
    </div>
    <p data-empty hidden>No jobs match these filters. Try another season or status.</p>
    <div class="sf-cards cfo-grid-2"></div>`;
}

function populate(root, tasks) {
  const year = root.querySelector('[name=year]');
  years.forEach((value, i) => year.add(new Option(`Year ${i + 1} · ${value}`, value)));
  year.add(new Option('All years', ''), 0);
  year.value = '';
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
  const wave = tasks.filter(task => task.year === year && task.plantingGoal);
  root.querySelector('[data-allocation]').textContent = wave.length + ' varieties scheduled';
  for (const line of totals) {
    const button = root.querySelector(`[data-year="${line.year}"]`);
    button.setAttribute('aria-pressed', String(line.year === year));
    button.querySelector('span').textContent = line.target.toLocaleString('en-US');
  }
  if (!year) {
    root.querySelector('[data-allocation]').textContent = 'Full five-year planting plan';
    root.querySelector('[data-season-year]').textContent = 'All';
    root.querySelector('[data-planted]').textContent = totals.at(-1).total;
    root.querySelector('[data-total]').textContent = 'Select a year to see its planting allocation and progress.';
    return;
  }
  const current = totals.find(item => item.year === year);
  root.querySelector('[data-season-year]').textContent = year;
  root.querySelector('[data-planted]').textContent = current.planted;
  root.querySelector('[data-total]').textContent = `Cumulative targets above · ${year} BigDog ${current.deck}″. `
    + `Completed planting jobs cover ${current.planted} plants this year and ${current.total} through ${year}.`;
}

function showJobs(root, visible) {
  const list = root.querySelector('.sf-cards');
  const cards = new Map([...list.querySelectorAll('article[data-job]')].map(card => [card.dataset.job, card]));
  const render = task => () => {
    const card = cards.get(task.row.id);
    const revision = JSON.stringify(task);
    const node = card ?? mountCard(document.createDocumentFragment(), task);
    if (card && card.revision !== revision) patchCard(card, task);
    node.revision = revision;
    return node;
  };
  const content = [];
  const categories = [['PRODUCTION', 'Production'], ['LANDSCAPE', 'Landscape'], ['FIELD', 'Field work']];
  for (const [type, label] of categories) {
    const jobs = visible.filter(task => task.plantingType === type);
    if (!jobs.length) continue;
    const title = document.createElement('h2');
    const symbol = { PRODUCTION: 'leaf', LANDSCAPE: 'tree', FIELD: 'list' }[type];
    iconLabel(title, symbol, label + ' · ' + jobs.length + ' jobs');
    content.push(title, ...(type === 'FIELD' ? jobs.map(render) : groupedCards(jobs, render)));
  }
  renderRouteList(list, content);
}

function refresh(root, planting) {
  const snapshot = getSnapshot();
  if (!snapshot) return;
  const tasks = schedule(snapshot);
  const selects = [...root.querySelectorAll('.sf-filters select')];
  const filters = Object.fromEntries(selects.map(select => [select.name, select.value]));
  Object.assign(filters, planting);
  filters.fast = root.querySelector('[data-fast]').getAttribute('aria-pressed') === 'true';
  const visible = filterTasks(tasks, filters);
  const prior = filters.year ? priorWork(snapshot, filters.year) : years.flatMap(year => priorWork(snapshot, year));
  const history = root.querySelector('[data-prior]');
  history.hidden = !prior.length;
  history.querySelector('p').textContent = prior.map(row => [row.title, row.status, row.notes].join(' · ')).join(' / ');
  const done = visible.filter(task => task.status === 'Done').length;
  const heading = [...root.querySelectorAll('.plant-selects select'), ...selects].map(select => select.selectedOptions[0].textContent).join(' / ');
  root.querySelector('[data-completed]').textContent = `${done} / ${visible.length}`;
  root.querySelector('[data-count]').textContent = `${visible.length - done} open jobs`;
  root.querySelector('[data-empty]').hidden = Boolean(visible.length);
  root.querySelector('[data-print]').disabled = !visible.length;
  root.querySelector('[data-heading]').textContent = (filters.fast ? 'Fast-Start Wave 1 · ' : '') + heading;
  showTotals(root, tasks, Number(filters.year));
  showJobs(root, visible);
}

function dispatch(root, planting, card, action, value) {
  const message = root.querySelector('[role=status]');
  try {
    const draft = card.querySelector('[data-draft]');
    const amount = action === 'done' ? draft?.value : value;
    updateTask(card.dataset.job, action, amount);
    if (draft && ['done', 'cuttings'].includes(action)) delete draft.dataset.draft;
    message.textContent = 'Recorded on this device.';
  } catch (error) {
    message.textContent = error.message;
    refresh(root, planting);
  }
}

function resetToWave(root, planting) {
  Object.assign(planting, { plantingType: '', phaseStage: '', plantingMonth: '' });
  syncPlanting(root, planting);
  for (const select of root.querySelectorAll('select')) select.value = select.name === 'year' ? '2027' : '';
}

function bindActions(root, planting) {
  bindPlanting(root, planting, () => {
    root.querySelector('[data-fast]').setAttribute('aria-pressed', 'false');
    refresh(root, planting);
  });
  root.onclick = event => {
    const button = event.target.closest('button');
    if (!button) return;
    if ('print' in button.dataset) window.print();
    if ('fast' in button.dataset) {
      const fast = button.getAttribute('aria-pressed') !== 'true';
      button.setAttribute('aria-pressed', String(fast));
      if (fast) resetToWave(root, planting);
      refresh(root, planting);
    }
    if (button.dataset.year) {
      root.querySelector('[data-fast]').setAttribute('aria-pressed', 'false');
      root.querySelector('[name=year]').value = button.dataset.year;
      refresh(root, planting);
    }
    if (button.dataset.action) dispatch(root, planting, button.closest('article'), button.dataset.action);
  };
  root.onchange = event => {
    const input = event.target;
    if (input.name === 'year') root.querySelector('[data-fast]').setAttribute('aria-pressed', 'false');
    if (input.matches('.sf-filters select')) refresh(root, planting);
    if (input.matches('[data-step]')) dispatch(root, planting, input.closest('article'), 'check', Number(input.dataset.step));
  };
  root.oninput = event => {
    if (event.target.name === 'amount') event.target.dataset.draft = 'true';
  };
  root.onsubmit = event => {
    event.preventDefault();
    const input = event.target.elements.amount;
    dispatch(root, planting, input.closest('article'), 'cuttings', input.value);
  };
}

function volume(cubicFeet) {
  const format = value => value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return format(cubicFeet) + ' cu ft / ' + format(cubicFeet / 27) + ' cu yd';
}

function mulchStrip({ mulch, staging, fillCapacity }) {
  if (!mulch) return '';
  const { items, options, total } = mulch;
  const caption = staging ? 'Stage November mulch once' : 'Mulch needed at full capacity';
  const reference = fillCapacity ? `<div>Fill-in blocks already budgeted in 2027<b>${volume(fillCapacity)}</b></div>` : '';
  return `<div class="sf-mulch"><strong>${icon('box')} ${caption} · ${options ? 'choose one' : volume(total)}</strong>
    ${items.map(([label, amount]) => `<div>${label}<b>${volume(amount)}</b></div>`).join('')}${reference}</div>`;
}

function planGroup({ label, tasks }) {
  return `<section><h3>${chromeLabel(label)}</h3>${tasks.map(task =>
    `<label><input type="checkbox" data-road-task="${task.id}"><span>${task.text}</span></label>`).join('')}</section>`;
}

function showYear(plan, year) {
  for (const button of plan.querySelectorAll('[data-plan-year]')) {
    button.setAttribute('aria-pressed', String(button.dataset.planYear === String(year)));
  }
  plan.querySelector('[data-months]').innerHTML = monthlyRoadmap[year].map((month, i) => `
    <details data-plan-month="${month.id}" ${i === 0 ? 'open' : ''}>
      <summary><b></b>${month.name} ${year}<span>${month.title}</span></summary>
      ${mulchStrip(month)}<div class="sf-plan-grid">${month.groups.map(planGroup).join('')}</div>
    </details>`).join('');
  refreshPlan(plan);
}

function refreshPlan(plan) {
  const inputs = plan.querySelectorAll('[data-road-task]');
  const status = plan.querySelector('[role=status]');
  try {
    const done = roadmapDone(getSnapshot());
    for (const input of inputs) {
      input.disabled = false;
      input.checked = done[input.dataset.roadTask] === true;
    }
    status.textContent = '';
  } catch {
    for (const input of inputs) input.disabled = true;
    status.textContent = 'Cannot read monthly progress. Check the saved plan in App Settings.';
  }
  for (const month of plan.querySelectorAll('details')) {
    month.querySelector('summary b').textContent = month.querySelectorAll(':checked').length + ' / ' + month.querySelectorAll('input').length;
  }
  const count = plan.querySelectorAll(':checked').length;
  Object.assign(plan.querySelector('progress'), { max: inputs.length, value: count });
  plan.querySelector('[data-progress]').textContent = count + ' / ' + inputs.length + ' monthly tasks complete';
}

function scheduleLayout() {
  return `<div class="sf-tabs">
      <button type="button" data-tab="plan" aria-pressed="true">${icon('calendar')} Month-by-Month Plan (2027–2031)</button>
      <button type="button" data-tab="jobs" aria-pressed="false">${icon('leaf')} Planting Jobs & Staking Sheet</button>
    </div>
    <section class="sf-plan">
      <div class="sf-lead cfo-card">
        <div class="sf-rail">${years.map(y => `<button type="button" data-plan-year="${y}">${y}</button>`).join('')}</div>
        <strong data-progress aria-live="polite"></strong><progress aria-label="Yearly task progress"></progress>
        <div data-note>Mulch covers each full block once. The 875 starters and 904 propagated starts have no assumed crop split. Checkmarks leave field counts unchanged.</div>
        <p role="status"></p>
      </div>
      <div data-months></div>
    </section><section data-jobs hidden>${layout()}</section>`;
}

function bindPlan(root, jobs, planting) {
  const plan = root.querySelector('.sf-plan');
  showYear(plan, 2027);
  root.querySelector('.sf-tabs').onclick = event => {
    const target = event.target.closest('button');
    if (!target) return;
    for (const button of target.parentNode.children) button.setAttribute('aria-pressed', String(button === target));
    plan.hidden = target.dataset.tab === 'jobs';
    jobs.hidden = !plan.hidden;
    if (plan.hidden) {
      if (!jobs.querySelector('[name=year]').length) populate(jobs, schedule(getSnapshot()));
      refresh(jobs, planting);
    }
    else refreshPlan(plan);
  };
  plan.onclick = event => {
    const year = event.target.dataset.planYear;
    if (year) showYear(plan, year);
  };
  plan.onchange = async event => {
    const input = event.target;
    if (!input.matches('[data-road-task]')) return;
    try {
      await setRoadmapTask(input.dataset.roadTask, input.checked);
      refreshPlan(plan);
    } catch (error) {
      refreshPlan(plan);
      plan.querySelector('[role=status]').textContent = error.message;
    }
  };
  return () => plan.hidden ? refresh(jobs, planting) : refreshPlan(plan);
}

export function mountView(container, ctx) {
  const root = document.createElement('section');
  root.className = 'cfo-page cfo-schedule';
  root.innerHTML = scheduleLayout();
  container.replaceChildren(root);
  const snapshot = getSnapshot();
  if (!snapshot) {
    root.textContent = 'Open a family session to see the field schedule.';
    return;
  }
  const jobs = root.querySelector('[data-jobs]');
  const planting = { plantingType: 'PRODUCTION' };
  bindActions(jobs, planting);
  const update = bindPlan(root, jobs, planting);
  const unsubscribe = subscribe(() => {
    if (getSnapshot()) update();
    else dispose();
  });
  const signal = ctx?.signal;
  function dispose() {
    unsubscribe();
    signal?.removeEventListener('abort', dispose);
  }
  signal?.addEventListener('abort', dispose, { once: true });
  return dispose;
}
