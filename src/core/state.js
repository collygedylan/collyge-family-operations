import { DEFAULT_SHEETS_WEBAPP_URL } from './env-config.js';

export const members = ['dylan', 'clarissa', 'jeff', 'karen', 'boston'];
export const state = {
  username: null,
  tables: null,
  lastSync: null,
  online: false,
  syncing: false,
  cameraCaptureInFlight: false
};

export function setOffline() {
  state.online = false;
}

function validateMember(username) {
  if (!members.some(name => name + '_collyge' === username)) throw new Error('Unknown family member');
}

export async function syncSheets(username, passcode) {
  if (state.syncing) return;
  validateMember(username);
  state.syncing = true;
  try {
    const payload = await requestSnapshot(username, passcode);
    if (payload.username !== username || !Array.isArray(payload.tables?.App_Settings)) {
      throw new Error('Invalid Sheets snapshot');
    }
    Object.assign(state, { username, tables: payload.tables, lastSync: new Date(), online: true });
  } catch (error) {
    setOffline();
    throw error;
  } finally {
    state.syncing = false;
  }
}

async function requestSnapshot(username, passcode) {
  if (!DEFAULT_SHEETS_WEBAPP_URL) throw new Error('Sheets is not configured.');
  const response = await fetch(DEFAULT_SHEETS_WEBAPP_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ action: 'bootstrap', username, passcode }),
    cache: 'no-store',
    signal: AbortSignal.timeout(20000)
  });
  if (!response.ok) throw new Error('Sheets returned HTTP ' + response.status);
  const payload = await response.json();
  if (!payload.ok) throw new Error(payload.error || 'Sync failed');
  return payload;
}

function formatMetric(raw, currency = false) {
  if (raw == null || String(raw).trim() === '' || !Number.isFinite(Number(raw))) return '—';
  const options = currency ? { style: 'currency', currency: 'USD' } : {};
  return Number(raw).toLocaleString('en-US', options);
}

export function summary() {
  const settings = new Map((state.tables?.App_Settings ?? []).map(row => [row.key, row.value]));
  return {
    planted: formatMetric(settings.get('planted')),
    pickable: formatMetric(settings.get('pickable_now')),
    containers: formatMetric(settings.get('container_par')),
    cash: formatMetric(settings.get('cash_floor'), true)
  };
}
