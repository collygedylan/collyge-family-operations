import { workspaceTables, saveWorkspace } from '../src/services/family-workspace.js';
import { validateRows } from '../src/services/workspace-records.js';
import { hydratePlan } from '../src/core/seed-blueprint-data.js';
import { resolveCanonicalFarmRow } from '../src/engine/canonical-farm-row.js';
import { logZoneChange } from '../src/engine/dynamic-cutting-engine.js';
import { accounts } from '../src/core/family-auth.js';

import { readFileSync } from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { inventorySnapshot } from '../src/core/inventory-store.js';
import { stockCatalog } from '../src/core/stockroom-overview.js';
import { visibleItems } from '../src/engine/inventory-catalog.js';
import { familyInventory, stockMutation } from '../src/services/inventory-persistence.js';
import { reorderUrl, stores } from '../src/services/hub-portals.js';
import { deriveVaultKey, seal, unseal, vaultEnvelope, vaultPayload } from '../src/services/household-finance-store.js';
import { requestBanner } from '../src/views/hub-view.js';
import {
  accountRows, addMember, changeAccess, decideItem, editableFlag, familyAccount, familyAction,
  privileges, requestItem, shoppingLists, todayBriefing
} from '../src/views/family-hub-client.js';

const products = [
  ['6565079', 'Project Source', '2-Piece Caulk Finishing Set', 'LWSC02', 8.98, 'Caulking Tools'],
  ['9023832', 'Kobalt', '1-in Poly Cutter', '56586', 16.98, 'Pipe Cutters'],
  ['2416790', 'General Pipe Cleaners', 'AutoCut 1/2-in Copper Tubing Cutter', 'ATC12', 23.97, 'Pipe Cutters']
];

function catalog() {
  const base = inventorySnapshot();
  const seed = base.items.map(item => ({
    id: item.id, wood_shop: 1, barn: 0, well_house: 0, green_house: 0, other_balances: {}
  }));
  const extra = products.map(([item_number, brand, name, model, unit_price, category]) => ({
    id: crypto.randomUUID(), name, brand, item_number, model, unit_price, category, unit_label: 'units',
    wood_shop: 1, barn: 2, well_house: 3, green_house: 4, other_balances: { 'Storage Bin 2': 5 },
    image_path: './assets/inventory-stock/' + ({ 6565079: 'project-source', 9023832: 'kobalt',
      2416790: 'general-atc12' })[item_number] + '-' + item_number + '.webp'
  }));
  return familyInventory(base, [...seed, ...extra]);
}

test('114 distinct products keep four buildings, separate bin counts and static photos', () => {
  const data = catalog();
  const { items } = data;
  const all = stockCatalog(data, 'ALL');
  assert.equal(visibleItems(data, all, { query: '' }).length, 114);
  assert.equal(items.length, 114);
  for (const item of items) {
    const image = readFileSync(item.stock_photo_url.split('?')[0]);
    assert.equal(image.toString('ascii', 8, 12), 'WEBP');
    if (item.item_number === '9023832') assert.ok(image.length < 65000);
  }
  assert.equal(new Set(items.map(item => item.id)).size, 114);
  for (const [number, brand, , model, price] of products) {
    const item = items.find(row => row.item_number === number);
    assert.equal(visibleItems(data, all, { query: number })[0].item.id, item.id);
    assert.equal(item.unit_price, price);
    assert.equal(item.qty_on_hand, 15);
    assert.equal(item.location_balances['Storage Bin 2'], 5);
    assert.match(item.stock_photo_url, /^\.\/assets\/inventory-stock\/.*\.webp$/);
    for (const store of stores) {
      const url = new URL(reorderUrl(store, item));
      const [term] = url.searchParams.values();
      assert.ok(term.includes(brand) && term.includes(model) && term.includes(number));
      assert.ok(term.includes('Cutter') || term.includes('Finishing Set'));
      assert.doesNotMatch(term, /fixture/);
    }
  }
});

test('count mutation carries the complete previous balance for atomic ledger writes', () => {
  const data = catalog();
  const item = data.items.at(-1);
  const { args } = stockMutation(data, 'step', { id: item.id, delta: -1, to: 'Barn' });
  assert.equal(args.stock_id, item.id);
  assert.deepEqual(args.expected, item.location_balances);
  assert.deepEqual(args.replacement, { ...args.expected, Barn: 1 });
  assert.equal(item.qty_on_hand, 15);
  assert.throws(() => familyInventory(data, []), /available/);
});

function member(username, role) {
  return {
    user_id: familyAccount(username), email: username + '@example.invalid', role, is_active: true,
    can_view_finance_vault: true, can_approve_shopping: true, can_manage_user_access: true
  };
}

function session(username, role) {
  const person = member(username, role);
  const items = [];
  const change = async (table, rows) => {
    assert.equal(table, 'shopping_items');
    items.push(...rows);
  };
  return {
    person, rights: privileges(person, username), tables: { shopping_items: items },
    signal: new AbortController().signal, sync: { change }
  };
}

test('kid requests stay pending and cannot use parent or access commands', async () => {
  const kid = session('boston_collyge', 'kid');
  await requestItem(kid, { item_name: ' <Milk> ', category: 'staple', status: 'approved' });
  const [item] = kid.tables.shopping_items;
  assert.equal(item.status, 'pending_approval');
  assert.equal(item.category, 'one_off');
  await assert.rejects(requestItem(kid, { item_name: '<milk>' }), /Already/);
  const html = requestBanner([item], kid.rights.approve);
  assert.match(html, /Waiting for Parent Approval/);
  assert.match(html, /&lt;Milk&gt;/);
  assert.doesNotMatch(html, /<Milk>|data-act/);
  await assert.rejects(decideItem(kid, item.id, 'approved'), /denied/);
  await assert.rejects(familyAction(kid, 'trigger-muse-order'), /denied/);
  await assert.rejects(familyAction(kid, 'daily-briefing'), /denied/);
  await assert.rejects(addMember(kid, {}), /denied/);
  await assert.rejects(changeAccess(kid, kid.person.email, 'is_active', true), /denied/);
});

test('admin list separates pending, trip and staple rows and excludes closed requests', async () => {
  const scope = session('dylan_collyge', 'admin');
  await requestItem(scope, { item_name: 'Bread', category: 'staple' });
  await requestItem(scope, { item_name: 'Apples' });
  const extra = ['pending_approval', 'purchased', 'denied'].map(status => ({ status, item_name: status }));
  const lists = shoppingLists([...scope.tables.shopping_items, ...extra]);
  assert.equal(lists.one_off.length, 1);
  assert.equal(lists.staple.length, 1);
  assert.equal(lists.pending.length, 1);
  const banner = requestBanner(lists.pending, scope.rights.approve);
  assert.match(banner, /Boston's Requests Needing Approval/);
  assert.match(banner, />Approve</);
  assert.match(banner, />Deny</);
  assert.equal(editableFlag(scope, scope.person, 'is_active'), false);
  assert.equal(editableFlag(scope, scope.person, 'can_edit_drive_mode'), true);
  const kid = member('boston_collyge', 'kid');
  assert.equal(editableFlag(scope, kid, 'can_view_finance_vault'), false);
});

test('today follows Central time across midnight and respects the current briefing column', () => {
  const rows = [
    { briefing_date: '2027-01-02', summary_markdown: 'Saturday' },
    { briefing_date: '2027-01-01', body: 'Friday' }
  ];
  assert.equal(todayBriefing(rows, new Date('2027-01-02T05:59:59Z')), 'Friday');
  assert.equal(todayBriefing(rows, new Date('2027-01-02T06:00:00Z')), 'Saturday');
  assert.equal(todayBriefing(rows, new Date('2027-01-03T06:00:00Z')), '');
});

test('finance requires a matching, active adult account with a vault grant', async () => {
  for (const username of ['dylan_collyge', 'clarissa_collyge']) {
    const person = member(username, 'admin');
    assert.ok(privileges(person, username).vault);
    assert.equal(privileges({ ...person, is_active: false }, username).vault, false);
    assert.equal(privileges({ ...person, can_view_finance_vault: false }, username).vault, false);
    assert.equal(privileges(person, 'boston_collyge').vault, false);
  }
  assert.equal(privileges(member('boston_collyge', 'admin'), 'boston_collyge').vault, false);
  const user = { id: familyAccount('boston_collyge') };
  const client = { auth: { getUser: async () => ({ data: { user } }) } };
  await assert.rejects(accountRows(client, 'dylan_collyge'), /mismatch/);
});

test('version one encrypted records round-trip unchanged and reject invalid metadata', async () => {
  const key = await deriveVaultKey(crypto.randomUUID());
  const original = await seal({ note: 'local-only test' }, key);
  const row = vaultEnvelope(original);
  assert.equal(row.kdf_iterations, 600000);
  assert.doesNotMatch(JSON.stringify(row), /local-only/);
  assert.equal(vaultPayload(row), original);
  assert.deepEqual(await unseal(vaultPayload(row), key), { note: 'local-only test' });
  assert.throws(() => vaultPayload({ ...row, kdf_iterations: 1 }), /Unsupported/);
  assert.throws(() => vaultPayload({ ...row, iv: '' }), /Invalid/);
});

function farmSession() {
  const updates = [];
  const source = {
    cfo_drive_varieties: [{ id: 'BLUE_DUKE', progress: {} }],
    cfo_drive_rows: [{ id: 'B1-R01', variety_id: 'BLUE_DUKE', zone: 'B1', plant_count: 31, length_ft: 125.5, spacing_ft: 4 }],
    cfo_workspace_rows: [], cfo_que_items: []
  };
  const change = async (table, rows, operation = 'upsert') => {
    updates.push({ table, rows, operation });
    const index = new Map(source[table].map(item => [item.id, item]));
    for (const row of rows) index.set(row.id, { ...index.get(row.id), ...row });
    source[table] = [...index.values()];
  };
  const scope = { sync: { change }, tables: source };
  const getSnapshot = () => hydratePlan(workspaceTables(source, validateRows));
  const upsertRow = (tab, row) => saveWorkspace(scope, tab, [row], { tables: getSnapshot() });
  return { getSnapshot, upsertRow, updates, source };
}

test('field geometry and bought, on-hand and planted counts round trip through the canonical row', () => {
  const session = farmSession();
  const read = () => resolveCanonicalFarmRow({ itemCode: 'BLUE_DUKE' }, session.getSnapshot());
  const log = action => logZoneChange(read(), { action, delta: 1, zone: 'B1' }, accounts[0], session);
  log('bought');
  log('bought');
  log('planted');
  const { funnel, allocations } = read();
  assert.equal(funnel.bought, 2);
  assert.equal(funnel.onHand, 1);
  assert.equal(funnel.planted, 1);
  assert.equal(allocations.find(part => part.zone === 'B1').rows[0].length, 125.5);
  assert.equal(session.updates.length, 3);
  for (const { table, operation, rows } of session.updates) {
    assert.equal(table, 'cfo_drive_varieties');
    assert.equal(operation, 'update');
    assert.deepEqual(Object.keys(rows[0]), ['id', 'progress']);
  }
});

test('Que saves changed tasks only and restores the completion receipt and stable id', () => {
  const session = farmSession();
  const key = 'cfo_que_items_json';
  const items = ['HOLD', 'REQUEST'].map(kind => ({ id: crypto.randomUUID(), kind, reason: kind }));
  const save = () => session.upsertRow('App_Settings', { key, value: JSON.stringify(items) });
  save();
  Object.assign(items[1], { completedAt: '2027-01-02T05:00:00Z', receipt: { confirmed: true } });
  save();
  const last = session.updates.at(-1);
  assert.equal(last.table, 'cfo_que_items');
  assert.equal(last.rows.length, 1);
  assert.equal(last.rows[0].status, 'completed');
  const result = session.getSnapshot().App_Settings.find(row => row.key === key);
  assert.deepEqual(JSON.parse(result.value), items);
});

test('missing order mail settings produce an actionable admin message', async () => {
  const scope = session('dylan_collyge', 'admin');
  scope.client = { functions: { invoke: async () => ({ error: { context: { status: 503 } } }) } };
  await assert.rejects(familyAction(scope, 'trigger-muse-order'), /not configured.*No email sent/);
});

test('network loss during membership revalidation is distinct from signing into a different account', async () => {
  const offline = Object.assign(new Error('Interrupted'), { status: 0 });
  const client = { auth: { getUser: async () => ({ error: offline }) } };
  await assert.rejects(accountRows(client, 'dylan_collyge'), error => error === offline);
  client.auth.getUser = async () => ({ error: { status: 401 } });
  await assert.rejects(accountRows(client, 'dylan_collyge'), /mismatch/);
});
