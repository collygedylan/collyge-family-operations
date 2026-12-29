import { auth, savedLogin, isHouseholdFinanceAuthorized, isManager } from './family-auth.js';
import { resolveAccess } from './access-matrix.js';
import { subscribe } from './cfo-data-client.js';
import { devicePin } from './finance-pin.js';
import { loadFinance, privateEndpoint } from '../services/finance-source.js';
import { sampleReport } from './finance-report.js';

export function financeAdmin(ctx) {
  const { username, preview } = ctx.state;
  const login = savedLogin();
  return !preview && !ctx.signal.aborted && ctx.route.viewer === username && login?.username === username &&
    login?.user.role === 'SUPER_ADMIN' && isManager(username) && isHouseholdFinanceAuthorized(username);
}

async function authorize(ctx) {
  if (!financeAdmin(ctx)) throw Error('Admin sign-in required.');
  const username = ctx.state.username;
  const { users, rules } = await auth.readAccess();
  const admin = users.find(row => row.username === username && row.role === 'SUPER_ADMIN');
  if (!financeAdmin(ctx) || !admin || resolveAccess(rules, username, admin.role, 'personal_finance') === 'HIDDEN') {
    throw Error('Finance access denied.');
  }
}

function lifecycle(ctx, lock) {
  const { signal } = ctx;
  const unsubscribe = subscribe(() => {
    if (!financeAdmin(ctx)) lock();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') lock();
  }, { signal });
  window.addEventListener('pagehide', lock, { signal });
  window.addEventListener('cfo-sign-out', lock, { signal });
  signal.addEventListener('abort', () => {
    unsubscribe();
    lock();
  }, { once: true });
}

export function financeSession(ctx, render) {
  if (!financeAdmin(ctx)) throw Error('Admin sign-in required.');
  const pin = devicePin(ctx.state.username);
  let access, controller, timer;
  function lock() {
    clearTimeout(timer);
    controller?.abort();
    access = undefined;
    if (!ctx.signal.aborted) render({ locked: true, setup: !pin.configured() });
  }
  function valid(signal) {
    return !signal.aborted && document.visibilityState === 'visible' && financeAdmin(ctx);
  }
  async function unlock(value, confirmation) {
    controller?.abort();
    controller = new AbortController();
    const { signal } = controller;
    await authorize(ctx);
    const result = await pin.unlock(value, confirmation, () => valid(signal));
    if (!valid(signal)) return;
    access = result;
    timer = setTimeout(lock, Math.min(300000, Math.max(0, savedLogin().expires_at - Date.now())));
    render({ configured: Boolean(access.endpoint) });
    if (access.endpoint) await refresh();
  }
  async function refresh(input) {
    if (!access || !valid(controller.signal)) return lock();
    const { signal } = controller;
    const endpoint = privateEndpoint(input ?? access.endpoint);
    const report = await loadFinance(endpoint, signal);
    if (!valid(signal)) return;
    if (input != null) {
      await access.store(endpoint);
      if (!valid(signal)) return;
      access.endpoint = endpoint;
    }
    render({ configured: true, report });
  }
  async function disconnect() {
    if (!access || !valid(controller.signal)) return lock();
    const { signal } = controller;
    await access.store('');
    if (!valid(signal)) return;
    access.endpoint = '';
    render({ configured: false });
  }
  function preview(show) {
    if (!access || !valid(controller.signal) || access.endpoint) return lock();
    render({ configured: false, sample: show, report: show ? sampleReport() : null });
  }
  lifecycle(ctx, lock);
  return { lock, unlock, refresh, disconnect, preview };
}
