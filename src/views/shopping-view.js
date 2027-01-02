import { icon } from '../ui/icons.js';
import { shoppingLists, decideItems } from '../services/family-commands.js';
import { escapeHtml as h } from '../ui/stockroom-icons.js';

const actions = { approved: 'Approve Selected', denied: 'Deny Selected', purchased: 'Mark Purchased' };
const tabs = { one_off: 'One-Offs This Trip', staple: 'Weekly Staples' };
const style = `<style>
.shop-board { min-width:0;color:var(--cfo-text);margin:.8rem 0;font-variant-numeric:tabular-nums }
.shop-board .shop-tools { display:grid;gap:.4rem;padding:.35rem 0 .65rem }
.shop-board .shop-group { display:flex;gap:.35rem;align-items:stretch }
.shop-board button { cursor:pointer;border-radius:12px;min-height:44px;padding:.45rem .6rem;font-size:.84rem;
  color:var(--cfo-text);background:var(--cfo-surface-2);border:1px solid var(--cfo-cta-edge);line-height:1.25 }
.shop-board .shop-group button { flex:1;min-width:0 }
.shop-board button:disabled { cursor:default;opacity:.6 }
.shop-board button[aria-pressed=true],.shop-board button[data-decision=purchased]:enabled {
  background:var(--cfo-primary);color:var(--cfo-text) }
.shop-board button[data-decision=approved]:enabled { background:#064e3b;color:#a7f3d0;border-color:#10b98177 }
.shop-board button[data-decision=denied]:enabled { background:#52151f;color:#fecaca;border-color:#dc262699 }
.shop-board .shop-scroll { max-height:min(48dvh,32rem);overflow:auto;scroll-padding:.5rem;scrollbar-gutter:stable }
.shop-board h3 { font-size:.96rem;margin:.4rem 0 }
.shop-board ul { padding:0;margin:0;list-style:none }
.shop-board li { display:flex;align-items:center;flex-wrap:wrap;gap:.5rem;
  padding:.6rem .25rem;border-bottom:1px solid var(--cfo-border-subtle) }
.shop-board li:has(:checked) { background:#b91c1c16 }
.shop-board .shop-title { flex:1 1 9rem;overflow-wrap:anywhere;font-size:.98rem }
.shop-board small { display:block;color:var(--cfo-secondary);font-size:.82rem }
.shop-board li .shop-select { flex:0 0 44px;display:grid;place-items:center;width:44px;min-height:44px;cursor:pointer;margin:0 }
.shop-board input[type=checkbox] { width:21px;height:21px;accent-color:var(--cfo-primary);margin:0 }
.shop-board .shop-state { display:inline-block;border-radius:99px;font-size:.68rem;font-weight:800;
  padding:.32rem .55rem;color:#6ee7b7;background:#10b98118;border:1px solid #10b98144 }
.shop-board .waiting { color:#fcd34d;background:#f59e0b12;border-color:#f59e0b55 }
.shop-board .shop-choices { display:flex;gap:.35rem;margin-left:auto }
.shop-board .shop-choices button { padding:.45rem;min-width:0 }
.shop-board .shop-note { min-height:1.1rem }
.shop-board [role=status] { color:var(--cfo-secondary);font-size:.86rem }
.shop-board p { color:var(--cfo-muted);font-size:.9rem }
@media (max-width:520px) {
  .shop-board .shop-group button { padding:.35rem .15rem;font-size:.76rem }
  .shop-board .shop-group [data-batch] { flex-direction:column;gap:.15rem }
  .shop-board .shop-choices { width:100%;padding-left:52px }
  .shop-board .shop-choices button { flex:1 }
}
</style>`;

function shoppingRow(row, approve, selected) {
  const pending = row.status === 'pending_approval';
  const id = h(row.id ?? '');
  const name = h(row.item_name);
  const check = approve ? `<label class="shop-select">
    <input type="checkbox" data-pick="${id}" aria-label="Select ${name}" ${selected.has(row.id) ? 'checked' : ''}></label>` : '';
  const choices = approve && pending ? `<div class="shop-choices">
    <button data-decision="approved" data-id="${id}">Approve</button>
    <button data-decision="denied" data-id="${id}">Deny</button></div>` : '';
  const badge = pending
    ? '<span class="shop-state waiting" title="Waiting for Parent Approval">' + icon('clock') + ' WAITING ON PARENT</span>'
    : '<span class="shop-state">' + icon('check') + ' APPROVED</span>';
  return `<li>${check}<div class="shop-title"><strong>${name}</strong>
    <small>${h(row.qty_notes ?? '')}</small>${badge}</div>${choices}</li>`;
}

export function requestBanner(rows, approve, selected = new Map()) {
  if (!rows.length) return '';
  const title = approve ? "Boston's Requests Needing Approval" : 'Pending requests';
  return `<section><h3>${title} (${rows.length})</h3>
    <ul>${rows.map(row => shoppingRow(row, approve, selected)).join('')}</ul></section>`;
}

export function selectedItems(selected, decision) {
  const prior = decision === 'purchased' ? 'approved' : 'pending_approval';
  return Array.from(selected).filter(([, status]) => status === prior).map(([id]) => id);
}

function controls(view) {
  const { host, busy, selected, tab } = view;
  for (const button of host.querySelectorAll('[data-list]')) {
    button.setAttribute('aria-pressed', String(button.dataset.list === tab));
    button.disabled = busy;
  }
  for (const button of host.querySelectorAll('[data-batch]')) {
    const key = button.dataset.decision;
    const n = selectedItems(selected, key).length;
    const symbol = { approved: 'check', denied: 'close', purchased: 'basket' }[key];
    button.innerHTML = icon(symbol) + ' ' + actions[key] + ' (' + n + ')';
    button.disabled = busy || !n;
  }
  for (const el of host.querySelectorAll('[data-pick],[data-id]')) el.disabled = busy;
}

function render(view) {
  const { scope, host, selected, tab } = view;
  if (scope.signal.aborted || !scope.rights.active) return host.replaceChildren();
  const approve = scope.rights.approve;
  const lists = shoppingLists(scope.tables.shopping_items ?? []);
  const rows = lists[tab];
  view.visible = new Map([...lists.pending, ...rows].map(row => [row.id, row.status]));
  for (const [id, prior] of selected) {
    if (!approve || view.visible.get(id) !== prior) selected.delete(id);
  }
  const scroll = host.querySelector('.shop-scroll');
  const focused = scroll.contains(document.activeElement) ? document.activeElement.dataset.pick : undefined;
  const approved = rows.length
    ? '<ul>' + rows.map(row => shoppingRow(row, approve, selected)).join('') + '</ul>'
    : '<p>No approved items in this list.</p>';
  scroll.innerHTML = requestBanner(lists.pending, approve, selected) +
    `<h3>${tabs[tab]} (${rows.length})</h3>${approved}`;
  controls(view);
  if (focused) {
    const pick = Array.from(scroll.querySelectorAll('[data-pick]')).find(box => box.dataset.pick === focused);
    pick?.focus({ preventScroll: true });
  }
}

async function decide(view, decision, id) {
  if (view.busy || !view.scope.rights.approve || view.signal.aborted) return;
  const ids = id ? [id] : selectedItems(view.selected, decision);
  if (!ids.length) return;
  const status = view.host.querySelector('[role=status]');
  view.busy = true;
  controls(view);
  status.textContent = 'Saving…';
  try {
    await decideItems(view.scope, ids, decision);
    for (const key of ids) view.selected.delete(key);
    status.textContent = ids.length + ' ' + (ids.length === 1 ? 'item ' : 'items ') + decision + '.';
  } catch {
    status.textContent = 'Could not confirm all changes. Check the current list before retrying.';
  } finally {
    view.busy = false;
    if (!view.signal.aborted && view.host.isConnected) render(view);
  }
}

export function mountView(host, ctx) {
  const view = { host, scope: ctx.scope, signal: ctx.signal, selected: new Map(), tab: 'one_off', busy: false };
  const bulk = Object.keys(actions).map(key => `<button data-batch data-decision="${key}"></button>`);
  const groups = Object.keys(tabs).map(key => `<button data-list="${key}">${tabs[key]}</button>`);
  host.classList.add('shop-board');
  host.innerHTML = style + `<div class="shop-tools"><div class="shop-group">${groups.join('')}</div>
    ${ctx.scope.rights.approve ? '<div class="shop-group">' + bulk.join('') + '</div>' : ''}
    <div class="shop-note"><div role="status"></div></div></div><div class="shop-scroll" tabindex="0" role="region" aria-label="Shopping items"></div>`;
  host.onchange = event => {
    const id = event.target.dataset.pick;
    if (view.busy || !view.visible.has(id)) return;
    if (event.target.checked) view.selected.set(id, view.visible.get(id));
    else view.selected.delete(id);
    controls(view);
  };
  host.onclick = event => {
    const data = event.target.closest('button')?.dataset;
    if (data?.decision) return decide(view, data.decision, data.id);
    if (!data?.list || view.busy) return;
    view.tab = data.list;
    render(view);
    host.querySelector('.shop-scroll').scrollTop = 0;
  };
  const refresh = () => {
    const rows = ctx.scope.tables.shopping_items;
    if (rows === view.rows && view.visible) return;
    view.rows = rows;
    render(view);
  };
  refresh();
  return refresh;
}
