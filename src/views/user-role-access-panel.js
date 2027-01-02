import { familySession, watchFamily } from '../services/family-session.js';
import { mountView as mountMatrix } from './user-access-view.js';
import * as client from '../core/cfo-data-client.js';
import { canAccess, isManager, moduleAccess, requireManager } from '../core/family-auth.js';
import { openConfirmModal } from '../ui/cfo-custom-controls.js';
import { fixedAccess, levels, roles, resolveAccess, loadAccess, saveAccess, resetPassword } from '../core/access-matrix.js';
import { listCanonicalFarmRows } from '../engine/canonical-farm-row.js';
import { resolveZone } from '../core/zone-code-registry.js';

function mapOwners(host, route) {
  const details = document.createElement('details');
  const heading = document.createElement('summary');
  const list = document.createElement('div');
  list.style.cssText = 'max-height:175px;overflow:auto;font-size:13px;line-height:1.8';
  details.append(heading, list);
  host.append(details);
  const target = route.zoneCode && resolveZone(route.zoneCode)?.areas;
  return () => {
    const rows = listCanonicalFarmRows(client.getSnapshot());
    const matches = rows.filter(row => !target || target.some(area => resolveZone(row.blockCode)?.areas.includes(area)));
    heading.textContent = 'Block evaluators · ' + matches.length;
    const lines = matches.map(row => {
      const line = document.createElement('div');
      const badge = document.createElement('span');
      badge.className = 'cfo-pill';
      badge.textContent = row.evalOwner.label;
      line.append(row.blockCode + ' · ' + row.name + ' ', badge);
      return line;
    });
    list.replaceChildren(...lines);
  };
}

const actionSelectors = {
  export_pirate_ship: '[data-export]',
  approve_farm_photos: '[data-review]',
  upload_photos: 'input[type=file],[data-upload],.item-sheet [data-photo],.item-sheet [data-retry]',
  edit_any_row: '.zone-sheet [data-save]',
  create_request: '.q-tools .cfo-btn-primary,.guard-list button',
  mark_done: '[data-action=done],.q-actions .cfo-btn-primary'
};

function restrictedSelectors(actor) {
  const hidden = [];
  for (const [key, selectors] of Object.entries(actionSelectors)) {
    if (!canAccess(actor, key)) hidden.push(selectors);
  }
  return hidden.join(',');
}

function guardActions(host, ctx) {
  const { signal, state } = ctx;
  const style = document.createElement('style');
  host.append(style);
  const check = event => {
    const blocked = Object.entries(actionSelectors).find(([, selectors]) => event.target.closest(selectors));
    if (!blocked || canAccess(state.username, blocked[0])) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    host.querySelector('[data-denial]').textContent = 'Access denied · ' + blocked[0].replaceAll('_', ' ');
  };
  for (const type of ['click', 'pointerdown', 'change']) host.addEventListener(type, check, { capture: true, signal });
  return () => {
    const hidden = restrictedSelectors(state.username);
    style.textContent = hidden ? '#workspace :is(' + hidden + '){display:none!important}' : '';
  };
}

// Compose authenticated workspaces with the same live policy and navigation.
// Public shop and manual routes mount separately.
export function mountAuthorized(container, ctx, mount, allowed) {
  const { route, state, signal } = ctx;
  const actor = state.username;
  if (route.viewer !== actor || !allowed(actor)) throw Error('Access denied.');
  const nav = document.createElement('div');
  const body = document.createElement('div');
  nav.innerHTML = '<div data-denial role="status"></div>';
  if (isManager(actor) && moduleAccess(actor, 'table-management') !== 'HIDDEN' && ['drive-mode', 'que', 'storefront'].includes(route.id)) {
    const link = document.createElement('a');
    link.href = '#table-management';
    link.textContent = 'Managers → Table Management';
    link.style.cssText = 'display:inline-block;font-size:13px;margin-bottom:10px';
    nav.append(link);
  }
  const update = route.id === 'map-zones' && mapOwners(nav, route);
  const refresh = () => {
    if (signal.aborted) return;
    if (actor !== state.username || !allowed(actor)) {
      container.replaceChildren();
      location.replace('#home');
      return;
    }
    policy();
    if (update) update();
  };
  container.replaceChildren(nav, body);
  const policy = guardActions(container, ctx);
  signal.addEventListener('abort', client.subscribe(refresh), { once: true });
  refresh();
  return mount(body, ctx);
}

function matrixCell(view, row, subject, role, module) {
  const control = document.createElement('select');
  const { model } = view;
  control.setAttribute('aria-label', subject + ' ' + module);
  for (const value of levels) control.add(new Option(value.replaceAll('_', ' '), value));
  control.value = resolveAccess(model.rules, subject, role, module);
  control.disabled = !model.writable || fixedAccess(role, module);
  control.onchange = () => commit(view, () => saveAccess(model, subject, module, control.value));
  row.insertCell().append(control);
}

async function commit(view, action) {
  if (view.busy || !view.model.writable) return;
  view.busy = view.scroll.inert = true;
  view.note.textContent = 'Saving…';
  try {
    if (await action()) return location.reload();
    view.note.textContent = 'Saved. Other devices receive permission changes at sign-in.';
  } catch (error) {
    view.note.textContent = error.message;
  } finally {
    view.busy = view.scroll.inert = false;
    paintMatrix(view);
  }
}

function subjectCell(view, row, subject) {
  const heading = document.createElement('th');
  heading.scope = 'row';
  heading.textContent = subject;
  row.append(heading);
  if (!view.byUser || !view.model.writable) return;
  const reset = document.createElement('button');
  reset.textContent = 'Reset to temporary password';
  reset.onclick = async () => {
    const message = 'Reset ' + subject + ' and revoke existing sessions and passkeys? They will choose a new password on their next sign-in.';
    if (await openConfirmModal(message, { title: 'Reset password?', confirm: 'Reset password' })) {
      await commit(view, () => resetPassword(subject));
    }
  };
  heading.append(reset);
}

function paintMatrix(view) {
  const { model, byUser, scroll } = view;
  const table = document.createElement('table');
  table.className = 'mg-matrix';
  const header = table.createTHead().insertRow();
  for (const title of [byUser ? 'User' : 'Role', ...model.modules]) {
    const th = document.createElement('th');
    th.textContent = title.replaceAll('_', ' ');
    header.append(th);
  }
  const body = table.createTBody();
  const subjects = byUser ? model.users : roles.map(role => ({ username: role, role }));
  for (const { username, role } of subjects) {
    const row = body.insertRow();
    subjectCell(view, row, username);
    for (const module of model.modules) matrixCell(view, row, username, role, module);
  }
  scroll.replaceChildren(table);
  view.buttons.forEach((button, index) => button.setAttribute('aria-pressed', String(Boolean(index) === byUser)));
}

function familyPanel(container, ctx, scope) {
  const lifecycle = new AbortController();
  const signal = AbortSignal.any([lifecycle.signal, ctx.signal, scope.signal]);
  const update = mountMatrix(container, { scope, signal });
  const panel = container.firstElementChild;
  const observer = new MutationObserver(() => {
    if (!container.contains(panel)) lifecycle.abort();
  });
  observer.observe(container, { childList: true });
  signal.addEventListener('abort', () => observer.disconnect(), { once: true });
  watchFamily(signal, update);
  return update;
}

export function mountView(container, ctx) {
  requireManager(ctx.state);
  if (moduleAccess(ctx.state.username, 'user_role_access') === 'HIDDEN') throw Error('Access denied.');
  const scope = familySession(ctx.state.username);
  if (scope) return familyPanel(container, ctx, scope);
  container.innerHTML = '<div class="mg-toolbar"><div class="mg-tabs">' +
    '<button>Change By Role</button><button>Change By User</button></div></div>' +
    '<div class="mg-status" role="status">Loading permissions…</div><div class="mg-scroll"></div>';
  const view = { buttons: container.querySelectorAll('button'), note: container.querySelector('[role=status]'),
    scroll: container.querySelector('.mg-scroll'), byUser: false };
  view.buttons.forEach((button, index) => {
    button.onclick = () => {
      view.byUser = Boolean(index);
      if (view.model) paintMatrix(view);
    };
  });
  loadAccess().then(model => {
    if (!view.scroll.isConnected || ctx.signal.aborted) return;
    view.model = model;
    view.note.textContent = 'User overrides take priority over role defaults. Private access stays restricted to admins.';
    paintMatrix(view);
  }).catch(error => { view.note.textContent = error.message; });
}
