import { familySession } from '../services/family-session.js';
import { createSheetsAuthClient } from '../services/sheets-auth-client.js';
import { canAccessBostonTracker, isPrivateFamilyAccount } from './boston-access.js';
import { state } from './state.js';
import { DEFAULT_SHEETS_WEBAPP_URL } from './env-config.js';

export const storageKey = 'cfo.session.v2';
const vaultKey = 'collyge.household.vault.v1';
export const accounts = Object.freeze([
  'dylan_collyge', 'clarissa_collyge', 'jeff_collyge', 'karen_collyge', 'boston_collyge'
].map(username => Object.freeze({
  username,
  display_name: username === 'jeff_collyge' ? 'Jef Collyge' : username[0].toUpperCase() + username.split('_')[0].slice(1) + ' Collyge',
  role: isPrivateFamilyAccount(username) ? 'SUPER_ADMIN' : 'FAMILY_OPS'
})));

export function normalizeUsername(value) {
  const name = String(value).trim().toLowerCase().replace(/^jef_collyge$/, 'jeff_collyge');
  const canonical = name === 'bpston_collyge' ? 'boston_collyge' : name;
  if (!accounts.some(account => account.username === canonical)) throw new Error('invalid_member');
  return canonical;
}

export function validateEndpoint(value) {
  const url = String(value || DEFAULT_SHEETS_WEBAPP_URL).trim();
  if (!/^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(url)) {
    throw new Error('invalid_endpoint');
  }
  return url;
}

export const auth = createSheetsAuthClient(expireLogin);

export function accountName(name) {
  return name === 'jeff_collyge' ? 'jef_collyge' : name;
}

function validMatrix(matrix) {
  return matrix && typeof matrix === 'object' && !Array.isArray(matrix) &&
    Object.values(matrix).every(value => ['FULL_EDIT', 'VIEW_ONLY', 'HIDDEN'].includes(value));
}

export function credentials(input) {
  const username = normalizeUsername(input.user?.username);
  const account = accounts.find(row => row.username === username);
  if (input.must_reset_password !== false || input.user.role !== account.role || !validMatrix(input.permissions) ||
      !/^[\w-]{43}$/.test(input.session_token) || !(input.expires_at > Date.now())) throw Error('sign_in');
  const { session_token, expires_at, permissions } = input;
  const user = { ...account, username: accountName(username) };
  return { username, user, session_token, expires_at, permissions, must_reset_password: false, url: DEFAULT_SHEETS_WEBAPP_URL };
}

let stored;
let cached;

function cacheLogin(raw, login) {
  stored = raw;
  Object.freeze(login.user);
  Object.freeze(login.permissions);
  cached = Object.freeze(login);
  return cached;
}

export function savedLogin() {
  return familySession()?.identity ?? savedLegacyLogin();
}

export function savedLegacyLogin() {
  const raw = globalThis.localStorage?.getItem(storageKey);
  if (!raw) return null;
  try {
    if (raw === stored && cached.expires_at > Date.now()) return cached;
    return cacheLogin(raw, credentials(JSON.parse(raw)));
  } catch {
    forgetLogin();
    return null;
  }
}

export function rememberLogin(login) {
  if (login.preview) return;
  const record = credentials(login);
  const raw = JSON.stringify(record);
  if (localStorage.getItem(storageKey) !== raw) {
    clearVaultPin();
    localStorage.setItem(storageKey, raw);
  }
  auth.resume(cacheLogin(raw, record));
  state.permissions = record.permissions;
}

export async function checkPermissions(login, permissions) {
  if (permissions) return refreshPermissions(login, permissions);
  if (login.user.role !== 'SUPER_ADMIN' || login.permissions.user_role_access !== 'FULL_EDIT') return;
  if (login.permissions.table_management !== 'FULL_EDIT') return;
  const { resolveAccess } = await import('./access-matrix.js');
  if (login !== savedLogin()) return;
  const { rules } = await auth.readAccess();
  if (!Array.isArray(rules)) throw Error('invalid_permissions');
  const { username, role } = login.user;
  const entries = Object.keys(login.permissions).map(id => [id, resolveAccess(rules, username, role, id)]);
  refreshPermissions(login, Object.fromEntries(entries));
}

function refreshPermissions(login, permissions) {
  if (!validMatrix(permissions) || !Object.keys(permissions).length) return;
  const current = savedLogin();
  if (current?.session_token !== login.session_token || current.permissions !== login.permissions) return;
  const changed = Object.keys({ ...current.permissions, ...permissions }).some(key => permissions[key] !== current.permissions[key]);
  if (changed) rememberLogin({ ...current, permissions });
}

export function forgetLogin() {
  cached = stored = undefined;
  auth.logout();
  state.permissions = null;
  clearVaultPin();
  localStorage.removeItem(storageKey);
  localStorage.removeItem('collyge.family.login.v1');
}

export function expireLogin() {
  forgetLogin();
  globalThis.dispatchEvent?.(new Event('cfo-sign-out'));
}

export function moduleKey(id) {
  if (id === 'household-banking' || id === 'private-finance') return 'personal_finance';
  if (id === 'hub' && !familySession()) return 'table_management';
  return id.replaceAll('-', '_');
}

export function moduleAccess(username, id) {
  const key = moduleKey(id);
  if (['personal_finance', 'boston_tracker', 'user_role_access'].includes(key) && !isPrivateFamilyAccount(username)) return 'HIDDEN';
  if (!username || accountName(username) !== accountName(state.username) || !state.permissions) return 'FULL_EDIT';
  const value = state.permissions[key];
  return ['FULL_EDIT', 'VIEW_ONLY'].includes(value) ? value : 'HIDDEN';
}

export function requireWrite(id) {
  if (!state.preview && moduleAccess(state.username, id) !== 'FULL_EDIT') throw Error('View only');
}

export { canAccessBostonTracker };

export function requireBostonUser(viewer) {
  if (!canAccessBostonTracker(state) || viewer !== state.username || savedLogin()?.username !== viewer || moduleAccess(viewer, 'boston-tracker') === 'HIDDEN') {
    throw Error('Sign in to your authorized family account.');
  }
  return viewer;
}

export function isHouseholdFinanceAuthorized(username) {
  return isPrivateFamilyAccount(username) && moduleAccess(username, 'personal-finance') !== 'HIDDEN';
}

export function clearVaultPin() {
  globalThis.sessionStorage?.removeItem(vaultKey);
}

export function householdLogin() {
  const login = savedLogin();
  return isHouseholdFinanceAuthorized(login?.username) && login.url === DEFAULT_SHEETS_WEBAPP_URL ? login : null;
}

export function getVaultPin() {
  const login = householdLogin();
  if (!login) return null;
  const record = JSON.parse(sessionStorage.getItem(vaultKey));
  return record?.username === login.username ? record.pin : null;
}

export function setVaultPin(pin) {
  const login = householdLogin();
  if (!login) throw new Error('unauthorized');
  if (typeof pin !== 'string' || !pin.trim()) throw new Error('vault_locked');
  sessionStorage.setItem(vaultKey, JSON.stringify({ username: login.username, pin }));
}

globalThis.addEventListener?.('storage', event => {
  if (event.key === storageKey || event.key === null) clearVaultPin();
});

export const accessGroups = Object.freeze({
  'Action & Row Capabilities': ['edit_any_row', 'upload_photos', 'mark_done', 'unlock_any_row', 'approve_farm_photos', 'create_request'],
  'Module & View Access': ['view_drive_mode', 'view_map_zones', 'view_que', 'view_agronomy', 'view_schedule',
    'view_inventory', 'view_woodshop', 'view_labor', 'view_tax_vault', 'view_ops_equipment', 'view_farm_photos'],
  'Store & Private Vault Locks': ['manage_storefront', 'export_pirate_ship']
});
const capabilities = new Set(Object.values(accessGroups).flat());
const privileged = new Set(['approve_farm_photos', 'unlock_any_row']);

export function roleOf(username) {
  return accounts.find(user => accountName(user.username) === accountName(username))?.role;
}

export function isManager(username) {
  return roleOf(username) === 'SUPER_ADMIN';
}

export function canAccess(username, capability) {
  if (capability === 'household_banking_vault') return isHouseholdFinanceAuthorized(username);
  if (!roleOf(username) || !capabilities.has(capability)) return false;
  if (privileged.has(capability)) return isManager(username);
  if (capability.startsWith('view_') || capability === 'manage_storefront') {
    const module = { view_tax_vault: 'finance', manage_storefront: 'storefront' }[capability] || capability.slice(5);
    return moduleAccess(username, module) !== 'HIDDEN';
  }
  return !state.workspace || moduleAccess(username, state.workspace) === 'FULL_EDIT';
}

export function requireManager(actor) {
  if (actor.preview || !isManager(actor.username) || state.username !== actor.username || state.preview) {
    throw Error('Sign in as a founder to manage family settings.');
  }
}

export function canUnlock(row, username, tables = state.tables) {
  return Boolean(roleOf(username)) && (row.ownerUsername === username || canAccess(username, 'unlock_any_row', tables));
}

export function canEditRow(row, username, tables = state.tables) {
  return Boolean(roleOf(username)) && (row.ownerUsername === username || canAccess(username, 'edit_any_row', tables));
}

export function requireCapability(username, capability, tables = state.tables) {
  if (!canAccess(username, capability, tables)) throw Error('Access denied · ' + capability.replaceAll('_', ' '));
}
