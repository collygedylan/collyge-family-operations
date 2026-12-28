import { trackerStore, localMirror } from '../core/boston-storage.js';
import { central, shift, month } from '../core/boston-dates.js';
import { analyze, period } from '../core/boston-stats.js';
import { callStates } from '../core/boston-events.js';
import { subscribe } from '../core/cfo-data-client.js';
import { requireBostonUser } from '../core/family-auth.js';
import { button, download, esc, field, form, select } from '../ui/boston-fields.js';
import { calendar, dayForm, hourFields, presets, supportForm } from '../ui/boston-calendar.js';
import { alias, calls, importForm, manualForm, review } from '../ui/boston-calls.js';
import { expenseForm, expenses, incidentForm, incidents, orderForm, vault } from '../ui/boston-ledger.js';
import { strip, bundle, packet } from '../ui/boston-report.js';

const tabs = ['Calendar', 'Calls & Texts', 'Expenses', 'Care & Incidents', 'Court Orders & Vault'];
const periods = ['Last 30 Days', 'Last 5 Months', 'YTD', 'Custom Date Range'];

function initial() {
  const today = central().slice(0, 10);
  return {
    today, focus: today, start: period(periods[0], today), end: today, period: periods[0],
    mode: 'Month', tab: 0, pair: 'All', filter: 'All', category: 'All', preview: []
  };
}

function locked(existing) {
  const mirror = localMirror() ? '<p>Encrypted copies will also be saved to the local Node server.</p>' : '';
  const setup = existing ? '' : field('Private setup or encrypted backup', 'setup', '', 'file', 'required accept=".json,.cfo"');
  const confirm = existing ? '' : field('Repeat new passphrase · skip for backup', 'again', '', 'password', 'autocomplete="new-password"');
  const label = existing ? 'Unlock' : 'Open private tracker';
  return `<article class="bt-lock"><small>PRIVATE · THIS BROWSER ONLY</small>
    ${mirror}<h2>${existing ? 'Unlock your record' : 'Set up your record'}</h2>
    <p>${existing ? 'Use the tracker passphrase for this browser.' :
    'Select boston-setup.json and choose a separate passphrase, or restore a .cfo backup with its original passphrase.'}</p>
    <p>Only Dylan and Clarissa should know this passphrase. It cannot be recovered. Save encrypted backups before clearing browser data.</p>
    ${form('unlock', setup + field('Tracker passphrase · 12+ characters', 'secret', '', 'password', 'minlength="12" required') + confirm, label)}
    </article>`;
}

function navigation(ui) {
  const controls = tabs.map((tab, i) => button(tab, 'tab', i, 'aria-pressed="' + (i === ui.tab) + '"'));
  const custom = ui.period === periods[3] ? field('From', 'start', ui.start, 'date') + field('Through', 'end', ui.end, 'date') : '';
  return `<div class="bt-row">${select('Report period', 'period', periods, ui.period)}${custom}
    <small>${ui.start} – ${ui.end} · Central time</small>${button('Lock', 'lock')}</div>
    <nav aria-label="Tracker sections">${controls.join('')}</nav>`;
}

function paint(ctx, notice = '') {
  const { root, store, ui } = ctx;
  const data = store.read();
  const stats = analyze(data, ui.start, ui.end);
  const views = [() => calendar(data, ui), () => calls(data, stats, ui), () => expenses(stats, ui),
    () => incidents(stats), () => vault(data)];
  root.innerHTML = navigation(ui) + strip(stats, ui.tab === 1) +
    '<p data-note aria-live="polite">' + esc(notice) + '</p>' + views[ui.tab]() +
    '<div class="bt-row">' + button('Export Full CSV Bundle', 'csv') + button('Print Court Summary', 'print') +
    button('Encrypted backup', 'backup') + '</div><small>Local only · Exports cover the report period. Keep copies private.</small>';
}

function drawer(root, label, content) {
  const modal = document.createElement('dialog');
  modal.setAttribute('aria-label', label);
  modal.innerHTML = '<div class="bt-row"><h2>' + esc(label) + '</h2>' + button('Close', 'close') + '</div>' + content;
  root.append(modal);
  modal.onclose = () => modal.remove();
  modal.showModal();
  return modal;
}

function display(root, data, value) {
  const [table, id] = value.split(':');
  const row = data[table].find(item => item.id === id);
  const source = row.file_data_url || row.receipt_photo_url || row.attachment_url;
  if (!/^data:(application\/pdf|image\/(gif|webp|jpeg|png));base64,/.test(source)) throw Error('Unsupported attachment.');
  const pdf = source.startsWith('data:application/pdf');
  const modal = drawer(root, row.file_name || 'Evidence', '');
  const viewer = document.createElement(pdf ? 'iframe' : 'img');
  viewer.title = 'Local evidence';
  viewer.src = source;
  const link = document.createElement('a');
  link.href = source;
  link.download = row.file_name || 'attachment';
  link.textContent = 'Download local copy';
  modal.append(link, viewer);
}

function openForm(ctx, action, value) {
  const { root, store, ui } = ctx;
  const data = store.read();
  const { terms } = analyze(data, ui.start, ui.end);
  const forms = {
    day: () => ['Day detail · ' + value, dayForm(data, value, false)],
    backfill: () => ['Backfill Date Range', dayForm(data, ui.start, true)],
    support: () => ['Monthly support', supportForm(ui.today, terms.support)],
    expense: () => ['Log expense', expenseForm(ui.today, terms.split)],
    message: () => ['Log call or text', manualForm()],
    incident: () => ['Care & Incidents', incidentForm(ui.today, data.messages)],
    order: () => ['Court order', orderForm(data.orders.find(row => row.id === value))],
    import: () => ['Import Verizon Bill', importForm(data.contacts) + '<section data-review></section>']
  };
  drawer(root, ...forms[action]());
}

function exportCase(ctx, action) {
  const { ui, store, root } = ctx;
  const data = store.read();
  const stats = analyze(data, ui.start, ui.end);
  if (action === 'backup') return download(store.backup(), 'private-' + ui.today + '.cfo');
  if (action === 'csv') return download(bundle(stats), 'record-' + ui.start + '-' + ui.end + '.zip');
  root.insertAdjacentHTML('beforeend', packet(stats));
  try {
    window.print();
  } finally {
    root.querySelector('.bt-print')?.remove();
  }
}

function click(ctx, target) {
  const control = target.closest('[data-act]');
  if (!control || ctx.busy) return;
  const { act, value } = control.dataset;
  const { root, ui, store } = ctx;
  if (act === 'close') return control.closest('dialog').close();
  if (act === 'lock') return location.reload();
  if (act === 'view') return display(root, store.read(), value);
  if (act === 'alias') return control.insertAdjacentHTML('beforebegin', alias());
  if (act === 'preset') {
    hourFields.forEach((name, i) => { control.form.elements[name].value = presets[value][i]; });
    return;
  }
  if (['csv', 'print', 'backup'].includes(act)) return exportCase(ctx, act);
  if (act === 'tab') ui.tab = Number(value);
  else if (act === 'today') ui.focus = ui.today;
  else if (act === 'move') ui.focus = ui.mode === 'Month' ? month(ui.focus, Number(value)) : shift(ui.focus, 7 * Number(value));
  else return openForm(ctx, act, value);
  paint(ctx);
}

function change(ctx, input) {
  const { ui } = ctx;
  if (input.form) {
    if (input.form.dataset.form === 'attach') input.form.requestSubmit();
    if (input.name === 'comm_type') {
      const states = input.value === 'TEXT' ? ['SENT', 'RECEIVED'] : callStates;
      input.form.elements.status.replaceChildren(...states.map(state => new Option(state, state)));
      input.form.elements.seconds.disabled = input.value === 'TEXT';
    }
    return;
  }
  if (!input.value || !Object.hasOwn(ui, input.name)) return;
  ui[input.name] = input.value;
  if (input.name === 'period' && input.value !== periods[3]) {
    ui.start = period(ui.period, ui.today);
    ui.end = ui.today;
  }
  if (ui.start > ui.end && input.name === 'start') ui.end = ui.start;
  if (ui.start > ui.end) ui.start = ui.end;
  paint(ctx);
}

function typing(ctx, input) {
  if (input.form?.dataset.form === 'preview') ctx.root.querySelector('[data-review]').replaceChildren();
  if (input.name !== 'clauses') return;
  for (const row of ctx.root.querySelectorAll('[data-order]')) {
    row.hidden = !row.textContent.toLowerCase().includes(input.value.toLowerCase());
    row.querySelector('details').open = Boolean(input.value);
  }
}

async function submit(ctx, target) {
  if (ctx.busy) return;
  const action = target.dataset.form;
  const values = new FormData(target);
  const alert = target.querySelector('[role=alert]');
  alert.textContent = 'Working…';
  ctx.busy = true;
  try {
    if (action === 'preview') {
      const result = await ctx.store.preview(values);
      ctx.ui.preview = result.rows;
      target.nextElementSibling.innerHTML = review(result);
      alert.textContent = '';
      return;
    }
    if (action === 'unlock') await ctx.store.unlock(values);
    else await ctx.store.save(action, values, ctx.ui.preview);
    ctx.ui.preview = [];
    paint(ctx, ctx.store.notice() || (action === 'unlock' ? '' : 'Saved on this device.'));
  } catch (error) {
    alert.textContent = error.message;
  } finally {
    ctx.busy = false;
  }
}

export async function mountView(root, { route, signal }) {
  const viewer = requireBostonUser(route.viewer);
  const unsubscribe = subscribe(() => {
    try {
      requireBostonUser(viewer);
    } catch {
      root.replaceChildren();
      location.replace('#home');
    }
  });
  signal.addEventListener('abort', unsubscribe, { once: true });
  const store = await trackerStore(viewer, signal);
  signal.throwIfAborted();
  const ctx = { root, store, ui: initial(), busy: false };
  root.className = 'bt';
  root.innerHTML = locked(store.existing);
  root.onclick = event => click(ctx, event.target);
  root.onchange = event => change(ctx, event.target);
  root.oninput = event => typing(ctx, event.target);
  root.onsubmit = event => {
    event.preventDefault();
    submit(ctx, event.target);
  };
}
