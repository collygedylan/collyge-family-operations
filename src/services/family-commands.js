import { flags, familyAccount, refreshAccess } from './family-session.js';

function check(scope, grant = 'active') {
  if (!scope || scope.signal.aborted || !scope.rights[grant]) throw Error('Access denied.');
}

export function shoppingLists(items) {
  const approved = items.filter(row => row.status === 'approved');
  return {
    pending: items.filter(row => row.status === 'pending_approval'),
    one_off: approved.filter(row => row.category === 'one_off'),
    staple: approved.filter(row => row.category === 'staple')
  };
}

export function todayBriefing(rows, now = new Date()) {
  const day = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Chicago' }).format(now);
  const row = rows.find(r => r.briefing_date === day);
  return row?.summary_markdown ?? row?.body ?? '';
}

export async function requestItem(scope, fields) {
  check(scope);
  const name = String(fields.item_name ?? '').trim();
  if (!name || name.length > 160) throw Error('Enter a shorter item name.');
  const items = scope.tables.shopping_items ?? [];
  const active = items.filter(row => ['approved', 'pending_approval'].includes(row.status));
  if (active.some(row => row.item_name.trim().toLowerCase() === name.toLowerCase())) {
    throw Error('Already on the list.');
  }
  const item = {
    id: crypto.randomUUID(), item_name: name, qty_notes: String(fields.qty_notes ?? '').trim().slice(0, 400),
    category: scope.rights.approve && fields.category === 'staple' ? 'staple' : 'one_off',
    status: scope.rights.approve ? 'approved' : 'pending_approval'
  };
  await scope.sync.change('shopping_items', [item]);
}

export async function decideItem(scope, id, status) {
  return decideItems(scope, [id], status);
}

export async function decideItems(scope, ids, status) {
  check(scope, 'approve');
  if (!['approved', 'denied', 'purchased'].includes(status)) throw Error('Unknown decision.');
  const unique = new Set(ids);
  if (!unique.size || unique.size !== ids.length) throw Error('Check selected items.');
  const prior = status === 'purchased' ? 'approved' : 'pending_approval';
  const ready = scope.tables.shopping_items.filter(row => unique.has(row.id) && row.status === prior);
  if (ready.length !== ids.length) throw Error('Selection has changed.');
  const patch = { status };
  if (status === 'purchased') patch.last_purchased_at = new Date().toISOString();
  const { data } = await scope.client.from('shopping_items').update(patch)
    .in('id', ids).eq('status', prior).select('id,status').throwOnError();
  await scope.sync.refresh(['shopping_items']);
  for (const row of data) {
    if (row.status === status) unique.delete(row.id);
  }
  if (unique.size) throw Error('Some decisions were not confirmed.');
}

export async function familyAction(scope, name) {
  const order = name === 'trigger-muse-order';
  if (!order && name !== 'daily-briefing') throw Error('Unknown family action.');
  check(scope, order ? 'approve' : 'admin');
  const { data, error } = await scope.client.functions.invoke(name, { body: {} });
  if (order && error?.context?.status === 503) {
    throw Error('Muse email is not configured. Set the recipient and sending key. No email sent.');
  }
  if (error) throw Error(order ? 'Muse did not confirm delivery. Check mail settings.' : 'Briefing unavailable.');
  if (order && !data?.sent) throw Error('No approved items were sent.');
  await scope.sync.refresh([order ? 'shopping_items' : 'daily_briefings']);
}

export function permissionKeys() {
  return ['is_active', ...flags];
}

export function editableFlag(scope, row, field) {
  if (!scope.rights.manage || !permissionKeys().includes(field)) return false;
  const adults = [familyAccount('dylan_collyge'), familyAccount('clarissa_collyge')];
  if (field === 'can_view_finance_vault' && !adults.includes(row.user_id)) return false;
  if (['can_manage_user_access', 'can_view_finance_vault', 'can_approve_shopping'].includes(field) && row.role !== 'admin') return false;
  return scope.person.email !== row.email || !['can_manage_user_access', 'is_active'].includes(field);
}

export function permissionTargets(scope, subject, field) {
  const role = subject?.role;
  const byRole = ['admin', 'kid'].includes(role);
  const matches = row => byRole ? row.is_active && row.role === role : row.email === subject;
  return scope.people.filter(row => matches(row) && editableFlag(scope, row, field));
}

async function persistPermission(scope, row, field, value) {
  const { data } = await scope.client.from('user_access').update({ [field]: value })
    .eq('email', row.email).eq('updated_at', row.updated_at).select('email').single().throwOnError();
  if (data?.email !== row.email) throw Error('Permission not confirmed.');
}

export async function changeAccess(scope, subject, field, value) {
  check(scope, 'manage');
  const targets = permissionTargets(scope, subject, field);
  if (!targets.length || typeof value !== 'boolean') throw Error('Protected permission.');
  const changed = targets.filter(row => row[field] !== value);
  const results = await Promise.allSettled(changed.map(row => persistPermission(scope, row, field, value)));
  if (scope.checking) await scope.checking;
  scope.signal.throwIfAborted();
  await refreshAccess(scope);
  const confirmed = new Set(scope.people.filter(row => row[field] === value).map(row => row.email));
  if (results.some(result => result.status === 'rejected') || targets.some(row => !confirmed.has(row.email))) {
    throw Error('Some permissions were not confirmed.');
  }
}

export async function addMember(scope, input) {
  check(scope, 'manage');
  const email = input.email.trim().toLowerCase();
  const display_name = input.display_name.trim();
  if (!display_name || !email.includes('@') || !['admin', 'kid'].includes(input.role)) throw Error('Check member details.');
  await scope.client.from('user_access').insert({ email, display_name, role: input.role, is_active: true })
    .select('email').single().throwOnError();
  await refreshAccess(scope);
}
