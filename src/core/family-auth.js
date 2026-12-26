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

export function isHouseholdFinanceAuthorized(username) {
  return username === 'dylan_collyge' || username === 'clarissa_collyge';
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
