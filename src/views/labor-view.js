import { icon, iconLabel } from '../ui/icons.js';
import { getSnapshot, subscribe } from '../core/cfo-data-client.js';
import { farmWork, laborEntries, logHours, today, toggleTimer, workTypes } from '../engine/finance-tax-engine.js';

const css = `
.cfo-record :is(form,fieldset,.log-stack){display:grid;grid-template-columns:minmax(0,1fr);gap:12px;align-content:start;margin:0}
.cfo-record fieldset{border:none;padding:0}
.cfo-record fieldset:disabled{opacity:.65}
.cfo-record .log-pair{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:9px}
@media(max-width:420px){.cfo-record .log-pair:has(input){grid-template-columns:minmax(0,1fr)}}
.cfo-record .log-toggle{display:flex;align-items:center;gap:12px}
.cfo-record .log-hero{border-radius:12px;background:var(--slate);padding:16px}
.cfo-record .log-hero strong{display:block;font-size:clamp(25px,4vw,34px);margin:6px 0}
.cfo-record .log-row{padding:12px 0;border-bottom:1px solid var(--edge);font-size:14px;color:#b3bed1}
.cfo-record .log-row b{display:block;color:var(--text-primary);margin-bottom:4px}
.cfo-record .warning{background:#eab30818;color:#fcd34d;padding:10px;border-radius:9px}
.cfo-record .cfo-card.stopwatch{text-align:center;background:radial-gradient(ellipse at top,#48181e,#1b1016);border:1px solid #62262d}
.cfo-record [data-clock]{font:700 clamp(28px,8vw,48px)/1.3 ui-monospace,monospace;font-variant-numeric:tabular-nums;color:#ff7676;margin:10px 0}
.cfo-record [data-timer]{width:100%}
.cfo-record .stopwatch .cfo-pill{justify-self:center}
.cfo-record .stopwatch :is(label,p){text-align:left}
.cfo-record [data-members]{margin-bottom:14px}
.cfo-record [data-members] label{flex-basis:90px}
.cfo-record [data-entries] .log-row{position:relative;border-left:1px solid #3f3f46;margin-left:6px;padding-left:18px}
.cfo-record [data-entries] .log-row::before{content:"";position:absolute;left:-5px;top:18px;
  background:var(--crimson-glow);height:9px;width:9px;border-radius:50%;box-shadow:0 0 0 4px #dc26261c}
.cfo-record [data-entries] .cfo-pill{margin-left:8px}
.cfo-record .ledger{width:100%;border-collapse:collapse;font-size:14px}
.cfo-record .ledger :is(th,td){padding:12px 8px;text-align:left;border-bottom:1px solid var(--edge);vertical-align:top}
.cfo-record .ledger th{color:#fda4af;background:var(--slate)}
.cfo-record .ledger :is(th,td):not(:nth-child(2)){white-space:nowrap}
.cfo-record .ledger td:nth-child(2){min-width:160px}
.cfo-record .ledger tbody:empty::after{content:"No records for this year.";display:block;padding:12px 0;white-space:nowrap}
.cfo-record [data-phases]{display:grid;gap:10px}
.cfo-record [data-phases] .cfo-card{background:var(--slate);display:grid;gap:6px}
.cfo-record .ledger a{display:grid;justify-items:center;align-items:center;min-height:44px;font-size:12px}
.cfo-record .ledger img{width:56px;height:64px;object-fit:cover;border-radius:6px}
.cfo-record [data-tracks] label{flex:1 1 100px;font-size:13px}
@media(max-width:420px){.cfo-record [data-tracks] label{flex-basis:100%}}
.cfo-record .tax-ledger{grid-column:1/-1}
.cfo-record .tax-ledger .log-hero{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,230px),1fr));gap:10px}
`;

export function notice(root, text, failed = false) {
  const status = root.querySelector('[role=status]');
  status.textContent = text;
  status.dataset.error = String(failed);
}

export function runCommand(root, command) {
  try {
    command();
    notice(root, 'Recorded on this device.');
  } catch (error) {
    notice(root, error.message, true);
  }
}

export function mountRecords(container, ctx, markup, setup) {
  const root = document.createElement('section');
  root.className = 'cfo-page cfo-record';
  root.innerHTML = `<style>${css}</style><div role="status"></div>${markup}`;
  container.replaceChildren(root);
  if (!getSnapshot()) {
    root.textContent = 'Open a family session first.';
    return;
  }
  const view = setup(root);
  let closed = false;
  function render() {
    const data = getSnapshot();
    if (!data) return dispose();
    try {
      view.render(data);
    } catch (error) {
      notice(root, error.message, true);
    }
  }
  const observer = new MutationObserver(() => {
    if (!root.isConnected) dispose();
  });
  const unsubscribe = subscribe(render);
  function dispose() {
    if (closed) return;
    closed = true;
    observer.disconnect();
    unsubscribe();
    view.close();
    ctx?.signal?.removeEventListener('abort', dispose);
    root.remove();
  }
  observer.observe(document.body, { childList: true, subtree: true });
  ctx?.signal?.addEventListener('abort', dispose, { once: true });
  render();
  return dispose;
}

function layout() {
  return `<dl class="cfo-kpi-strip">
    <div class="cfo-kpi-tile"><dt>Today's Hours</dt><dd data-today></dd></div>
    <div class="cfo-kpi-tile"><dt>Week Total · Mon–Today</dt><dd data-week></dd></div>
    <div class="cfo-kpi-tile"><dt>Paid Schedule F Line 22 · YTD</dt><dd data-paid></dd></div>
  </dl>
  <div class="cfo-tab-bar" data-members role="radiogroup" aria-label="Family member"></div>
  <div class="cfo-grid-2">
    <div class="log-stack">
      <article class="cfo-card stopwatch"><span class="cfo-pill" data-clock-label></span><strong data-clock>00:00:00</strong>
        <button class="cfo-btn-primary" data-timer>${icon('play')} Start Timer</button>
        <label class="cfo-field">Work category<select name="category">${workTypes.map(text => `<option>${text}</option>`).join('')}</select></label>
        <label class="log-toggle"><input type="checkbox" name="paid">Paid Youth / Contract Farm Wage · Schedule F Line 22</label>
        <p>Paid farm hours support the CPA report. Log the actual payment once in the tax vault on line 22.</p>
      </article>
      <form class="cfo-card">
        <h3>Manual entry · 0.25 hr steps</h3>
        <div class="log-pair">
          <label class="cfo-field">Work date<input name="date" type="date" required></label>
          <label class="cfo-field">Hours<input name="hours" type="number" inputmode="decimal" min="0.25" max="24" step="0.25" required placeholder="0.25"></label>
          <button type="button" data-step="-1">− 0.25 hr</button><button type="button" data-step="1">+ 0.25 hr</button>
        </div>
        <button class="cfo-btn-primary">Log hours</button>
      </form>
    </div>
    <article class="cfo-card"><h2>Work Log</h2><p data-total></p><div data-entries></div></article>
  </div>`;
}

function stopwatch(node) {
  let frame;
  let start;
  let previous;
  function draw() {
    if (!start || document.hidden) return;
    frame = requestAnimationFrame(draw);
    const elapsed = Math.max(0, Math.floor((Date.now() - start) / 1000));
    if (elapsed === previous) return;
    previous = elapsed;
    const parts = [Math.floor(elapsed / 3600), Math.floor(elapsed / 60) % 60, elapsed % 60];
    node.textContent = parts.map(n => String(n).padStart(2, '0')).join(':');
  }
  function resume() {
    cancelAnimationFrame(frame);
    previous = undefined;
    if (start) draw();
    else node.textContent = '00:00:00';
  }
  document.addEventListener('visibilitychange', resume);
  return {
    show(timestamp) {
      start = timestamp;
      resume();
    },
    close() {
      document.removeEventListener('visibilitychange', resume);
      cancelAnimationFrame(frame);
    }
  };
}

function hours(rows) {
  return rows.reduce((sum, row) => sum + Number(row.hours), 0).toFixed(2) + ' hr';
}

function showHours(root, rows, date) {
  const day = today();
  const monday = new Date(day + 'T00:00:00Z');
  monday.setUTCDate(monday.getUTCDate() - (monday.getUTCDay() + 6) % 7);
  const start = monday.toISOString().slice(0, 10);
  const logged = rows.filter(row => !row.started);
  const ytd = logged.filter(row => row.date >= day.slice(0, 4) + '-01-01' && row.date <= day);
  root.querySelector('[data-today]').textContent = hours(logged.filter(row => row.date === day));
  root.querySelector('[data-week]').textContent = hours(logged.filter(row => row.date >= start && row.date <= day));
  root.querySelector('[data-paid]').textContent = hours(ytd.filter(row => row.paid && farmWork(row.category)));
  const selected = hours(logged.filter(row => row.date === date));
  root.querySelector('[data-total]').textContent = `${date} · ${selected} logged`;
}

function activity(row) {
  const node = document.createElement('div');
  node.className = 'log-row';
  const category = document.createElement('b');
  category.textContent = row.category;
  const duration = document.createElement('span');
  duration.className = 'cfo-pill';
  duration.textContent = row.started ? 'Running' : hours([row]);
  node.append(category, row.date, duration);
  if (row.paid) node.append(' · Paid / Line 22');
  return node;
}

function history(root, rows, date) {
  showHours(root, rows, date);
  const entries = [...rows].reverse().sort((a, b) => b.date.localeCompare(a.date)).map(activity);
  const list = root.querySelector('[data-entries]');
  if (entries.length) list.replaceChildren(...entries);
  else list.textContent = 'No hours logged for this family member yet.';
}

function memberPills(group, people) {
  for (const person of people) {
    const label = document.createElement('label');
    const radio = document.createElement('input');
    radio.type = 'radio';
    radio.name = 'username';
    radio.value = person.username;
    radio.checked = !group.childElementCount;
    label.append(radio, person.display_name);
    group.append(label);
  }
  return () => group.querySelector(':checked')?.value;
}

function setup(root) {
  const group = root.querySelector('[data-members]');
  const member = memberPills(group, getSnapshot().Family_Users);
  const category = root.querySelector('[name=category]');
  const paid = root.querySelector('[name=paid]');
  const form = root.querySelector('form');
  const timer = root.querySelector('[data-timer]');
  const clock = stopwatch(root.querySelector('[data-clock]'));
  form.elements.date.value = today();
  function render(snapshot) {
    const username = member();
    const rows = laborEntries(snapshot).filter(row => row.username === username);
    const active = rows.find(row => row.started);
    if (active) {
      category.value = active.category;
      paid.checked = active.paid;
    }
    category.disabled = Boolean(active);
    if (!farmWork(category.value)) paid.checked = false;
    paid.disabled = Boolean(active) || !farmWork(category.value);
    iconLabel(timer, active ? 'stop' : 'play', active ? 'Stop & log' : 'Start Timer');
    root.querySelector('[data-clock-label]').textContent = active ? 'Running · ' + active.category : 'Ready · ' + category.value;
    clock.show(active?.started);
    history(root, rows, form.elements.date.value);
  }
  const input = () => ({
    username: member(), category: category.value, paid: paid.checked,
    date: form.elements.date.value, hours: form.elements.hours.value
  });
  group.onchange = () => {
    paid.checked = false;
    render(getSnapshot());
  };
  category.onchange = form.elements.date.onchange = () => render(getSnapshot());
  timer.onclick = () => runCommand(root, () => toggleTimer(input()));
  for (const button of form.querySelectorAll('[data-step]')) {
    button.onclick = () => {
      const hours = form.elements.hours;
      hours.value = Math.max(0, Math.min(24, Number(hours.value) + Number(button.dataset.step) / 4));
    };
  }
  form.onsubmit = event => {
    event.preventDefault();
    runCommand(root, () => {
      logHours(input());
      form.elements.hours.value = '';
    });
  };
  return { render, close: clock.close };
}

export function mountView(container, ctx) {
  return mountRecords(container, ctx, layout(), setup);
}
