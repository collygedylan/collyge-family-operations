import { iconLabel } from '../ui/icons.js';
import { checkWatchdogHealth, observeHealth, watchdogSnapshot } from '../core/runtime-watchdog.js';
import * as client from '../core/cfo-data-client.js';
import { accountName, accounts, isManager, moduleAccess, requireManager, roleOf } from '../core/family-auth.js';
import { ownerResolver } from '../core/block-owner-resolver.js';
import { assignOwners, assignmentRows } from '../engine/canonical-farm-row.js';
import { mountView as mountAccess } from './user-role-access-panel.js';

const tabs = ['Assigned Blocks & SKUs', 'Company Directory', 'User & Role Access', 'Watchdog & Health'];
const style = `
.managers { display:grid; grid-template-columns:minmax(0,1fr); gap:10px; color:#f7eff2 }
.managers .mg-tabs { display:flex; gap:4px; background:#09090bc9; border:1px solid #ffffff12; padding:4px; border-radius:14px }
.managers button { min-height:36px; font-size:12px; line-height:1.25; padding:6px 8px; overflow-wrap:anywhere }
.managers .mg-tabs button { flex:1; background:transparent; border-color:transparent; border-radius:10px }
.managers .mg-tabs [aria-pressed=true] { background:linear-gradient(130deg,#751629,#400b17); border-color:#ad3047; color:#fff4f5 }
.managers :is(input,select) { min-width:0; font-size:16px; margin:0; height:38px; min-height:0; padding:6px 8px }
.managers .mg-shell { max-height:calc(100vh - 190px); overflow:hidden; display:flex; flex-direction:column;
  border:1px solid #ffffff1c; border-radius:15px; background:#110e13 }
.managers .mg-toolbar { flex:none; display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:7px; padding:10px;
  background:linear-gradient(120deg,#26090d,#141016); border-bottom:1px solid #4d2731 }
.managers .mg-toolbar .mg-tabs { grid-column:1/-1 }
.managers .mg-scroll { min-height:0; overflow:auto; overscroll-behavior:contain; scrollbar-color:#793343 #120f13 }
.managers table { border-collapse:separate; border-spacing:0; width:100%; font-size:13px; line-height:1.35 }
.managers thead { position:sticky; top:0; z-index:5 }
.managers :is(td,th) { padding:9px; text-align:left; border-bottom:1px solid #ffffff10; background:#141116; color:#f6eef2 }
.managers thead th { font-size:11px; font-weight:700; color:#e7c5d1; background:#32151e }
.managers tr:has(.mg-check:checked) td { background:#33141e }
.managers .mg-check { display:block; width:20px; height:20px; accent-color:#dc284a; cursor:pointer }
.managers .mg-item { min-width:160px; overflow-wrap:anywhere }
.managers .mg-assign :is(td,th):nth-child(n+4) { min-width:120px }
.managers .mg-sku { display:none }
@supports(height:100dvh) {
  .managers .mg-shell { max-height:min(calc(100vh - 190px),calc(100dvh - 250px - env(safe-area-inset-bottom))) }
}
.managers .mg-item b { font-size:12px; color:#ff9bad }
.managers .mg-item small { display:block; color:#d9c9cf; font-size:12px }
.managers td select { width:118px; height:36px }
.managers .mg-status { padding:6px 10px; color:#e8c2cd; background:#21151d; font-size:12px; flex:none }
.managers .mg-matrix :is(th,td):first-child { position:sticky; left:0; z-index:2; background:#25171f; box-shadow:2px 0 4px #0004 }
.managers .mg-matrix thead th:first-child { z-index:6; background:#401823 }
.managers .mg-matrix :is(th,td):not(:first-child) { min-width:104px; text-align:center; max-width:140px; overflow-wrap:anywhere }
.managers .mg-matrix th:first-child { min-width:126px; max-width:155px; overflow-wrap:anywhere }
.managers .mg-matrix button { min-width:50px; font-weight:750; border-radius:10px; color:#ffb2bf; background:#401722 }
.managers .mg-matrix button { margin-top:7px; width:100% }
.managers .mg-matrix select { width:124px; font-size:13px; font-weight:650 }
@media(max-width:620px) {
  .managers > .mg-tabs { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)) }
  .managers .mg-assign :is(td,th):nth-child(n+4) { display:none }
  .managers .mg-sku { display:block; font-size:10px; color:#bdadb6; margin-top:3px }
  .managers .mg-assign :is(td,th):first-child { width:32px }
  .managers .mg-assign :is(td,th):nth-child(3) { width:120px }
}
@media(max-width:440px) {
  .managers .mg-tabs button { font-size:11px; padding:5px 3px }
  .managers :is(td,th) { padding:7px 5px }
  .managers .mg-toolbar { padding:7px }
  .managers .mg-item { min-width:125px }
  .managers td select { width:105px }
}
@media(max-height:500px) {
  .managers .mg-shell { max-height:calc(100vh - 70px) }
  .managers .mg-toolbar { grid-template-columns:repeat(4,minmax(0,1fr)) }
  .managers .mg-toolbar .mg-tabs { grid-column:span 2 }
}`;

function owners(label) {
  const select = document.createElement('select');
  select.setAttribute('aria-label', label);
  for (const user of accounts) select.add(new Option(user.display_name.split(' ')[0], user.username));
  return select;
}

function checkbox(label) {
  const input = document.createElement('input');
  input.className = 'mg-check';
  input.type = 'checkbox';
  input.setAttribute('aria-label', label);
  return input;
}

function makeRow(view, item) {
  const tr = view.body.insertRow();
  const check = checkbox('Select ' + item.name + ' · ' + item.blockCode);
  tr.insertCell().append(check);
  const name = tr.insertCell();
  name.className = 'mg-item';
  name.innerHTML = '<b></b><small></small>';
  name.firstChild.textContent = item.blockCode;
  name.lastChild.textContent = item.name;
  const sku = document.createElement('span');
  sku.className = 'mg-sku';
  sku.textContent = item.itemCode || 'Block default';
  name.append(sku);
  const select = owners('Default Owner · ' + item.name + ' · ' + item.blockCode);
  tr.insertCell().append(select);
  tr.insertCell().textContent = item.itemCode || 'Block default';
  tr.insertCell().textContent = item.category;
  check.onchange = () => summarize(view);
  select.onchange = () => {
    const rows = check.checked ? selected(view) : [item.id];
    apply(view, rows, select.value);
  };
  return { tr, check, select, item };
}

const selected = view => view.lines.filter(row => row.check.checked).map(row => row.item.id);
const filtered = view => view.lines.filter(row => !row.tr.hidden);

function summarize(view) {
  const count = selected(view).length;
  const visible = filtered(view);
  const checked = visible.filter(row => row.check.checked).length;
  view.all.checked = checked > 0 && checked === visible.length;
  view.all.indeterminate = checked > 0 && checked < visible.length;
  view.bulk.textContent = 'Assign Selected (' + count + ')';
  view.bulk.disabled = count === 0;
  view.filtered.textContent = 'Assign All Filtered (' + visible.length + ')';
  view.filtered.disabled = !visible.length;
}

function filter(view) {
  const text = view.search.value.toLowerCase().trim();
  for (const { item, tr, select } of view.lines) {
    const data = [item.blockCode, item.name, item.itemCode, item.category, select.value].join(' ');
    tr.hidden = !data.toLowerCase().includes(text);
  }
  summarize(view);
}

function syncOwners(view) {
  const owner = ownerResolver(client.getSnapshot());
  for (const { item, select } of view.lines) {
    const user = owner(item.itemCode, item.blockCode);
    select.value = user.ownerUsername;
    select.title = user.label;
  }
  filter(view);
}

function apply(view, ids, username) {
  try {
    assignOwners(view.ctx.state, client, ids, username);
    view.status.textContent = 'Assigned ' + ids.length + ' to ' + username.split('_')[0] + ' · Saved on device';
  } catch (error) {
    syncOwners(view);
    view.status.textContent = error.message;
  }
}

function assignments(panel, ctx) {
  panel.innerHTML = `<div class="mg-toolbar">
    <input type="search" aria-label="Filter blocks and SKUs" placeholder="Filter blocks, crops…">
    <button data-selected></button><button data-filtered></button>
    </div><div class="mg-status" role="status">Check rows, then change any checked owner or use the toolbar.</div>
    <div class="mg-scroll"><table class="mg-assign" aria-label="Assigned Blocks and SKUs">
    <thead><tr><th></th><th>Block / Product</th><th>Default Owner</th><th>Item / SKU</th><th>Group</th></tr></thead>
    <tbody></tbody></table></div>`;
  const find = selector => panel.querySelector(selector);
  const owner = owners('Bulk owner');
  const all = checkbox('Select all filtered rows');
  const view = { ctx, all, body: find('tbody'), status: find('[role=status]'), bulk: find('[data-selected]'),
    filtered: find('[data-filtered]'), search: find('[type=search]') };
  find('th').append(all);
  view.search.after(owner);
  view.lines = assignmentRows(client.getSnapshot()).map(item => makeRow(view, item));
  view.search.oninput = () => filter(view);
  all.onchange = () => {
    for (const line of filtered(view)) line.check.checked = all.checked;
    summarize(view);
  };
  view.bulk.onclick = () => apply(view, selected(view), owner.value);
  view.filtered.onclick = () => apply(view, filtered(view).map(row => row.item.id), owner.value);
  return () => syncOwners(view);
}

function directory(panel) {
  panel.innerHTML = `<div class="mg-scroll"><table aria-label="Company Directory">
    <thead><tr><th>Family member</th><th>Role</th><th>Assigned</th></tr></thead><tbody></tbody></table></div>`;
  const body = panel.querySelector('tbody');
  return () => {
    const tables = client.getSnapshot();
    const owner = ownerResolver(tables);
    const assigned = assignmentRows(tables).map(item => owner(item.itemCode, item.blockCode).ownerUsername);
    body.replaceChildren();
    for (const user of accounts) {
      const tr = body.insertRow();
      const cell = tr.insertCell();
      cell.className = 'mg-item';
      cell.innerHTML = '<b></b><small></small>';
      cell.firstChild.textContent = user.display_name;
      cell.lastChild.textContent = accountName(user.username);
      tr.insertCell().textContent = roleOf(user.username);
      tr.insertCell().textContent = assigned.filter(name => name === user.username).length;
    }
  };
}

function healthPanel(panel) {
  panel.innerHTML = `<div class="mg-toolbar">
    <strong data-health role="status"></strong><button type="button">Check backend</button>
    </div><div class="mg-status">This session only · Recovered events and cancellations do not block release.
    Three repeated RPC failures block until recovery.</div>
    <div class="mg-scroll"><table aria-label="Watchdog incidents"><thead><tr>
    <th>Last seen</th><th>Incident / screen</th><th>Hits</th><th>Status</th></tr></thead><tbody></tbody></table></div>`;
  const button = panel.querySelector('button');
  const status = panel.querySelector('[data-health]');
  const body = panel.querySelector('tbody');
  button.onclick = checkWatchdogHealth;
  return () => {
    const { blocking, incidents, health, canCheck } = watchdogSnapshot();
    iconLabel(status, blocking ? 'alert' : 'gauge', blocking + ' blocking · ' + health);
    button.disabled = !canCheck;
    body.replaceChildren();
    if (!incidents.length) {
      const cell = body.insertRow().insertCell();
      cell.colSpan = 4;
      cell.textContent = 'No incidents recorded';
    }
    for (const item of incidents) {
      const row = body.insertRow();
      row.insertCell().textContent = new Date(item.at).toLocaleTimeString();
      row.insertCell().textContent = item.kind + ' · ' + item.route;
      row.insertCell().textContent = item.count;
      row.insertCell().textContent = item.resolved ? 'Resolved' : 'Open';
    }
  };
}

export function mountView(container, ctx) {
  requireManager(ctx.state);
  const root = document.createElement('section');
  root.className = 'managers';
  root.innerHTML = `<style>${style}</style><div class="mg-tabs" aria-label="Management sections"></div><section class="mg-shell"></section>`;
  const panel = root.querySelector('.mg-shell');
  const bar = root.querySelector('.mg-tabs');
  const actor = ctx.state.username;
  let update;
  const refresh = () => {
    if (ctx.signal.aborted) return;
    if (!isManager(ctx.state.username) || ctx.state.username !== actor || !client.getSnapshot()) {
      root.remove();
      return;
    }
    try {
      update?.();
    } catch (error) {
      panel.textContent = error.message;
    }
  };
  tabs.forEach((name, index) => {
    if (index === 2 && moduleAccess(actor, 'user_role_access') === 'HIDDEN') return;
    const button = document.createElement('button');
    iconLabel(button, ['list', 'comms', 'lock', 'vault'][index], name);
    button.onclick = () => {
      for (const tab of bar.children) tab.setAttribute('aria-pressed', String(tab === button));
      update = [assignments, directory, mountAccess, healthPanel][index](panel, ctx);
      refresh();
    };
    bar.append(button);
  });
  container.replaceChildren(root);
  bar.firstChild.click();
  observeHealth(() => {
    if (panel.querySelector('[data-health]')) refresh();
  }, ctx.signal);
  ctx.signal.addEventListener('abort', client.subscribe(refresh), { once: true });
}
