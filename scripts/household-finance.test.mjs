import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { accounts, roleOf } from '../src/core/family-auth.js';
import { launcherModules, visibleWorkspaces } from '../src/core/module-registry.js';
import { householdLink } from '../src/views/hub-view.js';
import { privateVaultSync } from '../src/services/private-vault-sync.js';
import { mountView } from '../src/views/household-finance-view.js';
import {
  allocation, bridge, canOpen, createVault, deriveVaultKey, importPlan, lockVault, monthly, seal, unseal
} from '../src/services/household-finance-store.js';

const owners = ['dylan_collyge', 'clarissa_collyge'];
const route = 'household-finance';

function context(username) {
  return { state: { username }, route: { viewer: username }, signal: new AbortController().signal };
}

test('only household members get the Hub link and direct mount, with no public search or launcher entry', async () => {
  const invalid = [null, undefined, '', 'guest', 'manager', 'dylan_collyge_2', 'clarissa_collyge '];
  for (const name of [...accounts.map(a => a.username), ...invalid]) {
    const allowed = owners.includes(name);
    assert.equal(canOpen(name), allowed);
    assert.equal(householdLink(name), allowed ? '#hub?tab=' + route : null);
    assert.equal(launcherModules(name).some(item => item.id === route), false);
    assert.equal(visibleWorkspaces(name).some(item => item.id === route), false);
    if (!allowed) await mountView(Object.freeze({}), context(name));
  }
  const ctx = context(owners[0]);
  ctx.route.viewer = owners[1];
  await mountView(Object.freeze({}), ctx);
});

test('AES-GCM authenticates the plan, randomizes saves and rejects another key', async () => {
  const key = await deriveVaultKey(crypto.randomUUID());
  const plan = { notes: 'private household note ••' };
  const first = await seal(plan, key);
  assert.equal(key.key.extractable, false);
  assert.equal(first.includes(plan.notes), false);
  assert.notEqual(first, await seal(plan, key));
  assert.deepEqual(await unseal(first, key), plan);
  const other = await deriveVaultKey(crypto.randomUUID(), key.salt);
  await assert.rejects(unseal(first, other), { name: 'OperationError' });
  const row = JSON.parse(first);
  row.data = (row.data.startsWith('A') ? 'B' : 'A') + row.data.slice(1);
  await assert.rejects(unseal(JSON.stringify(row), key), { name: 'OperationError' });
  await assert.rejects(deriveVaultKey(''), /12 characters/);
});

function synthetic() {
  return {
    average: 500000, school: 310000, pay: 230000, pooled: true, split: 0,
    fixed: 400000, slim: 360000, living: 150000, cap: 30000, checking: -10000,
    transfer: 0, weekly: -20000, bills: { first: 300000, second: 315000 },
    schedule: ['pay', 'first', 'double', 'second', 'cure', 'groceries', 'last']
      .map(id => ({ id, beforePayday: id === 'first', done: false })),
    subscriptions: 105677, kept: [{ cost: 31000 }, { cost: 10102 }],
    floor: 150000, emergency: 100000, block: 0, flowers: 0
  };
}

test('bridge accounts for deficits once, separates posted and projected and enforces the floor', () => {
  const p = synthetic();
  const summary = monthly(p);
  assert.equal(summary.kept, 41102);
  assert.equal(p.subscriptions - summary.kept, 64575);
  const flow = bridge(p);
  assert.deepEqual([flow.received, flow.spent, flow.balance], [1000000, 780000, 220000]);
  assert.equal(flow.gap, 80000);
  assert.equal(allocation(p, flow.posted).budget, 0);
  p.schedule[0].done = true;
  assert.equal(bridge(p).posted, 220000);
  assert.equal(bridge(p).balance, flow.balance);
  assert.equal(allocation(p, bridge(p).posted).budget, summary.conservative - p.emergency);
  p.pooled = false;
  assert.equal(monthly(p).income, p.average);
  assert.equal(bridge(p).balance, flow.balance - p.school);
  p.split = 40000;
  assert.equal(monthly(p).income, p.average + p.split);
  assert.throws(() => importPlan('not a planning file'));
});

function privateBook() {
  let rows = [];
  const context = vm.createContext({
    require_: (condition, reason) => assert.ok(condition, reason),
    readRows_: () => rows,
    upsert_: (db, tab, records) => { rows = records; }
  });
  vm.runInContext(readFileSync(new URL('../apps-script/cfo-sheets-db/Vault.gs', import.meta.url), 'utf8'), context);
  const db = { getSheetByName: () => true };
  return {
    read: () => context.householdPlan_(db, {}, true).rows,
    write: row => context.householdPlan_(db, { rows: [row] }, false)
  };
}

test('private sheet rejects plaintext, second initialization, stale revisions and key replacement', async () => {
  const book = privateBook();
  const key = await deriveVaultKey(crypto.randomUUID());
  const first = { id: 'turnaround', payload: await seal(synthetic(), key), previous: null };
  assert.throws(() => book.write({ ...first, payload: '{}' }), /invalid_plan/);
  book.write(first);
  assert.deepEqual(Object.keys(book.read()[0]), ['id', 'payload']);
  const update = { ...first, payload: await seal(synthetic(), key) };
  assert.throws(() => book.write(update), /stale_plan/);
  update.previous = JSON.parse(first.payload).iv;
  const other = await deriveVaultKey(crypto.randomUUID());
  const replacement = await seal(synthetic(), other);
  assert.throws(() => book.write({ ...update, payload: replacement }), /invalid_plan/);
  book.write(update);
  assert.throws(() => book.write(update), /stale_plan/);
  assert.deepEqual(await unseal(book.read()[0].payload, key), synthetic());
});

function sheets(username, data) {
  const session = { user: { username, role: roleOf(username) }, session_token: crypto.randomUUID(), expires_at: Date.now() + 60000 };
  const request = async (action, body) => {
    assert.equal(body.tab, 'Household_Finance');
    if (data.error) throw data.error;
    if (action === 'private_vault_write' && !data.refuse) data.rows = structuredClone(body.rows);
    else assert.ok(['private_vault_read', 'private_vault_write'].includes(action));
    return { rows: data.rows };
  };
  return privateVaultSync({ session: () => session, request });
}

test('shared private transport verifies writes and rejects stale, unconfirmed and revoked changes', async t => {
  const cache = new Map();
  const storage = { getItem: k => cache.get(k), setItem: (k, v) => cache.set(k, v), removeItem: k => cache.delete(k) };
  globalThis.sessionStorage = storage;
  t.after(() => { delete globalThis.sessionStorage; });
  const code = crypto.randomUUID();
  const key = await deriveVaultKey(code);
  const payload = await seal(synthetic(), key);
  const data = { rows: [{ id: 'turnaround', payload }] };
  const ctx = context(owners[0]);
  const transport = sheets(owners[0], data);
  const vault = createVault(ctx, transport);
  await vault.load();
  await vault.open(code);
  await vault.edit('notes', 'private text');
  assert.equal(data.rows[0].payload.includes('private text'), false);
  assert.equal([...cache.values()].join('').includes('private text'), false);
  assert.ok(cache.size);
  data.error = Object.assign(Error('offline'), { code: 0 });
  const local = createVault(ctx, transport);
  assert.equal((await local.load()).offline, true);
  assert.equal((await local.open()).notes, 'private text');
  await assert.rejects(local.edit('notes', 'offline'), /Reconnect/);
  data.error = Object.assign(Error('forbidden'), { code: 403 });
  await assert.rejects(createVault(ctx, transport).load(), /forbidden/);
  delete data.error;
  const second = createVault(ctx, transport);
  assert.equal((await second.load()).resume, true);
  assert.equal((await second.open()).notes, 'private text');
  data.refuse = true;
  await assert.rejects(second.edit('notes', 'lost'), /not confirmed/);
  data.refuse = false;
  data.rows[0].payload = payload;
  await assert.rejects(second.edit('notes', 'conflict'), /Another device/);
  lockVault();
  await assert.rejects(second.edit('notes', 'revoked'), /session ended/);
  const other = createVault(context(owners[1]), sheets(owners[1], data));
  assert.equal((await other.load()).resume, false);
  assert.deepEqual(await other.open(code), synthetic());
  lockVault();
});
