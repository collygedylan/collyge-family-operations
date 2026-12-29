import test from 'node:test';
import assert from 'node:assert/strict';
import { openAppPortal } from '../src/services/portalLauncher.ts';
import { portals, stores, reorderUrl, openService } from '../src/services/hub-portals.js';
import { googleDocument, pinnedDocuments } from '../src/services/hub-docs.js';
import { inventorySnapshot } from '../src/core/inventory-store.js';
import { resolveRoute, launcherModules } from '../src/core/module-registry.js';
import { accounts } from '../src/core/family-auth.js';
import { privateEndpoint, loadFinance } from '../src/services/finance-source.js';
import { DEFAULT_SHEETS_WEBAPP_URL } from '../src/core/env-config.js';
import { financeReport } from '../src/core/finance-report.js';
import { devicePin } from '../src/core/finance-pin.js';

test('single portal launcher allowlists HTTPS origins and suppresses opener and referrer', async t => {
  const calls = [];
  globalThis.window = { open: (...args) => calls.push(args) };
  t.after(() => { delete globalThis.window; });
  for (const name of Object.keys(portals)) await openService(name);
  assert.equal(calls.length, 5);
  assert.deepEqual(calls[0], ['https://www.arvest.com/personal/signon/logon', '_blank', 'noopener,noreferrer']);
  for (const bad of ['javascript:alert(1)', 'http://www.amazon.com', 'https://docs.google.com.bad.invalid', 'https://user@www.walmart.com']) {
    await assert.rejects(openAppPortal(bad, 'Link'));
  }
  assert.equal(calls.length, 5);
});

test('all 333 reorder links preserve identifiers, encoding and store-specific fallbacks', () => {
  const { items } = inventorySnapshot();
  assert.equal(items.length, 111);
  assert.equal(stores.length, 3);
  for (const item of items) {
    for (const store of stores) {
      const link = new URL(reorderUrl(store, item));
      assert.equal(link.origin, portals[store].url);
      assert([...link.searchParams.values()][0].length);
    }
  }
  const sample = { item_number: '001', model_number: 'A & B/2', upc: '00002', name: 'Drill #5' };
  assert.equal(new URL(reorderUrl('lowes', sample)).searchParams.get('searchTerm'), '001');
  assert.equal(new URL(reorderUrl('amazon', sample)).searchParams.get('k'), sample.model_number);
  assert.match(reorderUrl('walmart', { ...sample, model_number: null }), /q=00002$/);
  assert.match(reorderUrl('lowes', { name: sample.name }), /Drill%20%235$/);
});

test('pins canonicalize Google editor links, keep sheet tabs and exclude foreign or hidden rows', () => {
  const base = 'https://docs.google.com/spreadsheets/d/sample-sheet';
  const doc = googleDocument(base + '/edit?usp=sharing#gid=12');
  assert.equal(doc.preview, base + '/preview#gid=12');
  assert.equal(googleDocument('https://docs.google.com/document/u/0/d/sample-file/edit').kind, 'Doc');
  for (const bad of ['data:text/plain,hello', base.replace('.com', '.com.invalid'), base + '/export', base.replace('/d/', '/d/e/')]) {
    assert.equal(googleDocument(bad), null);
  }
  assert.equal(pinnedDocuments([doc, { ...doc, hidden: true }, { ...doc, id: 'wrong' }]).length, 1);
});

test('only authenticated admin profiles have a Finance route and launcher tile', () => {
  for (const username of [null, ...accounts.map(item => item.username)]) {
    const allowed = ['dylan_collyge', 'clarissa_collyge'].includes(username);
    assert.equal(Boolean(resolveRoute('#private-finance', username)), allowed);
    assert.equal(launcherModules(username).some(tile => tile.id === 'private-finance'), allowed);
  }
});

test('latest balance history wins and spending uses signed cents and newest transactions', () => {
  const report = financeReport({
    'Balance History': [['Date', 'Account', 'Balance'], ['2026-12-20', 'Checking', '$1,010.10'], ['2026-12-01', 'Checking', 8]],
    Accounts: [{ Account: 'Savings', Balance: '500' }],
    Transactions: [
      { Date: '2026-12-18', Category: 'Farm', Amount: '(1.20)', Account: 'Checking' },
      { Date: '2026-12-19', Category: 'Farm', Amount: -0.10, Account: 'Checking' },
      { Date: '2026-12-21', Category: 'Food', Amount: -10, Account: 'Checking', Institution: 'Other' }
    ]
  });
  assert.deepEqual(report.accounts.map(row => row.amount), [50000, 101010]);
  assert.deepEqual(report.groups.map(group => group.net), [-130, -1000]);
  assert.deepEqual(report.groups[0].totals, [['Farm', -130]]);
  assert.deepEqual(report.recent.map(row => row.amount), [-10, -120]);
  assert.throws(() => financeReport({ Accounts: [], Transactions: [{ Account: 'A', Date: '2020-01-01', Amount: 'bad' }] }));
});

test('finance GET has no family credentials and never accepts the family endpoint', async t => {
  const original = globalThis.fetch;
  t.after(() => { globalThis.fetch = original; });
  const endpoint = 'https://script.google.com/macros/s/test-private-source/exec';
  for (const bad of [DEFAULT_SHEETS_WEBAPP_URL + '?mode=private', 'https://invalid.example/exec', endpoint + '/more']) {
    assert.throws(() => privateEndpoint(bad));
  }
  globalThis.fetch = async (url, options) => {
    assert.equal(url, endpoint);
    assert.equal(options.method, 'GET');
    assert.equal(options.cache, 'no-store');
    assert.equal(options.credentials, 'omit');
    assert.equal(options.body, undefined);
    assert.equal(options.headers, undefined);
    return Response.json({ Accounts: [], Transactions: [] });
  };
  const controller = new AbortController();
  assert.equal((await loadFinance(endpoint, controller.signal)).accounts.length, 0);
  globalThis.fetch = async () => Response.json({ tables: { App_Settings: [], Accounts: [], Transactions: [] } });
  await assert.rejects(loadFinance(endpoint, controller.signal));
});

test('Admin PIN protects the local URL, rejects incorrect input and isolates accounts', async () => {
  const records = new Map();
  const storage = { getItem: key => records.get(key) ?? null, setItem: (key, value) => records.set(key, value) };
  const gate = devicePin('admin-a', storage);
  const active = () => true;
  const pin = String(1000 + crypto.getRandomValues(new Uint16Array(1))[0] % 9000);
  await assert.rejects(gate.unlock('123', '', active));
  await assert.rejects(gate.unlock(pin, '', active));
  const lock = await gate.unlock(pin, pin, active);
  await lock.store('protected-endpoint');
  assert(![...records.values()].join().includes('protected-endpoint'));
  assert(!devicePin('admin-b', storage).configured());
  await assert.rejects(gate.unlock('0000', '', active), /Incorrect/);
  await assert.rejects(gate.unlock(pin, '', () => false), /locked/);
  assert.equal((await gate.unlock(pin, '', active)).endpoint, 'protected-endpoint');
})
