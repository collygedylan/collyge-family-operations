import { canAccessBostonTracker, isPrivateFamilyAccount } from './boston-access.js';
import { state } from './state.js';
import { DEFAULT_SHEETS_WEBAPP_URL } from './env-config.js';

const storageKey = 'collyge.family.login.v1';
const vaultKey = 'collyge.household.vault.v1';
export const accounts = Object.freeze([
  'dylan_collyge', 'clarissa_collyge', 'jeff_collyge', 'karen_collyge', 'boston_collyge'
].map(username => Object.freeze({
  username,
  display_name: username[0].toUpperCase() + username.split('_')[0].slice(1) + ' Collyge',
  role: 'FULL_APP_EQUAL'
})));

export function normalizeUsername(value) {
  const name = String(value).trim().toLowerCase();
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

export function credentials({ username, passcode, url }) {
  if (typeof passcode !== 'string' || !passcode.trim()) throw new Error('missing_passcode');
  return { username: normalizeUsername(username), passcode, url: validateEndpoint(url) };
}

export function savedLogin() {
  const raw = localStorage.getItem(storageKey);
  if (raw === null) return null;
  const stored = JSON.parse(raw);
  if (stored.preview === true) return { preview: true, url: validateEndpoint(stored.url) };
  return credentials(stored);
}

export function rememberLogin(login) {
  const record = login.preview ? { preview: true, url: validateEndpoint(login.url) } : credentials(login);
  if (record.preview || localStorage.getItem(storageKey) !== JSON.stringify(record)) clearVaultPin();
  localStorage.setItem(storageKey, JSON.stringify(record));
}

export function forgetLogin() {
  clearVaultPin();
  localStorage.removeItem(storageKey);
}

export { canAccessBostonTracker };

export function requireBostonUser(viewer) {
  if (!canAccessBostonTracker(state) || viewer !== state.username || householdLogin()?.username !== viewer) {
    throw Error('Sign in to your authorized family account.');
  }
  return viewer;
}

export function isHouseholdFinanceAuthorized(username) {
  return isPrivateFamilyAccount(username);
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
export const familyRoles = Object.freeze({
  'Founder/Admin': Object.freeze(['dylan_collyge', 'clarissa_collyge']),
  'Parent Partner': Object.freeze(['jeff_collyge', 'karen_collyge']),
  'Youth Ops': Object.freeze(['boston_collyge'])
});
const accessKey = 'user_role_access_matrix_json';
const capabilities = new Set(Object.values(accessGroups).flat());
const privileged = new Set(['approve_farm_photos', 'unlock_any_row']);

export function roleOf(username) {
  return Object.keys(familyRoles).find(role => familyRoles[role].includes(username));
}

export function isManager(username) {
  return roleOf(username) === 'Founder/Admin';
}

function accessRecord(tables) {
  const settings = tables?.App_Settings;
  const raw = Array.isArray(settings) ? settings.find(row => row.key === accessKey)?.value : settings?.[accessKey];
  if (raw == null || raw === '') return {};
  const data = typeof raw === 'string' ? JSON.parse(raw) : raw;
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw Error('Invalid family access settings.');
  return data;
}

function permission(data, username, capability) {
  if (!capabilities.has(capability) || !roleOf(username)) return false;
  const row = data[username];
  if (row != null && (typeof row !== 'object' || Array.isArray(row))) return false;
  if (row && Object.hasOwn(row, capability)) return row[capability] === 'Y';
  return !privileged.has(capability) || isManager(username);
}

export function canAccess(username, capability, tables = state.tables) {
  if (capability === 'household_banking_vault') return isHouseholdFinanceAuthorized(username);
  try {
    return permission(accessRecord(tables), username, capability);
  } catch {
    // A damaged or incomplete permission document must never grant access.
    return false;
  }
}

export function accessMatrix(tables = state.tables) {
  const data = accessRecord(tables);
  const entries = accounts.map(({ username }) => {
    const flags = [...capabilities].map(key => [key, permission(data, username, key) ? 'Y' : 'N']);
    return [username, Object.fromEntries(flags)];
  });
  return Object.fromEntries(entries);
}

export function requireManager(actor) {
  if (actor.preview || !isManager(actor.username) || state.username !== actor.username || state.preview) {
    throw Error('Sign in as a founder to manage family settings.');
  }
}

// Persist one complete group edit in the same local write as a single-user edit.
export function setAccess(actor, client, mode, subject, capability, value) {
  requireManager(actor);
  if (!capabilities.has(capability) || !['Y', 'N'].includes(value)) throw Error('This permission cannot be changed.');
  const users = mode === 'role' && Object.hasOwn(familyRoles, subject) ? familyRoles[subject] : [];
  const targets = mode === 'user' && roleOf(subject) ? [subject] : users;
  if (!targets.length) throw Error('Choose a valid role or family member.');
  const matrix = accessMatrix(client.getSnapshot());
  for (const username of targets) matrix[username][capability] = value;
  client.upsertRow('App_Settings', { key: accessKey, value: JSON.stringify(matrix) });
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
