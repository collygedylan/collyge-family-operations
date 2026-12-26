import { getSnapshot, subscribe } from '../core/cfo-data-client.js';
import { farmWork, laborEntries, logHours, today, toggleTimer, workTypes } from '../engine/finance-tax-engine.js';

const css = `
.cfo-record{--ink:#1a292e;--pine:#165746;--line:#d6dfdc;color:var(--ink);background:#f3f6f3;
  padding:clamp(9px,2vw,20px);border-radius:16px;font:16px/1.45 system-ui,sans-serif;text-align:left}
.cfo-record *{box-sizing:border-box;min-width:0}
.cfo-record [hidden],.cfo-record [role=status]:empty{display:none!important}
.cfo-record :is(article,form,fieldset,.log-stack){display:grid;gap:12px;align-content:start;margin:0}
.cfo-record fieldset{border:none;padding:0}
.cfo-record article{padding:16px;border:1px solid var(--line);background:white;border-radius:14px;overflow-wrap:anywhere}
.cfo-record :is(h2,h3,p){color:inherit;margin:0}
.cfo-record h2{font-size:21px}
.cfo-record h3{font-size:17px}
.cfo-record :is(p,small){font-size:14px}
.cfo-record label{font-size:14px;font-weight:650}
.cfo-record :is(input,button,select){font:inherit;font-size:16px;min-height:46px;width:100%;border-radius:10px;
  color:var(--ink);background:white;border:1px solid #b5c8c2;padding:9px;display:block}
.cfo-record :is(input,select){margin-top:5px}
.cfo-record button{font-weight:700;cursor:pointer;touch-action:manipulation}
.cfo-record button:disabled,.cfo-record fieldset:disabled{opacity:.65}
.cfo-record button.primary{background:var(--pine);color:white;border-color:var(--pine)}
.cfo-record button.stop{background:#992842;color:white;border-color:#992842}
.cfo-record a{color:#155949;text-decoration:underline}
.cfo-record .log-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,320px),1fr));gap:14px;align-items:start}
.cfo-record .log-pair{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:9px}
.cfo-record .log-toggle{display:flex;align-items:center;gap:12px;min-height:46px}
.cfo-record input[type=checkbox]{width:24px;height:24px;min-height:0;margin:0;accent-color:var(--pine);flex:none}
.cfo-record [role=status]{position:sticky;top:0;z-index:3;background:#173f36;color:white;border-radius:10px;margin-bottom:10px;padding:10px}
.cfo-record [role=status][data-error=true]{background:#96263a}
.cfo-record .log-hero{border-radius:12px;background:#172f33;color:white;padding:16px;font-variant-numeric:tabular-nums}
.cfo-record .log-hero strong{display:block;font-size:clamp(25px,4vw,38px);margin:6px 0}
.cfo-record .log-row{padding:10px 0;border-bottom:1px solid var(--line);font-size:14px}
.cfo-record .log-row b{display:block}
.cfo-record progress{width:100%;height:18px;accent-color:var(--pine)}
.cfo-record summary{cursor:pointer;padding:10px 0;font-weight:650}
.cfo-record .warning{background:#fff0d2;color:#663314;padding:10px;border-radius:9px}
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
  root.className = 'cfo-record';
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
  return `<div class="log-grid">
    <article>
      <h2>Family labor</h2>
      <label>Family member<select name="username"></select></label>
      <label>Work category<select name="category">${workTypes.map(text => `<option>${text}</option>`).join('')}</select></label>
      <label class="log-toggle"><input type="checkbox" name="paid">Paid Youth / Contract Farm Wage · Schedule F Line 22</label>
      <p>Paid farm hours support the CPA report. Log the actual payment once in the tax vault on line 22.</p>
      <div class="log-hero"><small data-clock-label></small><strong data-clock>00:00:00</strong>
        <button data-timer>Start timer</button>
      </div>
      <form>
        <h3>Add time manually</h3>
        <div class="log-pair">
          <label>Work date<input name="date" type="date" required></label>
          <label>Hours<input name="hours" type="number" inputmode="decimal" min="0.25" max="24" step="0.25" required placeholder="0.25"></label>
          <button type="button" data-step="-1">− 0.25 hr</button><button type="button" data-step="1">+ 0.25 hr</button>
        </div>
        <button class="primary">Log hours</button>
      </form>
    </article>
    <article><h2>Work log</h2><p data-total></p><div data-entries></div></article>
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

function history(root, rows, date) {
  const total = rows.filter(row => row.date === date && !row.started).reduce((sum, row) => sum + Number(row.hours), 0);
  root.querySelector('[data-total]').textContent = `${date} · ${total.toFixed(2)} hours logged`;
  const entries = [...rows].reverse().sort((a, b) => b.date.localeCompare(a.date)).map(row => {
    const node = document.createElement('div');
    node.className = 'log-row';
    const duration = row.started ? 'Running' : Number(row.hours).toFixed(2) + ' hr';
    node.textContent = `${row.date} · ${row.category} · ${duration}${row.paid ? ' · Paid / Line 22' : ''}`;
    return node;
  });
  root.querySelector('[data-entries]').replaceChildren(...entries);
}

function setup(root) {
  const member = root.querySelector('[name=username]');
  const category = root.querySelector('[name=category]');
  const paid = root.querySelector('[name=paid]');
  const form = root.querySelector('form');
  const timer = root.querySelector('[data-timer]');
  const clock = stopwatch(root.querySelector('[data-clock]'));
  for (const person of getSnapshot().Family_Users) member.add(new Option(person.display_name, person.username));
  form.elements.date.value = today();
  function render(snapshot) {
    const rows = laborEntries(snapshot).filter(row => row.username === member.value);
    const active = rows.find(row => row.started);
    if (active) {
      category.value = active.category;
      paid.checked = active.paid;
    }
    category.disabled = Boolean(active);
    if (!farmWork(category.value)) paid.checked = false;
    paid.disabled = Boolean(active) || !farmWork(category.value);
    timer.textContent = active ? 'Stop & log' : 'Start timer';
    timer.classList.toggle('stop', Boolean(active));
    root.querySelector('[data-clock-label]').textContent = active ? 'Running · ' + active.category : 'Stopwatch';
    clock.show(active?.started);
    history(root, rows, form.elements.date.value);
  }
  const input = () => ({
    username: member.value, category: category.value, paid: paid.checked,
    date: form.elements.date.value, hours: form.elements.hours.value
  });
  member.onchange = () => {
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
