import { permissionKeys, permissionTargets, changeAccess } from '../services/family-commands.js';
import { escapeHtml as h } from '../ui/stockroom-icons.js';

const categories = ['Family & Shopping Capabilities', 'Farm & Inventory Modules', 'Admin & Finance Vault Access'];
const labels = {
  is_active: 'Active account',
  can_manage_user_access: 'Manage access',
  can_approve_shopping: 'Approve shopping',
  can_view_finance_vault: 'View vault',
  can_edit_av: 'AV',
  can_edit_materials_bom: 'Materials BOM',
  can_edit_stockroom: 'Stock Room'
};
const family = ['can_approve_shopping', 'can_edit_que', 'can_edit_comms', 'can_edit_boston_tracker',
  'can_edit_schedule', 'can_edit_holiday_decor'];
const admin = ['is_active', 'can_manage_user_access', 'can_view_finance_vault', 'can_edit_personal_finance',
  'can_edit_finance', 'can_edit_table_management'];
const farm = permissionKeys().filter(key => !family.includes(key) && !admin.includes(key));
export const permissionGroups = [family, farm, admin];

function title(key) {
  return labels[key] ?? key.replace('can_edit_', '').replaceAll('_', ' ').replace(/\b\w/g, c => c.toUpperCase());
}

function subjects(scope, byUser) {
  if (byUser) return scope.people.map(row => ({
    key: row.email, name: row.display_name || row.email, note: row.role + (row.is_active ? '' : ' · inactive'), rows: [row]
  }));
  return ['admin', 'kid'].map(role => {
    const rows = scope.people.filter(row => row.is_active && row.role === role);
    return { key: { role }, name: role, note: rows.length + ' active', rows };
  });
}

function valueOf(row, field, pending) {
  if (pending?.field === field && pending.emails.has(row.email)) return pending.value;
  return Boolean(row[field]);
}

function pill(view, item, field, index) {
  const targets = permissionTargets(view.scope, item.key, field);
  const partial = targets.length && targets.length < item.rows.length;
  const rows = targets.length ? targets : item.rows;
  const count = rows.filter(row => valueOf(row, field, view.pending)).length;
  const mixed = count > 0 && count < rows.length;
  const state = mixed ? 'mixed' : String(count > 0);
  const label = h(item.name + ' · ' + title(field));
  const audience = partial ? targets.length + ' of ' + item.rows.length + ' eligible' : targets.length + ' eligible';
  const hint = targets.length ? audience : 'Protected or unavailable';
  return `<td><button type="button" data-subject="${index}" data-key="${field}"
    aria-pressed="${state}" aria-label="${label} · ${hint}" title="${hint}"
    ${targets.length ? '' : 'disabled'}>${mixed ? 'Y/N' : count ? 'Y' : 'N'}</button></td>`;
}

function subjectRow(view, item, index) {
  const cells = permissionGroups[view.group].map(field => pill(view, item, field, index));
  return `<tr><th scope="row">${h(item.name)}<small>${h(item.note)}</small></th>${cells.join('')}</tr>`;
}

function render(view) {
  const { root, scope, byUser, group } = view;
  if (scope.signal.aborted || !scope.rights.manage) return root.replaceChildren();
  const scroll = root.querySelector('.ua-scroll');
  const active = scroll.contains(document.activeElement) ? document.activeElement.dataset : {};
  const heads = permissionGroups[group].map(key => '<th scope="col">' + title(key) + '</th>');
  view.people = scope.people;
  view.items = subjects(scope, byUser);
  const rows = view.items.map((item, index) => subjectRow(view, item, index));
  scroll.setAttribute('aria-busy', String(Boolean(view.pending)));
  scroll.innerHTML = `<table aria-label="${h(categories[group])}">
    <thead><tr><th scope="col">${byUser ? 'User' : 'Role'}</th>${heads.join('')}</tr></thead>
    <tbody>${rows.join('')}</tbody></table>`;
  if (active.key) {
    const selector = `[data-key="${active.key}"][data-subject="${active.subject}"]`;
    scroll.querySelector(selector)?.focus({ preventScroll: true });
  }
  root.querySelector('.ua-help').textContent = byUser
    ? 'Each change affects one member. Dashed pills are locked.'
    : 'Changes apply to eligible active members. Tap Y/N to grant mixed permissions.';
  for (const button of root.querySelectorAll('[data-mode]')) {
    button.setAttribute('aria-pressed', String(byUser === (button.dataset.mode === 'user')));
  }
  for (const button of root.querySelectorAll('[data-category]')) {
    button.setAttribute('aria-pressed', String(group === Number(button.dataset.category)));
  }
}

async function toggle(view, button) {
  const { scope, root } = view;
  if (view.pending || view.signal.aborted || scope.signal.aborted || !scope.rights.manage) return;
  const field = button.dataset.key;
  const subject = view.items[button.dataset.subject].key;
  const value = button.getAttribute('aria-pressed') !== 'true';
  const emails = new Set(permissionTargets(scope, subject, field).map(row => row.email));
  if (!emails.size) return;
  const note = root.querySelector('[role=status]');
  view.pending = { field, value, emails };
  note.textContent = 'Saving ' + title(field) + '…';
  render(view);
  try {
    await changeAccess(scope, subject, field, value);
    note.textContent = title(field) + ' saved.';
  } catch {
    note.textContent = 'Could not confirm all changes. Refresh permissions before retrying.';
  } finally {
    view.pending = undefined;
    if (root.isConnected && !view.signal.aborted) render(view);
  }
}

function toolbar() {
  const buttons = categories.map((name, i) => `<button data-category="${i}">${h(name)}</button>`);
  return `<div class="ua-modes" role="group" aria-label="Change permissions by">
    <button data-mode="role">Change By Role</button><button data-mode="user">Change By User</button>
    </div><div class="ua-groups" role="group" aria-label="Permission category">${buttons.join('')}</div>
    <p class="ua-help"></p>
    <div class="ua-scroll" role="region" aria-label="User and role permissions" tabindex="0"></div>
    <div class="ua-feedback"><div role="status" aria-live="polite"></div></div>`;
}

export function mountView(container, ctx) {
  if (!ctx.scope.rights.manage || ctx.scope.signal.aborted) throw Error('Access denied.');
  const root = document.createElement('section');
  root.className = 'ua-matrix';
  root.innerHTML = toolbar();
  container.replaceChildren(root);
  const href = new URL('../styles/user-access.css', import.meta.url).href;
  if (!document.querySelector('link[href="' + href + '"]')) {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = href;
    document.head.append(link);
  }
  const view = { root, scope: ctx.scope, signal: ctx.signal, byUser: false, group: 0 };
  const clear = () => root.replaceChildren();
  ctx.scope.signal.addEventListener('abort', clear, { signal: ctx.signal, once: true });
  ctx.signal.addEventListener('abort', clear, { once: true });
  root.onclick = event => {
    const button = event.target.closest('button');
    if (!button) return;
    const { mode, category, key } = button.dataset;
    if (key) return toggle(view, button);
    if (mode) view.byUser = mode === 'user';
    if (category !== undefined) view.group = Number(category);
    render(view);
    root.querySelector('.ua-scroll').scrollTo(0, 0);
  };
  render(view);
  return () => {
    if (!root.isConnected || ctx.signal.aborted) return;
    if (ctx.scope.rights.manage && view.people === ctx.scope.people) return;
    render(view);
  };
}
