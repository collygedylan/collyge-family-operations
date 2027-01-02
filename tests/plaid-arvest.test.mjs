import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { bankSession, combined, hydrateBalances, openingPlan, syncLabel } from '../src/services/plaid-arvest.js';
import { invokeBank, openArvest } from '../src/services/plaid-arvest-client.js';
import { bridge } from '../src/services/household-finance-store.js';

const path = new URL('../supabase/migrations/', import.meta.url);
const filename = readdirSync(path).find(file => file.endsWith('_plaid_arvest_vault_sync.sql'));
const sql = readFileSync(new URL(filename, path), 'utf8');
const masks = Object.fromEntries(['checking', 'weekly', 'partner'].map((key, i) => [key, String(i + 1).repeat(4)]));
const item = crypto.randomUUID();
const lease = crypto.randomUUID();
const stamp = new Date().toISOString();

function fixture() {
  const items = [{ id: item, status: 'active', last_synced_at: stamp }];
  const snapshots = Object.values(masks).map((mask, i) => ({
    plaid_item_id: item, mask, subtype: 'checking', iso_currency_code: 'USD', synced_at: stamp,
    available_cents: [0, null, -50][i], current_cents: 100 * (i + 1)
  })).reverse();
  return { configured: true, masks, items, snapshots };
}

test('three masks hydrate independently, preserve zero and negative balances and never modify the saved plan', () => {
  const data = fixture();
  const plan = Object.freeze({ checking: 1, weekly: 2, partner: 3 });
  const manual = new Set();
  const read = () => hydrateBalances(plan, { data, manual }).display;
  assert.deepEqual(read(), { checking: 0, weekly: 200, partner: -50 });
  assert.equal(combined(read()), 150);
  manual.add('checking');
  assert.equal(read().checking, 1);
  data.snapshots.push(data.snapshots[1]);
  assert.equal(read().weekly, 2);
  data.snapshots[0].iso_currency_code = 'EUR';
  assert.deepEqual(read(), plan);
  const blocked = fixture();
  blocked.items[0].status = 'login_required';
  assert.deepEqual(hydrateBalances(plan, { data: blocked, manual }).display, plan);
  assert.match(syncLabel(blocked), /Reconnect/);
  assert.match(syncLabel({ configured: false }), /Keys Pending/);
  assert.match(syncLabel(fixture()), /Synced just now/);
});

test('posted rows and transfer count once against a live opening, preserving manual projections', () => {
  const plan = { checking: 500, weekly: 0, transfer: 50, pooled: true, kept: [], school: 0, average: 0,
    pay: 100, bills: { power: 75, future: 25 }, schedule: [
      { id: 'pay', done: true }, { id: 'power', done: true }, { id: 'future', done: false }
    ] };
  const flow = bridge(openingPlan(plan, true));
  assert.equal(flow.posted, plan.checking);
  assert.equal(flow.balance, plan.checking - 25);
  assert.equal(openingPlan(plan, false), plan);
});

test('only explicit ping opts into a paid request and revoked vault access stops transport', async () => {
  const { signal } = new AbortController();
  const calls = [];
  const invoke = async (name, { body }) => {
    calls.push([name, body]);
    return { data: fixture() };
  };
  const scope = { signal, rights: { vault: true }, client: { functions: { invoke } } };
  const bank = bankSession(scope, signal);
  for (const command of ['status', 'sync', 'ping']) await bank.request(command);
  assert.deepEqual(calls.map(([, body]) => body), [
    { action: 'status' }, { action: 'sync_balances' }, { action: 'sync_balances', realtime_ping: true }
  ]);
  assert.ok(calls.every(([name]) => name === 'plaid-arvest-sync'));
  scope.rights.vault = false;
  await assert.rejects(invokeBank(scope, signal, 'status'), { code: 403 });
  assert.equal(calls.length, 3);
  const urls = [];
  openArvest({ navigator: { userAgent: 'Android' }, location: { assign: url => urls.push(url) } });
  assert.match(urls[0], /^intent:\/\/#Intent;package=com\.arvest\.go;/);
  const ui = ['household-finance-view.js', 'household-finance-arvest.js'];
  for (const file of ui) {
    const source = readFileSync(new URL('../src/views/' + file, import.meta.url), 'utf8');
    assert.doesNotMatch(source, /\p{Extended_Pictographic}|••\d{4}/u);
  }
});

async function setup(db) {
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role bypassrls;
    create schema auth;
    grant usage on schema auth to authenticated;
    create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql stable as
      $$ select current_setting('test.sub')::uuid $$;
    create table user_access (user_id uuid, email text, role text, is_active boolean, can_view_finance_vault boolean);
    grant select on user_access to authenticated;
    create table bank_snapshots(id uuid primary key default gen_random_uuid(), account_name text not null,
      balance numeric(14,2) not null, captured_at timestamptz not null default now());
    create policy bank_admin on bank_snapshots for all to authenticated using (true);
    grant all on bank_snapshots to authenticated;
    create schema cron;
    create function cron.schedule(text,text,text) returns integer language sql as $$select 1$$;
  `);
  await db.exec(sql);
  await db.query(`insert into cfo_plaid_items(id,item_id,encrypted_access_token,token_iv)
    values ($1,'example','opaque','test'),(gen_random_uuid(),'second','opaque','test')`, [item]);
}

async function claims(db) {
  const begin = async (target, paid = false) => {
    const query = 'select cfo_begin_plaid_sync($1,$2,false,$3) result';
    return (await db.query(query, [target, lease, paid])).rows[0].result;
  };
  const other = (await db.query("select id from cfo_plaid_items where item_id = 'second'")).rows[0].id;
  assert.equal(await begin(item, true), 'reserved');
  assert.equal(await begin(item), 'busy');
  assert.equal(await begin(other, true), 'rate_limited');
  const record = { ...fixture().snapshots[0], account_name: 'Synthetic', plaid_account_id: 'sample' };
  const finish = 'select cfo_finish_plaid_sync($1,$2,$3,$4)';
  await assert.rejects(db.query(finish, [item, crypto.randomUUID(), 'test', '[]']), /Expired sync/);
  await db.query(finish, [item, lease, 'test', JSON.stringify([record])]);
  assert.equal(await begin(item), 'cached');
  assert.equal(await begin(item, true), 'rate_limited');
  await db.exec("update cfo_plaid_items set last_ping_at=now()-interval '16 minutes'");
  assert.equal(await begin(other, true), 'reserved');
}

async function access(db, email, role, allowed, count) {
  const id = crypto.randomUUID();
  await db.exec('reset role');
  await db.query('insert into user_access values ($1,$2,$3,true,$4)', [id, email, role, allowed]);
  await db.query("select set_config('test.sub',$1,false)", [id]);
  await db.exec('set role authenticated');
  assert.equal((await db.query('select id from bank_snapshots')).rows.length, count);
  const denied = { code: '42501' };
  await assert.rejects(db.query('select * from cfo_plaid_items'), denied);
  await assert.rejects(db.query('delete from bank_snapshots'), denied);
  await assert.rejects(db.query('select cfo_begin_plaid_sync($1,$2,true,true)', [item, lease]), denied);
}

test('migration enforces two adult readers, service-only tokens, atomic updates and household ping cooldown', async t => {
  const db = new PGlite();
  t.after(() => db.close());
  await setup(db);
  assert.match(sql, /'15 12 \* \* \*'/);
  assert.match(sql, /where exists \(select 1 from public.cfo_plaid_items where status = 'active'\)/);
  await db.exec('set role service_role');
  await claims(db);
  await access(db, 'kid@example.invalid', 'kid', false, 0);
  await access(db, 'other@example.invalid', 'admin', true, 0);
  await access(db, 'collygedylan@gmail.com', 'admin', true, 1);
  await access(db, 'clarissacollyge96@gmail.com', 'admin', true, 1);
  await access(db, 'collygedylan@gmail.com', 'admin', false, 0);
  await db.exec('set role anon');
  await assert.rejects(db.query('select * from cfo_plaid_items'), { code: '42501' });
  await assert.rejects(db.query('select * from bank_snapshots'), { code: '42501' });
});
