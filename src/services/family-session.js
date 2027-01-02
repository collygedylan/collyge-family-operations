import { connectOps } from './ops-sync.js';

export const flags = [
  'can_edit_drive_mode', 'can_edit_av', 'can_edit_que', 'can_edit_smart_field', 'can_edit_map_zones',
  'can_edit_schedule', 'can_edit_inventory', 'can_edit_stockroom', 'can_edit_woodshop', 'can_edit_labor',
  'can_edit_finance', 'can_edit_storefront', 'can_edit_agronomy', 'can_edit_ops_equipment',
  'can_edit_materials_bom', 'can_edit_holiday_decor', 'can_edit_farm_photos', 'can_edit_profit_mulch',
  'can_edit_farm_brain', 'can_edit_comms', 'can_edit_table_management', 'can_edit_boston_tracker',
  'can_edit_personal_finance', 'can_manage_user_access', 'can_view_finance_vault', 'can_approve_shopping'
];
const columns = ['email', 'user_id', 'display_name', 'role', 'is_active', ...flags, 'updated_at'].join(',');
const household = {
  dylan_collyge: '8c2ca831-8204-4b55-b4ef-2384cb01ff70',
  clarissa_collyge: 'adfaf018-0ecf-40b2-83ac-76a706ed3965',
  boston_collyge: 'd88d18b2-65f6-4e0d-b3be-37536e6e7521'
};
let current;
const changed = new EventTarget();

export function familyAccount(username) {
  return Object.hasOwn(household, username) ? household[username] : undefined;
}

export function privileges(person, username) {
  const active = Boolean(person?.is_active && person.user_id && familyAccount(username) === person.user_id);
  const admin = active && person.role === 'admin';
  const finance = ['dylan_collyge', 'clarissa_collyge'].includes(username);
  return {
    active, admin, approve: admin && person.can_approve_shopping,
    manage: admin && person.can_manage_user_access, vault: admin && finance && person.can_view_finance_vault
  };
}

export function familySession(username = current?.username) {
  if (current && current.username === username && !current.signal.aborted) return current;
}

function publish(scope) {
  if (current === scope) changed.dispatchEvent(new Event('update'));
}

export function watchFamily(signal, callback) {
  changed.addEventListener('update', callback, { signal });
}

function disconnect(scope) {
  if (!scope || scope !== current) return;
  sessionStorage.removeItem(memberKey);
  scope.controller.abort();
  scope.client.auth.stopAutoRefresh();
  current = undefined;
  changed.dispatchEvent(new Event('update'));
}

export async function leaveFamily() {
  const scope = current;
  disconnect(scope);
  if (!scope) return;
  const { error } = await scope.client.auth.signOut({ scope: 'local' });
  if (error) throw error;
}

if (typeof window !== 'undefined') {
  window.addEventListener('cfo-sign-out', () => {
    leaveFamily().catch(() => window.reportError(Error('Could not end remote family session.')));
  });
}

export async function accountRows(client, username) {
  const { data, error } = await client.auth.getUser();
  if (error && ![401, 403].includes(error.status)) throw error;
  if (error || !data.user || data.user.id !== familyAccount(username)) throw Error('Family account mismatch.');
  const access = await client.from('user_access').select(columns).order('display_name').throwOnError();
  const person = access.data.find(row => row.user_id === data.user.id && row.email === data.user.email);
  const rights = privileges(person, username);
  if (!rights.active) throw Error('Family access is inactive.');
  return { person, rights, people: rights.manage ? access.data : [] };
}

async function attachFamily(client, username, signal, provider, account) {
  signal.throwIfAborted();
  disconnect(current);
  const controller = new AbortController();
  const scope = { ...account, client, username, provider, controller, signal: controller.signal, tables: {}, pending: 0 };
  current = scope;
  applyAccount(scope, account);
  const { data } = client.auth.onAuthStateChange((event, session) => {
    if (session?.user.id !== scope.person.user_id || event === 'SIGNED_OUT') disconnect(scope);
  });
  scope.signal.addEventListener('abort', () => data.subscription.unsubscribe(), { once: true });
  scope.reportFailure = () => {
    scope.failure = 'Sync interrupted. Reconnect to retry.';
    publish(scope);
  };
  try {
    scope.sync = await connectOps(client, {
      signal: scope.signal,
      onAccess: () => refreshAccess(scope),
      onChange: snapshot => {
        Object.assign(scope, snapshot);
        publish(scope);
      },
      onSynced: () => {
        scope.lastSync = new Date();
        scope.failure = '';
        publish(scope);
      },
      onError: scope.reportFailure
    });
    publish(scope);
    return scope;
  } catch (error) {
    disconnect(scope);
    throw error;
  }
}

const memberKey = 'cfo.current.member';

function permissions({ person, rights }) {
  const entries = flags.filter(key => key.startsWith('can_edit_')).map(key =>
    [key.slice(9), person[key] ? 'FULL_EDIT' : 'VIEW_ONLY']);
  return Object.freeze({
    ...Object.fromEntries(entries), hub: 'FULL_EDIT', kitchen: 'FULL_EDIT', wall: 'FULL_EDIT', flash: 'FULL_EDIT',
    personal_finance: rights.vault ? 'FULL_EDIT' : 'HIDDEN',
    user_role_access: rights.manage ? 'FULL_EDIT' : 'HIDDEN'
  });
}

function applyAccount(scope, account) {
  const { username } = scope;
  const user = Object.freeze({ username, role: account.rights.admin ? 'SUPER_ADMIN' : 'FAMILY_OPS' });
  const identity = Object.freeze({ cloud: true, username, user, permissions: permissions(account) });
  scope.user ??= user;
  Object.assign(scope, account, { identity });
  const person = { ...account.person };
  delete person.email;
  sessionStorage.setItem(memberKey, JSON.stringify({ username, person }));
}

export async function refreshAccess(scope) {
  if (scope.checking) return scope.checking;
  scope.checking = accountRows(scope.client, scope.username).then(account => {
    scope.signal.throwIfAborted();
    applyAccount(scope, account);
    publish(scope);
  }).catch(error => {
    if (error.message === 'Family access is inactive.' || error.message === 'Family account mismatch.') disconnect(scope);
    throw error;
  }).finally(() => { scope.checking = undefined; });
  return scope.checking;
}

function sdk() {
  return import(new URL('./assets/family-client.js', document.baseURI).href);
}

async function verifyOnResume(client, username, offline) {
  try {
    return await accountRows(client, username);
  } catch (error) {
    if (error.name === 'AuthRetryableFetchError' || error.status === 0) return offline;
    client.auth.stopAutoRefresh();
    throw error;
  }
}

export async function resumeFamily() {
  const saved = sessionStorage.getItem(memberKey);
  if (!saved) return;
  const { username, person } = JSON.parse(saved);
  const { createFamilyClient, serviceName } = await sdk();
  const client = createFamilyClient();
  const { data } = await client.auth.getSession();
  const session = data.session;
  if (!session || session.user.id !== familyAccount(username) || session.expires_at * 1000 <= Date.now()) {
    sessionStorage.removeItem(memberKey);
    client.auth.stopAutoRefresh();
    return;
  }
  const rights = privileges(person, username);
  const offline = { person, rights: { ...rights, manage: false, vault: false }, people: [] };
  const account = navigator.onLine ? await verifyOnResume(client, username, offline) : offline;
  if (!account.rights.active) throw Error('Family access is inactive.');
  await attachFamily(client, username, new AbortController().signal, serviceName, account);
}

export async function connectFamily(username, email, password, signal) {
  const { createFamilyClient, serviceName } = await sdk();
  signal.throwIfAborted();
  const client = createFamilyClient();
  const result = await client.auth.signInWithPassword({ email: email.trim(), password });
  if (result.error) throw Error('Check your family email and password.');
  try {
    const account = await accountRows(client, username);
    return await attachFamily(client, username, signal, serviceName, account);
  } catch (cause) {
    const { error } = await client.auth.signOut({ scope: 'local' });
    if (error) throw new AggregateError([cause, error], 'Family session failed.');
    throw cause;
  }
}
