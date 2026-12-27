import * as client from '../core/cfo-data-client.js';
import { accessGroups, accessMatrix, accounts, canAccess, familyRoles, isManager, requireManager, setAccess } from '../core/family-auth.js';
import { listCanonicalFarmRows } from '../engine/canonical-farm-row.js';
import { resolveZone } from '../core/zone-code-registry.js';

const categories = Object.keys(accessGroups);
const modes = { role: 'Change By Role', user: 'Change By User' };

function controls(host, choices, field, view) {
  const buttons = Object.entries(choices).map(([id, title]) => {
    const button = document.createElement('button');
    button.textContent = title;
    button.onclick = () => {
      view[field] = id;
      view.status.textContent = '';
      buildTable(view);
    };
    button.dataset.key = id;
    return button;
  });
  host.replaceChildren(...buttons);
}

function valueFor(matrix, mode, subject, key) {
  const names = mode === 'user' ? [subject] : familyRoles[subject];
  const values = new Set(names.map(name => matrix[name][key]));
  return values.size > 1 ? 'Mixed' : matrix[names[0]][key];
}

function updateFlags(view) {
  const matrix = accessMatrix();
  for (const entry of view.cells) {
    const { subject, key, button } = entry;
    const value = valueFor(matrix, view.mode, subject, key);
    button.textContent = value;
    button.setAttribute('aria-pressed', value === 'Mixed' ? 'mixed' : String(value === 'Y'));
    button.setAttribute('aria-label', [subject, key, value].join(' · '));
  }
}

function toggle(view, subject, key) {
  try {
    const current = valueFor(accessMatrix(), view.mode, subject, key);
    const next = current === 'Y' ? 'N' : 'Y';
    setAccess(view.ctx.state, client, view.mode, subject, key, next);
    view.status.textContent = subject + ' · ' + key.replaceAll('_', ' ') + ' → ' + next;
  } catch (error) {
    view.status.textContent = error.message;
  }
}

function addRow(view, body, subject) {
  const row = body.insertRow();
  const heading = document.createElement('th');
  heading.scope = 'row';
  heading.textContent = subject;
  row.append(heading);
  for (const key of accessGroups[view.category]) {
    const button = document.createElement('button');
    button.onclick = () => toggle(view, subject, key);
    view.cells.push({ subject, key, button });
    row.insertCell().append(button);
  }
}

function buildTable(view) {
  for (const button of view.tools.querySelectorAll('[data-key]')) {
    button.setAttribute('aria-pressed', String([view.category, view.mode].includes(button.dataset.key)));
  }
  const table = document.createElement('table');
  table.className = 'mg-matrix';
  table.setAttribute('aria-label', view.category + ' · ' + modes[view.mode]);
  const header = table.createTHead().insertRow();
  for (const label of ['Role / User', ...accessGroups[view.category]]) {
    const cell = document.createElement('th');
    cell.scope = 'col';
    cell.textContent = label.replaceAll('_', ' ');
    header.append(cell);
  }
  const body = table.createTBody();
  const subjects = view.mode === 'role' ? Object.keys(familyRoles) : accounts.map(user => user.username);
  view.cells = [];
  for (const subject of subjects) addRow(view, body, subject);
  view.lock.hidden = view.category !== categories[2];
  view.scroll.replaceChildren(table);
  view.scroll.scrollTo(0, 0);
  updateFlags(view);
}

export function mountView(container, ctx) {
  requireManager(ctx.state);
  container.innerHTML = `<div class="mg-toolbar">
      <div class="mg-tabs" aria-label="Change permissions by"></div>
      <div class="mg-tabs" aria-label="Capability category"></div>
    </div>
    <div class="mg-status" role="status">Mixed means members differ. Select Mixed to grant the role.</div>
    <div class="mg-scroll"></div>
    <div class="mg-lock" hidden>🔒 household_banking_vault · DYLAN &amp; CLARISSA SERVER PIN LOCKED</div>`;
  const view = { ctx, tools: container.firstChild, mode: 'role', category: categories[0],
    status: container.querySelector('[role=status]'), scroll: container.querySelector('.mg-scroll'),
    lock: container.querySelector('.mg-lock') };
  controls(view.tools.firstElementChild, modes, 'mode', view);
  controls(view.tools.lastElementChild, Object.fromEntries(categories.map(key => [key, key])), 'category', view);
  buildTable(view);
  return () => updateFlags(view);
}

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

const destinations = {
  view_map_zones: 'map-zones', view_agronomy: 'agronomy smart-field', view_que: 'que',
  view_schedule: 'schedule', view_inventory: 'inventory', view_drive_mode: 'av drive-mode',
  view_farm_photos: 'farm-photos', manage_storefront: 'storefront docks'
};

function restrictedSelectors(actor) {
  const hidden = [];
  for (const [key, selectors] of Object.entries(actionSelectors)) {
    if (!canAccess(actor, key)) hidden.push(selectors);
  }
  for (const [key, routes] of Object.entries(destinations)) {
    if (canAccess(actor, key)) continue;
    for (const id of routes.split(' ')) hidden.push('a[href="#' + id + '"],a[href^="#' + id + '/"]');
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
  if (isManager(actor) && ['drive-mode', 'que', 'storefront'].includes(route.id)) {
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
