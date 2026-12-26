import { DEFAULT_SHEETS_WEBAPP_URL } from './env-config.js';

const storageKey = 'collyge.family.login.v1';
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
  localStorage.setItem(storageKey, JSON.stringify(record));
}

export function forgetLogin() {
  localStorage.removeItem(storageKey);
}
