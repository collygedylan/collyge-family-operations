import assert from 'node:assert/strict';
import { localBackup } from './boston-local.mjs';
import { test } from 'node:test';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { canAccessBostonTracker, accounts } from '../src/core/family-auth.js';
import { resolveRoute, visibleWorkspaces } from '../src/core/module-registry.js';
import { initialize, command, roles } from '../src/core/boston-commands.js';
import { analyze } from '../src/core/boston-stats.js';
import { central, instant } from '../src/core/boston-dates.js';
import { preview } from '../src/core/boston-verizon.js';
import { reconcile } from '../src/core/boston-events.js';
import { migrateTracker, persistTracker, readTracker } from '../src/core/boston-database.mjs';
import { bundle, packet } from '../src/ui/boston-report.js';

const actor = 'dylan_collyge';
const now = '2027-01-10T00:00:00.000Z';
const contact = (role, i) => ({ role, name: role, numbers: ['212555010' + i] });
const fixture = {
  contacts: roles.map(contact), date: '2026-12-27', time: '21:00',
  title: 'Withdrawal', summary: 'Test exchange'
};
const fresh = () => initialize(fixture, actor, now);
function apply(data, action, values, extra = {}) {
  const form = new FormData();
  for (const [key, value] of Object.entries(values)) form.set(key, value);
  return command(data, action, form, { actor, now, file: null, name: null, ...extra });
}

test('only the mapped accounts reach the private workspace', () => {
  const id = 'boston-tracker';
  for (const { username } of accounts) {
    const authorized = [actor, 'clarissa_collyge'].includes(username);
    assert.equal(canAccessBostonTracker(username), authorized);
    assert.equal(Boolean(resolveRoute('#' + id + '?x', username)), authorized);
    assert.equal(visibleWorkspaces(username).some(route => route.id === id), authorized);
  }
  for (const value of [null, '', 'Dylan', 'Clarissa', 'other', { display_name: 'Dylan' },
    { username: [actor] }, actor + '@@invalid', { username: actor, preview: true }, { username: actor, authenticated: false },
    { username: 'jeff_collyge', handle: actor }, { username: actor, email: 'other@example.test' }]) {
    assert.equal(canAccessBostonTracker(value), false);
  }
  assert.equal(canAccessBostonTracker({ username: actor, display_name: 'Dylan' }), true);
  assert.equal(canAccessBostonTracker({ handle: ' CLARISSA_COLLYGE ' }), true);
  assert.equal(canAccessBostonTracker({ email: 'Dylan_Collyge@example.test' }), true);
  assert.equal(resolveRoute('#' + id), null);
});

function verifySeed(seed) {
  const data = initialize(seed, actor, now);
  assert.equal(initialize(seed, actor, now, data), data);
  assert.equal(data.contacts.length, 4);
  assert.equal(data.messages.length, 1);
  assert.equal(data.incidents.length, 1);
  const [row] = data.messages;
  assert.equal(central(row.event_timestamp), '2026-12-27T21:00:00');
  assert.equal(row.pair, 'FATHER_MOTHER');
  assert.equal(row.was_returned, true);
  assert.equal(row.created_at, now);
  assert.equal(data.incidents[0].linked_comm_id, row.id);
  assert.equal(data.incidents[0].factual_details, row.summary_notes);
  assert.deepEqual(row.flags, ['MOTHER_INITIATED_DURING_PO', 'SCHEDULE_CHANGE_WITHDRAWN']);
  assert.equal(analyze(data, seed.date, seed.date).changes, 1);
}

test('idempotent setup links the dated exchange without backdating creation', () => verifySeed(fixture));

test('private setup, when present, is valid', async t => {
  const input = await readFile(new URL('../server/data/boston-setup.json', import.meta.url), 'utf8').catch(error => {
    if (error.code === 'ENOENT') return null;
    throw error;
  });
  if (!input) return t.skip('Device-local setup not installed');
  verifySeed(JSON.parse(input));
});

const bill = [
  'Wireless Number,Date,Time,Number,Direction,Type,Minutes',
  '2125550100,12/24/26,9:12 AM,2125550101,Outgoing,Call,0',
  '2125550101,12/24/26,9:12 AM,2125550100,Incoming,Call,0',
  '2125550101,12/24/26,9:45 AM,2125550100,Outgoing,Call,3',
  '2125550101,12/24/26,10:04 AM,2125550102,Sent,Text,',
  '2125550101,12/24/26,10:09 AM,2125550102,Received,Text,',
  '2125550100,12/24/26,10:13 AM,2125550103,Outgoing,Call,4',
  '2125550103,12/24/26,10:18 AM,2125550101,Outgoing,Call,0',
  '2125550103,12/24/26,10:20 AM,2125550102,Outgoing,Call,4',
  '2125550100,12/24/26,10:27 AM,2125550102,Incoming,Call,4'
].join('\n');

test('multi-line dedupe, skipped internal traffic, callback and reply direction', () => {
  const { contacts } = fresh();
  const { rows, skipped, issues } = preview(bill, '', contacts, [], actor);
  assert.deepEqual(issues, []);
  assert.equal(skipped, 2);
  assert.equal(rows.length, 7);
  assert.equal(new Set(rows.map(row => row.pair)).size, 5);
  assert.equal(preview(bill, '', contacts, rows, actor).rows.length, 0);
  const results = reconcile(rows, [], Date.parse(now)).reverse();
  assert.equal(results[0].response_delay_minutes, 33);
  assert.equal(results[1].duration_seconds, 180);
  assert.equal(results[2].response_delay_minutes, 5);
  assert.equal(results[4].was_returned, false);
  assert(results[4].flags.includes('UNRETURNED_24H'));
  const data = apply(fresh(), 'confirm', { [rows[0].id]: 'on', ['status-' + rows[0].id]: 'DECLINED_OR_BLOCKED' }, { rows });
  assert.equal(data.messages.length, 2);
  assert.equal(data.messages[1].status, 'DECLINED_OR_BLOCKED');
});

test('single line aliases, tab-separated and pasted rows, inconsistent inputs excluded', () => {
  const { contacts } = fresh();
  contacts[2].numbers.push('2125550188');
  const text = 'Date\tTime\tNumber\tType\tMinutes\n12/23/2026\t10:34 PM\t+1 (212) 555-0188\tIncoming\t0';
  const item = preview(text, 'CHILD', contacts, [], actor).rows[0];
  assert.equal(item.status, 'MISSED');
  assert.equal(item.initiator, 'MOTHER');
  assert.equal(preview(text, '', contacts, [], actor).issues.length, 1);
  const line = '12/23/26 10:43 PM 212-555-0188 Outgoing Call 7';
  const next = preview(line, 'CHILD', contacts, [], actor).rows[0];
  assert.equal(reconcile([item, next], [], Date.parse(now))[1].response_delay_minutes, 9);
  next.event_timestamp = instant('2026-12-24T22:35');
  assert.equal(reconcile([item, next], [], Date.parse(now))[1].was_returned, false);
  assert.equal(reconcile([item], [], Date.parse(item.event_timestamp))[0].was_returned, null);
  assert.throws(() => instant('2026-03-08T02:05'));
});

const first = { log_date: '2026-12-23', overnight_with: 'US', schedule_status: 'NORMAL', hours_with_us: 12 };

function ledger() {
  let data = apply(fresh(), 'days', { ...first, to: '2026-12-25' });
  data = apply(data, 'days', { ...first, log_date: '2026-12-24', overnight_with: 'MOM' });
  data = apply(data, 'days', { ...first, log_date: '2026-12-26', overnight_with: 'MOM' });
  data = apply(data, 'order', { title: 'Test', doc_type: 'DIVORCE_DECREE', status: 'ACTIVE', pct: 40 });
  const expense = { expense_date: '2026-12-27', description: '=1+2', category: 'SCHOOL_SUPPLIES' };
  data = apply(data, 'expense', { ...expense, amount: 13.50, shared: 'on', pct: 50, paid: 1 });
  data = apply(data, 'expense', { ...expense, category: 'CHILD_SUPPORT_PAID', amount: 600 });
  data = apply(data, 'expense', { ...expense, category: 'LEGAL_DEFENSE', amount: 80 });
  data.messages.push(...preview(bill, '', data.contacts, [], actor).rows);
  return data;
}

test('overnights, variance, split cents, zero-contact days, neutral packet and CSV safety', async () => {
  const data = ledger();
  assert.throws(() => apply(data, 'days', { ...first, hours_at_school: 13 }), /24/);
  const updated = apply(data, 'days', first, { actor: 'clarissa_collyge', now: '2027-01-12T00:00:00Z' });
  assert.equal(updated.days[0].logged_by, actor);
  assert.equal(updated.days[0].created_at, now);
  const s = analyze(data, '2026-12-23', '2026-12-27');
  assert.deepEqual([s.us.silent, s.mom.silent, s.actual, s.variance], [2, 1, 50, 10]);
  assert.deepEqual([s.money.direct, s.money.balance, s.money.support, s.money.legal], [1350, 575, 60000, 8000]);
  const reimbursed = apply(data, 'reimburse', { id: data.expenses[0].id, paid: 6.75 });
  assert.equal(analyze(reimbursed, s.start, s.end).money.balance, 0);
  assert(packet(s).includes(now));
  assert((await bundle(s).text()).includes("'=1+2"));
});

const ordered = rows => rows.sort((a, b) => a.id.localeCompare(b.id));

test('PGlite migration, private account check, upsert and immutable origin', async () => {
  const db = new PGlite();
  try {
    await migrateTracker(db);
    await migrateTracker(db);
    const data = ledger();
    assert.throws(() => readTracker(db, 'jeff_collyge'), /denied/);
    await persistTracker(db, actor, data);
    await persistTracker(db, actor, data);
    const snapshot = await readTracker(db, actor);
    for (const name of Object.keys(data)) {
      assert.deepEqual(ordered(snapshot[name]), ordered(data[name]));
    }
    await assert.rejects(db.query('UPDATE boston_time_logs SET created_at=now()'), /immutable/);
    await assert.rejects(db.query('UPDATE boston_time_logs SET hours_at_school=24'), /check constraint/);
  } finally {
    await db.close();
  }
});

test('loopback mirror rejects cross-origin, public, GET and unapproved accounts', async () => {
  const host = '127.0.0.1:4173';
  const headers = { host, origin: 'http://' + host, 'x-tracker-actor': actor, 'content-type': 'application/octet-stream' };
  async function submit(method, overrides) {
    let saved = false;
    const res = {
      writeHead(code) {
        this.status = code;
        return this;
      },
      end() {}
    };
    const req = { method, headers: { ...headers, ...overrides }, socket: { localPort: 4173 } };
    await localBackup(req, res, async () => { saved = true; });
    return [res.status, saved];
  }
  assert.deepEqual(await submit('POST', {}), [204, true]);
  for (const change of [{ origin: 'http://example.test' }, { host: 'example.test' }, { 'x-tracker-actor': 'boston_collyge' }]) {
    assert.deepEqual(await submit('POST', change), [403, false]);
  }
  assert.deepEqual(await submit('GET', {}), [403, false]);
});
