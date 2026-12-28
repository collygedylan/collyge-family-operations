import { DEFAULT_SHEETS_WEBAPP_URL } from '../core/env-config.js';
import { requireWrite, clearVaultPin, getVaultPin, householdLogin, setVaultPin } from '../core/family-auth.js';
import { state } from '../core/state.js';

const actions = new Set([
  'household_status', 'household_set_pin', 'household_bootstrap', 'household_upsert',
  'household_batch_upsert', 'household_connect_simplefin', 'household_sync_banks'
]);

function vaultLogin() {
  const login = householdLogin();
  if (!login || login.username !== state.username || state.preview) throw new Error('unauthorized');
  return login;
}

export async function householdRequest(action, payload = {}) {
  const { username, session_token } = vaultLogin();
  if (!actions.has(action)) throw new Error('invalid_action');
  if (!['household_status', 'household_bootstrap'].includes(action)) requireWrite('personal-finance');
  const vaultPin = payload.vaultPin ?? getVaultPin();
  if (typeof vaultPin !== 'string' || !vaultPin.trim()) throw new Error('vault_locked');
  const { tab, row, rows, setupToken, newVaultPin } = payload;
  const response = await fetch(DEFAULT_SHEETS_WEBAPP_URL, {
    method: 'POST',
    redirect: 'follow',
    cache: 'no-store', referrerPolicy: 'no-referrer',
    credentials: 'omit',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ action, username, session_token, vaultPin, tab, row, rows, setupToken, newVaultPin }),
    signal: AbortSignal.timeout(60000)
  });
  if (!response.ok) throw new Error('http_' + response.status);
  const result = await response.json();
  const current = vaultLogin();
  if (current.username !== username || current.session_token !== session_token) throw new Error('unauthorized');
  if (result.ok !== true) {
    if (['vault_locked', 'unauthorized'].includes(result.error)) clearVaultPin();
    throw new Error(result.error || 'request_failed');
  }
  setVaultPin(action === 'household_set_pin' ? newVaultPin : vaultPin);
  return result;
}
