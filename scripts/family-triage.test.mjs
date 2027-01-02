import { test } from 'node:test';
import assert from 'node:assert/strict';
import { familyAccount, privileges } from '../src/services/family-session.js';
import { permissionKeys, permissionTargets, changeAccess, decideItems } from '../src/services/family-commands.js';
import { permissionGroups } from '../src/views/user-access-view.js';
import { selectedItems, requestBanner } from '../src/views/shopping-view.js';
import { eventPill } from '../src/views/que-workspace-view.js';

const username = 'dylan_collyge';

function member(name, role, active = true) {
  return {
    email: name + '@example.invalid', user_id: familyAccount(name) ?? crypto.randomUUID(),
    display_name: name, role, is_active: active, updated_at: 'original',
    can_manage_user_access: role === 'admin', can_approve_shopping: role === 'admin', can_edit_que: false
  };
}

function account() {
  const person = member(username, 'admin');
  const people = [person, member('clarissa_collyge', 'admin'), member('boston_collyge', 'kid'),
    member('new', 'kid'), member('inactive', 'kid', false), member('other', 'admin')];
  return { username, person, people, rights: privileges(person, username), signal: new AbortController().signal };
}

test('the three permission categories cover every permission once', () => {
  assert.equal(permissionGroups.length, 3);
  assert.deepEqual(permissionGroups.flat().sort(), permissionKeys().sort());
});

test('role cohorts exclude inactive accounts and respect protected grants and self-lockout', () => {
  const scope = account();
  const [self, second, kid, added, inactive, other] = scope.people;
  const adults = { role: 'admin' };
  const kids = { role: 'kid' };
  assert.deepEqual(permissionTargets(scope, adults, 'can_view_finance_vault'), [self, second]);
  assert.deepEqual(permissionTargets(scope, adults, 'can_manage_user_access'), [second, other]);
  assert.deepEqual(permissionTargets(scope, kids, 'can_edit_que'), [kid, added]);
  assert.deepEqual(permissionTargets(scope, kids, 'can_approve_shopping'), []);
  assert.deepEqual(permissionTargets(scope, self.email, 'is_active'), []);
  assert.deepEqual(permissionTargets(scope, inactive.email, 'is_active'), [inactive]);
  assert.deepEqual(permissionTargets(scope, added.email, 'can_edit_que'), [added]);
  assert.deepEqual(permissionTargets(scope, added.email, 'role'), []);
});

function accessClient(scope, conflict) {
  const rows = structuredClone(scope.people);
  const auth = { getUser: async () => ({ data: { user: { id: scope.person.user_id, email: scope.person.email } } }) };
  function from(table) {
    assert.equal(table, 'user_access');
    const where = {};
    let patch;
    return {
      update(change) { patch = change; return this; },
      eq(field, value) { where[field] = value; return this; },
      select() { return this; },
      order() { return this; },
      single() { return this; },
      async throwOnError() {
        if (!patch) return { data: structuredClone(rows) };
        const row = rows.find(item => item.email === where.email);
        if (row.email === conflict || row.updated_at !== where.updated_at) throw Error('changed');
        Object.assign(row, patch);
        return { data: { email: row.email } };
      }
    };
  }
  return { auth, from };
}

test('role save and isolated override use refreshed receipts, including partial failures', async t => {
  const scope = account();
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'sessionStorage');
  Object.defineProperty(globalThis, 'sessionStorage', { value: { setItem() {} }, configurable: true });
  t.after(() => {
    if (descriptor) Object.defineProperty(globalThis, 'sessionStorage', descriptor);
    else delete globalThis.sessionStorage;
  });
  scope.client = accessClient(scope);
  const role = { role: 'kid' };
  const values = () => scope.people.map(row => row.can_edit_que);
  await changeAccess(scope, role, 'can_edit_que', true);
  assert.deepEqual(values(), [false, false, true, true, false, false]);
  await changeAccess(scope, scope.people[3].email, 'can_edit_que', false);
  assert.deepEqual(values(), [false, false, true, false, false, false]);
  scope.client = accessClient(scope, scope.people[1].email);
  await assert.rejects(changeAccess(scope, { role: 'admin' }, 'can_edit_que', true), /not confirmed/);
  assert.deepEqual(values(), [true, false, true, false, false, true]);
  await assert.rejects(changeAccess(scope, role, 'can_view_finance_vault', true), /Protected/);
});

function listScope(receipts) {
  const scope = account();
  const requests = ['pending_approval', 'pending_approval', 'approved', 'approved', 'denied'];
  const shopping_items = requests.map((status, i) => ({ id: String(i), status }));
  const calls = [];
  const query = {
    update(patch) { calls.push(patch); return this; },
    in(field, ids) { calls.push([field, ids]); return this; },
    eq(field, value) { calls.push([field, value]); return this; },
    select() { return this; },
    async throwOnError() { return { data: receipts }; }
  };
  scope.tables = { shopping_items };
  scope.client = { from(table) { assert.equal(table, 'shopping_items'); return query; } };
  scope.sync = { refresh: async tables => calls.push(tables) };
  return { scope, calls };
}

test('bulk actions apply only to the eligible checked subset and require all matching receipts', async () => {
  const choices = new Map([['0', 'pending_approval'], ['1', 'pending_approval'], ['2', 'approved']]);
  assert.deepEqual(selectedItems(choices, 'purchased'), ['2']);
  for (const status of ['approved', 'denied', 'purchased']) {
    const ids = status === 'purchased' ? ['2', '3'] : selectedItems(choices, status);
    const { scope, calls } = listScope(ids.map(id => ({ id, status })));
    await decideItems(scope, ids, status);
    assert.equal(calls[0].status, status);
    assert.equal(Boolean(calls[0].last_purchased_at), status === 'purchased');
    assert.deepEqual(calls.slice(1), [['id', ids], ['status', status === 'purchased' ? 'approved' : 'pending_approval'],
      ['shopping_items']]);
  }
  const { scope, calls } = listScope([{ id: '1', status: 'denied' }]);
  await assert.rejects(decideItems(scope, ['0', '1'], 'denied'), /not confirmed/);
  assert.deepEqual(calls.at(-1), ['shopping_items']);
});

test('stale, closed, duplicate and unauthorized shopping selections cause no writes', async () => {
  const { scope, calls } = listScope([]);
  await assert.rejects(decideItems(scope, ['0', '2'], 'approved'));
  await assert.rejects(decideItems(scope, ['4'], 'purchased'));
  await assert.rejects(decideItems(scope, ['2', '2'], 'purchased'));
  await assert.rejects(decideItems(scope, ['0'], 'purchased'));
  await assert.rejects(decideItems(scope, [], 'approved'));
  scope.rights.approve = false;
  await assert.rejects(decideItems(scope, ['1'], 'denied'), /denied/);
  assert.deepEqual(calls, []);
  const pending = [{ status: 'pending_approval', id: '0', item_name: '<apples>' }];
  assert.doesNotMatch(requestBanner(pending, false), /data-pick|data-decision|<apples>/);
  assert.match(requestBanner(pending, true), /WAITING ON PARENT/);
});

test('Family Events use the Que palette on the Chicago calendar day', () => {
  const colors = ['#7C3AED', '#DC2626', '#16A34A', '#2563EB', '#64748B'];
  for (const [index, color] of colors.entries()) {
    assert.equal(eventPill('2027-01-0' + (4 + index)).color, color);
  }
  assert.match(eventPill('2027-01-05T01:00:00Z').label, /^Mon/);
  assert.match(eventPill('2027-07-06T05:00:00Z').label, /^Tue/);
  assert.equal(eventPill('no date'), undefined);
  assert.equal(eventPill(null), undefined);
});
