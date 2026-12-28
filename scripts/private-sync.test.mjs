import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { state } from '../src/core/state.js';
import { restoreDevice, syncNow, signOut } from '../src/core/cfo-data-client.js';
import { accounts, credentials, moduleAccess, rememberLogin, savedLogin, forgetLogin } from '../src/core/family-auth.js';
import { launcherModules, resolveRoute } from '../src/core/module-registry.js';
import { balances, financeStore } from '../src/core/personal-finance.js';
import { trackerStore } from '../src/core/boston-storage.js';
import { privateVaultSync } from '../src/services/private-vault-sync.js';
import { createSheetsAuthClient } from '../src/services/sheets-auth-client.js';

function memory() {
  const data = new Map();
  return {
    getItem: key => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, value),
    removeItem: key => data.delete(key)
  };
}

function session(index, permissions = {}) {
  return {
    user: accounts[index], must_reset_password: false, session_token: randomBytes(32).toString('base64url'),
    permissions: { personal_finance: 'FULL_EDIT', boston_tracker: 'FULL_EDIT', ...permissions }, expires_at: Date.now() + 60000
  };
}

function device(index) {
  const login = session(index);
  const auth = createSheetsAuthClient();
  auth.resume(login);
  const cache = memory();
  const vault = privateVaultSync(auth, cache);
  return {
    activate() {
      rememberLogin(login);
      state.username = login.user.username;
    },
    tracker: () => trackerStore(login.user.username, new AbortController().signal, vault),
    finance: () => financeStore(login.user.username, new AbortController().signal, vault)
  };
}

function setup(t) {
  const tables = new Map();
  const storage = memory();
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: storage });
  t.after(() => {
    forgetLogin();
    state.username = null;
    delete globalThis.localStorage;
  });
  t.mock.method(globalThis, 'fetch', async (_, options) => {
    const { action, tab, rows, session_token } = JSON.parse(options.body);
    assert(session_token && /^(boston|personal_finance)_/.test(tab));
    if (!tables.has(tab)) tables.set(tab, new Map());
    const records = tables.get(tab);
    if (action === 'private_vault_read') return Response.json({ ok: true, rows: [...records.values()] });
    assert.equal(action, 'private_vault_write');
    for (const row of rows) records.set(row.id, row);
    return Response.json({ ok: true, written: rows.length });
  });
  return tables;
}

function fields(values) {
  const form = new FormData();
  for (const [name, value] of Object.entries(values)) form.set(name, value);
  return form;
}

function day(log_date, overnight_with = 'US') {
  return fields({ log_date, overnight_with, hours_with_us: 24, hours_at_school: 0, hours_with_mom: 0, schedule_status: 'NORMAL' });
}

test('independent phone sessions publish distinct tracker rows and refresh without setup or a second password', async t => {
  const tables = setup(t);
  const first = device(0);
  const second = device(1);
  first.activate();
  const a = await first.tracker();
  second.activate();
  const b = await second.tracker();
  await b.save('days', day('2026-12-27'));
  first.activate();
  await a.save('days', day('2026-12-28'));
  await a.refresh();
  assert.equal(a.read().days.length, 2);
  await a.save('days', day('2026-12-27', 'MOM'));
  second.activate();
  await b.refresh();
  assert.equal(b.read().days[0].overnight_with, 'MOM');
  assert.equal(tables.get('boston_time_logs').size, 2);
  assert.throws(() => a.read(), /authorized/);
});

test('personal finance balances use integer cents and exclude unpaid recurring obligations on a second device', async t => {
  setup(t);
  const first = device(0);
  first.activate();
  const a = await first.finance();
  await a.save('accounts', fields({ name: 'Checking', amount: '20.99' }));
  const account = a.read().data.accounts[0].id;
  const payment = { account, date: '2026-12-27', name: 'Test' };
  await a.save('ledger', fields({ ...payment, type: 'Income', amount: '5.70' }));
  await a.save('ledger', fields({ ...payment, type: 'Expense', amount: '1.20' }));
  await a.save('recurring', fields({ ...payment, amount: '7.50', day: 14 }));
  const second = device(1);
  second.activate();
  const b = await second.finance();
  assert.throws(() => a.read(), /FORBIDDEN/);
  assert.equal(balances(b.read().data)[0].balance, 2549);
  assert.equal(b.read().data.recurring[0].day, 14);
  state.permissions = { ...state.permissions, personal_finance: 'VIEW_ONLY' };
  await assert.rejects(b.save('accounts', fields({ name: 'Blocked', amount: '10' })), /View only/);
});

test('expired and reset-only tokens cannot boot, hidden modules fail closed across aliases and launchers', t => {
  setup(t);
  assert.throws(() => credentials({ ...session(0), expires_at: 1 }), /sign_in/);
  assert.throws(() => credentials({ ...session(0), must_reset_password: true }), /sign_in/);
  const login = session(0, { personal_finance: 'HIDDEN', stockroom: 'VIEW_ONLY', av: 'HIDDEN', drive_mode: 'FULL_EDIT' });
  rememberLogin(login);
  state.username = login.user.username;
  assert.equal(savedLogin().username, state.username);
  for (const id of ['personal-finance', 'household-banking', 'av', 'crop-stand-av']) {
    assert.equal(resolveRoute('#' + id, state.username), null);
    assert(!launcherModules(state.username).some(route => route.id === id));
  }
  assert.equal(moduleAccess(state.username, 'stockroom'), 'VIEW_ONLY');
  assert(resolveRoute('#stockroom', state.username));
  assert.equal(moduleAccess('karen_collyge', 'personal-finance'), 'HIDDEN');
  forgetLogin();
  assert.equal(savedLogin(), null);
});

test('offline recovery retains a cached session while an explicit refusal clears it before pending edits', async t => {
  const storage = memory();
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: storage });
  t.after(() => {
    signOut();
    delete globalThis.localStorage;
  });
  const login = session(2, { que: 'HIDDEN', stockroom: 'VIEW_ONLY' });
  rememberLogin(login);
  const saved = savedLogin();
  const job = 'collyge.data.v1.' + saved.url + ':' + saved.username + ':job:fixture';
  storage.key = () => job;
  storage.length = 1;
  storage.setItem(job, JSON.stringify({ action: 'upsert_row', tab: 'Labor_Logs', rows: [{ id: 'offline', hours: 1 }] }));
  restoreDevice();
  assert.equal(resolveRoute('#que', 'jef_collyge'), null);
  assert.equal(moduleAccess('jef_collyge', 'stockroom'), 'VIEW_ONLY');
  let online = false;
  t.mock.method(globalThis, 'fetch', async (_, init) => {
    assert.equal(JSON.parse(init.body).action, 'bootstrap');
    if (!online) throw TypeError('offline');
    return Response.json({ ok: false, code: 403, error: 'FORBIDDEN' });
  });
  await assert.rejects(syncNow(), /offline/);
  assert(savedLogin());
  online = true;
  await assert.rejects(syncNow(), /FORBIDDEN/);
  assert.equal(savedLogin(), null);
  assert(storage.getItem(job));
});
