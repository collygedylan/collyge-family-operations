import { icon } from '../ui/icons.js';
import { portals, openService } from '../services/hub-portals.js';
import { mountDocs } from '../ui/hub-docs.js';
import { openInstaller } from '../ui/pwa-install-modal.js';
import { subscribe } from '../core/cfo-data-client.js';
import { canOpen, lockVault } from '../services/household-finance-store.js';
import { mountView as mountShopping } from './shopping-view.js';
import { mountView as mountAccess } from './user-access-view.js';
export { requestBanner } from './shopping-view.js';
import {
  familySession, watchFamily, mountView as mountLogin, leaveFamily, shoppingLists, todayBriefing, requestItem,
  familyAction, addMember
} from './family-hub-client.js';

export function householdLink(username) {
  return canOpen(username) ? '#hub?tab=household-finance' : null;
}

function watchHouseholdAccess(root, ctx) {
  const actor = ctx.state.username;
  const stop = subscribe(() => {
    if (ctx.state.username === actor && canOpen(actor)) return;
    lockVault();
    root.replaceChildren();
    location.replace('#home');
  }, true);
  ctx.signal.addEventListener('abort', stop, { once: true });
}

export function mountView(root, ctx) {
  const link = householdLink(ctx.state.username);
  if (link) watchHouseholdAccess(root, ctx);
  if (link && globalThis.location?.hash === link && familySession(ctx.state.username)?.rights.vault) {
    return import('./household-finance-view.js').then(module => module.mountView(root, ctx));
  }
  root.className = 'hub';
  const labels = { arvest: 'Bank sign-in', home: 'Home controls', amazon: 'Shop online', lowes: 'Home improvement', walmart: 'Groceries & more' };
  const cards = Object.entries(portals).map(([key, portal]) =>
    `<button data-portal="${key}" data-view><strong>${portal.title}</strong><span>${labels[key]} ${icon('external')}</span></button>`);
  cards.unshift(`<button data-invite data-view aria-haspopup="dialog" aria-controls="installer">
    <strong>Install / Share App</strong><span>Invite family with a QR code</span></button>`);
  if (link) {
    cards.push('<a href="#private-finance"><strong>Finance</strong><span>Admin PIN required</span></a>');
    cards.push(`<a data-household href="${link}"><strong>Household Finance &amp; Turnaround</strong><span>Encrypted household vault</span></a>`);
  }
  root.innerHTML = `<h2>Apps &amp; Home</h2><div class="hub-grid">${cards.join('')}</div>
    <div role="status"></div><section class="hub-panel"></section><section class="family-space"></section>`;
  root.querySelector('.hub-grid').onclick = event => {
    if (event.target.closest('[data-invite]')) return openInstaller();
    const button = event.target.closest('[data-portal]');
    if (!button) return;
    openService(button.dataset.portal).catch(error => { root.querySelector('[role=status]').textContent = error.message; });
  };
  mountDocs(root.querySelector('.hub-panel'), ctx);
  if (ctx.state.username && !ctx.state.preview) mountFamily(root.querySelector('.family-space'), ctx);
}

const style = `<style>
.family-space{display:grid;gap:1rem;margin:1rem 0}
.family-space article,.family-space details,.family-space dialog{background:#1c1619;color:#faf6f6;border:1px solid #49373d;border-radius:16px;padding:1rem;min-width:0}
.family-space .am{background:linear-gradient(115deg,#362126,#20191c);border-left:4px solid #ff9e79}
.family-space h2,.family-space h3{margin:0 0 .65rem}
.family-space .barrow,.family-space form{display:flex;flex-wrap:wrap;align-items:center;gap:.55rem}
.family-space .barrow{justify-content:space-between}
.family-space .summary{white-space:pre-line;line-height:1.55}
.family-space button{background:#34262b;color:#fff;border:1px solid #62414a;cursor:pointer}
.family-space :is(button[aria-pressed=true],button.primary){background:#b1243d;border-color:#e64563}
.family-space button:disabled{opacity:.55;cursor:default}
.family-space form{align-items:end}
.family-space summary{font-weight:700;cursor:pointer}
.family-space [data-panels] { display:grid;min-width:0;gap:1rem;grid-template-columns:minmax(0,1fr) }
.family-space .matrix { min-width:0 }
.family-space [data-task=request] label { min-width:0;flex:1 1 10rem }
.family-space [data-task=request] :is(input,select) { width:100%;min-width:0 }
.family-space dialog{width:min(94vw,26rem)}
.family-space dialog::backdrop{background:#000b}
.family-space dialog form{display:grid;gap:.9rem}
.family-space small{display:block}
</style>`;

function itemForm(approve) {
  return `<form data-task="request">
    <label>Item<input name="item_name" maxlength="160" placeholder="Milk" required></label>
    <label>Quantity or notes<input name="qty_notes" maxlength="400" placeholder="1 gallon"></label>
    ${approve ? '<label>Frequency<select name="category"><option value="one_off">One-off</option><option value="staple">Weekly</option></select></label>' : ''}
    <button class="primary">${approve ? 'Add item' : 'Ask Dylan or Clarissa to Approve'}</button></form>`;
}

function memberDialog() {
  return `<dialog aria-labelledby="family-add-title">
    <h2 id="family-add-title">Add Family Member</h2>
    <form data-task="add"><label>Name<input name="display_name" required maxlength="80"></label>
      <label>Email<input name="email" type="email" autocomplete="off" required></label>
      <label>Role<select name="role"><option value="kid">Kid</option><option value="admin">Admin</option></select></label>
      <small>Access requires a separate verified login.</small><p role="alert"></p>
      <div class="barrow"><button type="button" data-act="cancel">Cancel</button>
      <button class="primary">Add member</button></div></form></dialog>`;
}

function workspace(rights) {
  return `<article class="am"><div class="barrow"><h2>Morning Family Briefing</h2>
    ${rights.admin ? '<button data-act="refresh">Refresh Briefing</button>' : ''}</div>
    <p class="summary"></p></article>
    <article><h2>Shared Walmart &amp; Grocery List</h2>
    ${itemForm(rights.approve)}<div data-shopping></div>
    ${rights.approve ? '<button data-act="order" class="primary">Send Approved List to Muse (Walmart)</button>' : ''}
    </article>
    ${rights.manage ? `<details><summary>User &amp; Role Access</summary>
      <div class="hub-actions"><button data-act="member">Add Family Member</button></div>
      <div class="matrix"></div>${memberDialog()}</details>` : ''}
    <div class="barrow"><small data-sync></small><button data-act="leave">Disconnect family account</button></div>`;
}

function workspaceViews(content, ctx, scope) {
  if (!scope) return mountLogin(content, ctx);
  content.innerHTML = workspace(scope.rights);
  const options = { scope, signal: ctx.signal };
  const shopping = mountShopping(content.querySelector('[data-shopping]'), options);
  const matrix = content.querySelector('.matrix');
  const access = matrix && mountAccess(matrix, options);
  return () => {
    content.querySelector('.summary').textContent = todayBriefing(scope.tables.daily_briefings ?? []) ||
      'No briefing has been published for today.';
    content.querySelector('[data-sync]').textContent = scope.failure ||
      (scope.pending ? scope.pending + ' changes waiting to sync' : 'Connected as ' + scope.person.display_name);
    shopping();
    access?.();
    const send = content.querySelector('[data-act=order]');
    if (!send) return;
    const lists = shoppingLists(scope.tables.shopping_items ?? []);
    send.disabled = !(lists.staple.length + lists.one_off.length) || Boolean(scope.pending);
  };
}

function panels(host, ctx) {
  let mode, previous, redraw;
  const content = host.querySelector('[data-panels]');
  function paint() {
    const scope = familySession(ctx.state.username);
    const next = JSON.stringify(scope?.rights ?? null);
    if (mode !== next || scope !== previous) redraw = workspaceViews(content, ctx, scope);
    mode = next;
    previous = scope;
    const link = host.parentElement.querySelector('[data-household]');
    if (link) {
      link.hidden = !scope?.rights.vault;
      link.style.display = link.hidden ? 'none' : '';
    }
    if (scope) redraw();
  }
  watchFamily(ctx.signal, paint);
  paint();
}

function commands(host, ctx) {
  const active = () => familySession(ctx.state.username);
  const modal = () => host.querySelector('dialog');
  return {
    leave: leaveFamily,
    request: fields => requestItem(active(), fields),
    refresh: () => familyAction(active(), 'daily-briefing'),
    order: () => familyAction(active(), 'trigger-muse-order'),
    member: () => modal().showModal(),
    cancel: () => modal().close(),
    add: async fields => {
      await addMember(active(), fields);
      if (!ctx.signal.aborted) modal().close();
    }
  };
}

function mountFamily(host, ctx) {
  host.innerHTML = style + '<p role="status" aria-live="polite"></p><div data-panels></div>';
  panels(host, ctx);
  const actions = commands(host, ctx);
  let busy = false;
  async function dispatch(task, data, form) {
    if (busy || !Object.hasOwn(actions, task)) return;
    const status = host.querySelector('dialog[open] [role=alert]') ?? host.querySelector('[role=status]');
    busy = true;
    host.setAttribute('aria-busy', 'true');
    status.textContent = '';
    try {
      await actions[task](data);
      form?.reset();
      if (task === 'order') status.textContent = 'Muse accepted the approved list for preparation.';
    } catch (error) {
      if (ctx.signal.aborted) return;
      status.textContent = error.code || error instanceof TypeError
        ? 'Change not confirmed. Check the connection and account permissions.' : error.message;
    } finally {
      host.removeAttribute('aria-busy');
      busy = false;
    }
  }
  host.onsubmit = event => {
    event.preventDefault();
    dispatch(event.target.dataset.task, Object.fromEntries(new FormData(event.target)), event.target);
  };
  host.onclick = event => {
    const data = event.target.closest('button')?.dataset;
    if (data?.act) dispatch(data.act, data);
  };
}
