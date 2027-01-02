import { iconLabel, chromeLabel } from '../ui/icons.js';
import { familySession, watchFamily } from '../services/family-session.js';
import { mountView as mountShopping } from './shopping-view.js';
import { canAccess } from '../core/family-auth.js';
import { subscribe } from '../core/cfo-data-client.js';
import { rowMetrics } from './drive-av-view.js';
import { farmKey } from '../engine/canonical-farm-row.js';
import { today } from '../engine/inventory-par-engine.js';
import { completeTag, createQueItem, planPill, refreshQue, recordQueDone, replaceSource } from '../engine/que-lifecycle-engine.js';
import { mountView as openDetail } from './item-detail-keypad-sheet.js';

const tabs = { REQUEST: 'REQUEST', HOLD: 'HOLD TAGS', HISTORY: 'Completed History' };
const reasons = {
  REQUEST: ['Field photo', 'Block pull', 'Soil pH check', 'Stand order', 'Field check'],
  HOLD: ['Manual hold', 'Urgent stand pull', 'Frost hold', 'Heat hold', 'Freeze / shear conflict', 'Soil pH check']
};

const style = `
.que { display:grid; grid-template-columns:minmax(0,1fr); gap:12px; }
.que .q-line { display:flex; align-items:center; gap:6px; flex-wrap:wrap; }
.que .q-family:not([hidden]) { padding:1rem;min-width:0;border:1px solid var(--cfo-border);border-radius:18px;
  backdrop-filter:var(--cfo-blur);background:var(--cfo-surface-1) }
.que .q-family h2 { margin:0;font-size:1.05rem }
.que .q-events { display:flex;gap:.6rem;overflow:auto }
.que .q-event { flex:0 0 min(16rem,100%);border:1px solid var(--cfo-border-subtle);border-radius:14px;
  padding:.75rem;background:var(--cfo-surface-2);overflow-wrap:anywhere;display:grid;gap:.4rem }
.que .q-event .q-date { margin:0;justify-self:start }
.que .q-tabs { display:grid; grid-template-columns:1fr 1fr 1.3fr; gap:4px; background:#09090ba8; padding:4px; border-radius:15px; }
.que .q-tabs button { border-radius:11px; padding:5px 2px; line-height:1.25; flex-direction:column; }
.que .q-tabs b { font-size:17px; font-variant-numeric:tabular-nums; }
.que button { font-size:12px; min-height:36px; gap:4px; padding:5px 10px; }
.que button[aria-pressed=true] { background:#671827; color:#fff1f5; border-color:#bc394e; }
.que .q-tools button:last-child { margin-left:auto; }
.que .op-list { align-items:start; }
.que .cfo-op-card { padding:12px; gap:9px; overflow-wrap:anywhere; font-size:13px; }
.que .q-line strong { color:var(--rose); font-size:12px; }
.que .q-date { margin-left:auto; border-radius:10px; padding:4px 8px; font-size:12px; line-height:1.4; font-weight:750;
  color:#fff; text-shadow:0 1px 2px #000b; }
.que .q-name { font-size:16px; line-height:1.25; }
.que .q-muted { font-size:12px; line-height:1.5; color:#c5bac3; }
.que .q-note { border-left:2px solid #bc394e; padding-left:8px; }
.que [role=status] { color:#ffc0cb; font-size:13px; }
.que [role=status]:empty { display:none; }
.que .cfo-six-metrics { background:#ffffff06; padding:7px 0; border-radius:10px; }
.que dt { min-height:26px; display:grid; align-items:center; line-height:1.2; }
.que .q-actions > * { flex:auto; text-align:center; }
.que .q-swap { width:100%; color:#ffc0cb; }
.que .q-form { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:12px; }
.que .q-form label { display:grid; gap:4px; margin:0; font-size:12px; color:#efdae1; }
.que .q-form :is(input,select) { margin:0; width:100%; min-width:0; font-size:16px; min-height:40px; padding:6px; }
.que .q-wide { grid-column:1/-1; }
.que .q-form h2 { margin:0; font-size:19px; }
.que .q-form button { min-height:42px; }
.que .drive-photos { display:flex; gap:6px; overflow:auto; }
.que .drive-photos a { color:#82efbb; font-size:10px; white-space:nowrap; }
.que .drive-photos img { width:48px; height:40px; object-fit:cover; display:block; }
@media (max-width:450px) {
  .que .cfo-six-metrics { grid-template-columns:repeat(3,minmax(0,1fr)); row-gap:6px; }
  .que dt { min-height:16px; }
  .que .q-tabs button { font-size:11px; }
  .que .q-tools button { font-size:11px; padding:6px; }
}`;

function node(tag, text, className) {
  const el = document.createElement(tag);
  if (text != null) el.textContent = text;
  if (className) el.className = className;
  return el;
}

function action(label, handler, className) {
  const button = node('button', label, className);
  button.type = 'button';
  button.onclick = handler;
  return button;
}

function command(view, run) {
  view.notice.textContent = '';
  try {
    run();
  } catch (error) {
    view.notice.textContent = error.message;
  }
}

function createDialog() {
  const dialog = node('dialog', null, 'cfo-glass-dialog');
  dialog.innerHTML = `<form class="q-form">
    <h2 class="q-wide"></h2>
    <label class="q-wide">Block / Wood Shop SKU<select name="source" required></select></label>
    <label>Requester<select name="requester" required></select></label>
    <label>Assign to<select name="assigned"></select></label>
    <label class="q-wide">Work type<select name="reason"></select></label>
    <label>Plan Start<input name="planStart" type="date" required></label>
    <label>Quantity<input name="request_qty" type="number" inputmode="numeric" min="1" value="1" required></label>
    <label>Desired spec<input name="desiredSpec" value="N/A" maxlength="100"></label>
    <label>Customer / Stand Order<input name="order" value="N/A" maxlength="100"></label>
    <label class="q-wide">Instructions<input name="notes" maxlength="320"></label>
    <div role="status" class="q-wide"></div>
    <button type="button">Cancel</button><button class="cfo-btn-primary">Create</button></form>`;
  dialog.querySelector('button').onclick = () => dialog.close();
  return dialog;
}

function openForm(view) {
  const { dialog, tab, board, ctx } = view;
  const form = dialog.querySelector('form');
  const fields = form.elements;
  form.reset();
  const users = () => board.users.map(u => new Option(u.display_name, u.username));
  const options = board.rows.map(row => {
    const label = [row.blockCode, row.lotCode, row.name, row.itemCode].filter(Boolean).join(' · ');
    return new Option(label, farmKey(row));
  });
  fields.source.replaceChildren(...options);
  fields.requester.replaceChildren(...users());
  fields.requester.value = ctx.state.username;
  fields.assigned.replaceChildren(new Option('Block owner', ''), ...users());
  fields.reason.replaceChildren(...reasons[tab].map(label => new Option(label, label)));
  fields.planStart.value = today();
  form.querySelector('h2').textContent = tab === 'HOLD' ? 'Add Hold Tag' : 'Create Request';
  const status = form.querySelector('[role=status]');
  status.textContent = '';
  form.onsubmit = event => {
    event.preventDefault();
    try {
      const input = Object.fromEntries(new FormData(form));
      createQueItem({ ...input, kind: tab }, ctx.state);
      dialog.close();
      const owner = board.rows.find(row => farmKey(row) === input.source)?.ownerUsername;
      const elsewhere = !view.all && (input.assigned || owner) !== ctx.state.username;
      view.notice.textContent = elsewhere ? 'Added to Que · Select All Family to see it.' : 'Added to Que';
    } catch (error) {
      status.textContent = error.message;
    }
  };
  dialog.showModal();
}

function detail(view, item) {
  const { ctx, root } = view;
  const onMarkDone = row => recordQueDone(item.id, row, ctx.state);
  openDetail(root, { ...ctx, row: item.row, onMarkDone });
}

function metrics(item) {
  const { row, supply } = item;
  if (row) return rowMetrics(row);
  const strip = node('dl', null, 'cfo-six-metrics');
  const entries = [
    ['Par', supply.min_par_qty], ['On hand', supply.on_hand_qty], ['Net', supply.net],
    ['Allocated', supply.allocated_21d_qty || 0], ['Reorder', supply.orderQty], ['Unit', supply.unit]
  ];
  for (const [name, value] of entries) {
    const tile = node('div');
    tile.append(node('dt', name), node('dd', value ?? '—'));
    strip.append(tile);
  }
  return strip;
}

function buttons(view, item) {
  const group = node('div', null, 'q-line q-actions');
  if (item.row) group.append(action('Item Detail →', () => command(view, () => detail(view, item))));
  else {
    const link = node('a', item.supply ? 'Container Par →' : 'Schedule →');
    link.href = item.supply ? '#inventory' : '#schedule';
    group.append(link);
  }
  const state = view.ctx.state;
  if (item.kind === 'HOLD' && !state.preview && canAccess(state.username, 'mark_done')) {
    group.append(action('Complete Tag', () => command(view, () => completeTag(item.id, state)), 'cfo-btn-primary'));
  }
  if (item.replacement && !state.preview && canAccess(state.username, 'create_request')) {
    const label = 'Pull From ' + item.replacement.blockCode + ' Instead';
    const swap = () => replaceSource(item.id, farmKey(item.replacement), state);
    group.append(iconLabel(action('', () => command(view, swap), 'q-swap'), 'refresh', label));
  }
  return group;
}

function card(view, item) {
  const { row, supply, planStart } = item;
  const article = node('article', null, 'cfo-op-card');
  const head = node('div', null, 'q-line');
  const pill = planPill(planStart);
  const date = node('time', 'Plan Start · ' + pill.label, 'q-date');
  date.dateTime = planStart;
  date.style.backgroundColor = pill.color;
  const code = row?.blockCode ?? supply?.id ?? item.source?.split('|')[1] ?? 'Schedule';
  head.append(node('strong', code), date);
  const name = [row?.name ?? supply?.name, row?.lotCode].filter(Boolean).join(' · ');
  const title = [item.supply ? chromeLabel(item.reason) : item.reason, name].filter(Boolean).join(' · ');
  const by = user => view.board.users.find(u => u.username === user)?.display_name ?? user;
  const people = [by(item.requester) || 'Operations', by(item.assigned)].join(' → ');
  article.append(head, node('b', title, 'q-name'), node('span', people, 'q-muted'));
  if (item.request_qty) {
    const text = 'Qty ' + item.request_qty + ' · Desired ' + item.desiredSpec + ' · Order ' + item.order;
    article.append(node('span', text, 'q-muted'));
  }
  if (item.original) article.append(node('span', 'Original block · ' + item.original.split('|')[1], 'q-muted'));
  if (item.notes) article.append(node('div', item.notes, 'q-note'));
  if (row || supply) article.append(metrics(item));
  if (row?.spec) article.append(node('span', 'Current spec · ' + row.spec, 'q-muted'));
  if (row?.avNote) article.append(node('span', 'Field note · ' + row.avNote, 'q-muted'));
  if (item.completedAt) article.append(iconLabel(node('b'), 'check', by(item.completedBy) + ' · ' + item.completedAt.slice(0, 10)));
  else if (item.receipt) article.append(node('span', 'MARK DONE · Awaiting Sheets confirmation'));
  else article.append(buttons(view, item));
  return article;
}

function render(view) {
  const { board, ctx, tab, all, tools, bar, list } = view;
  const groups = { REQUEST: [], HOLD: [], HISTORY: [] };
  for (const item of board.cards) {
    if (!all && item.assigned !== ctx.state.username) continue;
    groups[item.completedAt ? 'HISTORY' : item.kind].push(item);
  }
  bar.replaceChildren();
  for (const [id, label] of Object.entries(tabs)) {
    const button = action(label, () => {
      view.tab = id;
      render(view);
    });
    button.prepend(node('b', groups[id].length));
    button.setAttribute('aria-pressed', String(id === tab));
    bar.append(button);
  }
  const mine = action('My Blocks', () => filter(view, false));
  const family = action('All Family', () => filter(view, true));
  mine.setAttribute('aria-pressed', String(!all));
  family.setAttribute('aria-pressed', String(all));
  tools.replaceChildren(mine, family);
  if (tab !== 'HISTORY' && !ctx.state.preview && canAccess(ctx.state.username, 'create_request')) {
    const label = tab === 'REQUEST' ? '+ CREATE REQUEST' : '+ HOLD TAG';
    tools.append(action(label, () => openForm(view), 'cfo-btn-primary'));
  }
  const visible = groups[tab];
  if (tab === 'HISTORY') visible.sort((a, b) => b.completedAt.localeCompare(a.completedAt));
  else visible.sort((a, b) => a.planStart.localeCompare(b.planStart));
  list.replaceChildren(...visible.map(item => card(view, item)));
  if (!visible.length) list.append(node('p', 'No items for this filter.', 'q-muted'));
}

function filter(view, all) {
  view.all = all;
  view.notice.textContent = '';
  render(view);
}

const central = { timeZone: 'America/Chicago' };
const localDay = new Intl.DateTimeFormat('sv-SE', central);
const localTime = new Intl.DateTimeFormat('en-US', { ...central, timeStyle: 'short' });

export function eventPill(starts) {
  if (!starts) return;
  const instant = new Date(starts);
  if (!Number.isFinite(+instant)) return;
  const day = /^\d{4}-\d{2}-\d{2}$/.test(starts) ? starts : localDay.format(instant);
  if (starts === day && instant.toISOString().slice(0, 10) !== day) return;
  const { color, label } = planPill(day);
  return { color, label: starts === day ? label : label + ' · ' + localTime.format(instant) };
}

function events(host, rows) {
  const cards = node('div', null, 'q-events');
  host.replaceChildren();
  for (const event of rows) {
    const pill = eventPill(event.starts_at);
    if (!pill) continue;
    const date = node('time', pill.label, 'q-date');
    date.dateTime = event.starts_at;
    date.style.backgroundColor = pill.color;
    const card = node('article', null, 'q-event');
    card.append(date, node('strong', event.title));
    if (event.notes) card.append(node('span', event.notes, 'q-muted'));
    cards.append(card);
  }
  if (cards.childElementCount) host.append(node('h3', 'Family Events'), cards);
}

function mountFamilyQue(host, ctx) {
  let previous, approve, redraw;
  function update() {
    const scope = familySession(ctx.state.username);
    host.hidden = !scope?.rights.active;
    if (host.hidden) {
      previous = undefined;
      redraw = undefined;
      return host.replaceChildren();
    }
    if (previous !== scope || approve !== scope.rights.approve) {
      const board = node('div');
      host.replaceChildren(node('h2', 'Family Que · Shared Walmart List'), board, node('div'));
      redraw = mountShopping(board, { scope, signal: ctx.signal });
      previous = scope;
      approve = scope.rights.approve;
    } else redraw();
    events(host.lastElementChild, scope.tables.family_events ?? []);
  }
  watchFamily(ctx.signal, update);
  update();
}

export function mountView(container, ctx) {
  const root = node('section', null, 'que');
  const bar = node('div', null, 'q-tabs');
  const tools = node('div', null, 'q-line q-tools');
  const notice = node('div');
  notice.setAttribute('role', 'status');
  const list = node('div', null, 'op-list');
  const dialog = createDialog();
  const family = node('section', null, 'q-family');
  family.hidden = true;
  root.append(node('style', style), family, bar, tools, notice, list, dialog);
  if (ctx.state.username && !ctx.state.preview) mountFamilyQue(family, ctx);
  container.replaceChildren(root);
  const view = { root, bar, tools, ctx, notice, list, dialog, tab: 'REQUEST', all: false };
  const refresh = () => {
    if (ctx.signal.aborted) return;
    try {
      view.board = refreshQue(ctx.state);
      render(view);
    } catch (error) {
      list.replaceChildren();
      tools.replaceChildren();
      bar.replaceChildren();
      notice.textContent = error.message;
    }
  };
  let frame;
  const unsubscribe = subscribe(() => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(refresh);
  });
  ctx.signal.addEventListener('abort', () => {
    cancelAnimationFrame(frame);
    unsubscribe();
  }, { once: true });
  refresh();
}
