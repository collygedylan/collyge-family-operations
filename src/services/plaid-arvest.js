import { bridge } from './household-finance-store.js';
import { connectBank, invokeBank } from './plaid-arvest-client.js';

export const accounts = Object.freeze({
  checking: 'Dylan Personal', weekly: 'Joint Checking', partner: 'Clarissa Checking'
});

function match(data, field) {
  const mask = data?.masks?.[field];
  if (!/^\d{4}$/.test(mask) || typeof mask !== 'string') return {};
  if (Object.values(data.masks).filter(value => value === mask).length !== 1) return { mask, ambiguous: true };
  const matches = data.snapshots.filter(row => row.mask === mask && row.iso_currency_code === 'USD' &&
    ['checking', 'savings'].includes(row.subtype));
  if (matches.length !== 1) return { mask, ambiguous: matches.length > 1 };
  const row = matches[0];
  const item = data.items.find(entry => entry.id === row.plaid_item_id);
  const fresh = item?.status === 'active' && !item.error_code && item.last_synced_at === row.synced_at;
  const amount = row.available_cents ?? row.current_cents;
  const valid = Number.isSafeInteger(amount) && Date.now() - Date.parse(row.synced_at) <= 48 * 3600000;
  return { mask, row, amount, usable: Boolean(fresh && valid) };
}

// Hydration is an overlay on a decrypted copy. Never write bank observations into the plan.
export function hydrateBalances(plan, bank) {
  const display = { ...plan };
  const matched = {};
  for (const field of Object.keys(accounts)) {
    const info = match(bank.data, field);
    info.live = info.usable && !bank.manual.has(field);
    if (info.live) display[field] = info.amount;
    matched[field] = info;
  }
  return { display, matched };
}

export function openingPlan(display, live) {
  if (!live) return display;
  // Live checking already includes posted cash. Back it out of the starting
  // amount so the canonical bridge applies the receipt and transfer once.
  const postedDelta = bridge(display).posted - display.checking;
  return { ...display, checking: display.checking - postedDelta };
}

export function combined(model) {
  return model.checking + model.weekly + model.partner;
}

export function syncLabel(data, now = Date.now()) {
  if (!data) return 'Arvest sync unavailable';
  if (!data.configured) return 'Plaid Ready (Keys Pending)';
  if (!data.items.length) return 'Arvest · Ready to link';
  if (data.items.some(item => item.status === 'login_required')) return 'Arvest · Reconnect required';
  if (data.items.some(item => item.status !== 'active' || item.error_code)) return 'Arvest · Check connection';
  const latest = Math.max(...data.items.map(item => Date.parse(item.last_synced_at)));
  if (!Number.isFinite(latest)) return 'Arvest · Awaiting first sync';
  const age = Math.max(0, Math.floor((now - latest) / 60000));
  const relative = age < 1 ? 'just now' : age < 60 ? age + ' min ago' : Math.floor(age / 60) + ' hr ago';
  return (age > 2880 ? 'Arvest · Last synced ' : 'Arvest Plaid Live · Synced ') + relative;
}

function receipt(data) {
  if (!data.configured) return 'Bank linking will be available once the secure connection is configured.';
  if (data.items.some(item => item.error_code === 'ARVEST_REQUIRED')) return 'Choose Arvest Bank when linking.';
  const results = data.results ?? [];
  if (results.includes('failed')) return 'Sync incomplete. Check your bank connection before retrying.';
  if (results.includes('rate_limited')) return 'Live bank pings are limited to once every 15 minutes.';
  if (results.includes('busy')) return 'Another device is syncing. Check again shortly.';
  if (results.includes('cached')) return 'Showing the last sync. Standard refreshes are available every 30 minutes.';
  if (data.items.length && !Object.keys(data.masks ?? {}).length) return 'Account matching is unavailable.';
  if (results.includes('synced')) return 'Bank records refreshed.';
  return '';
}

export function bankSession(scope, signal) {
  const bank = { data: null, manual: new Set(), note: '' };
  async function request(command, item) {
    if (command === 'restore') {
      bank.manual.clear();
      bank.note = 'Using matching bank balances where available.';
      return;
    }
    try {
      const data = command === 'link'
        ? await connectBank(scope, signal, item)
        : await invokeBank(scope, signal, command === 'status' ? 'status' : 'sync_balances',
          command === 'ping' ? { realtime_ping: true } : {});
      signal.throwIfAborted();
      if (data) bank.data = data;
      bank.note = data ? receipt(data) : 'Bank linking canceled.';
    } catch (error) {
      if (signal.aborted || error.code === 403) throw error;
      bank.note = 'Bank request unsuccessful. Previous balances retained. Check your connection.';
    }
  }
  return Object.assign(bank, { request });
}
