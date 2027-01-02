import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { migrationPath, parseAccess, renderAccess } from './sync-user-access-csv.mjs';

const sql = (await readFile(migrationPath(), 'utf8')).replaceAll('\r\n', '\n');
const csv = await readFile(new URL('../seed/user_access.csv', import.meta.url), 'utf8');
const matrix = parseAccess(csv);
const uid = n => '00000000-0000-4000-8000-00000000000' + n;
const publication = sql.match(/alter publication (\w+) add table/)[1];
const denied = { code: '42501' };
const vaultInsert = "insert into cfo_household_vault (id,ciphertext_payload,iv,salt,format_version) " +
  "values ('test','opaque','iv','salt',1)";

test('CSV columns, role restrictions and generated migration agree', () => {
  assert.equal(renderAccess(sql, matrix), sql);
  assert.match(sql, /create extension if not exists pg_cron with schema extensions;/);
  assert.match(sql, /create extension if not exists pg_net with schema extensions;/);
  assert.throws(() => parseAccess(csv.trim() + '\n' + csv.trim().split('\n')[1]), /duplicate/);
  assert.throws(() => parseAccess(csv.replace('can_edit_av', 'can_edit_av;')), /permission/);
  assert.throws(() => parseAccess(csv.replace('Boston,kid,true', 'Boston,kid,yes')), /boolean/);
  assert.throws(() => parseAccess(csv.replace('Dylan,admin', 'Dylan,kid')), /Admin flag/);
  assert.throws(() => parseAccess(csv.replace('collygedylan@', 'other@')), /vault/);
  const quoted = parseAccess(csv.replace(',Boston,', ',"Boston, B.",'));
  assert.ok(quoted.people.some(r => r.display_name === 'Boston, B.'));
});

async function fixture(db) {
  await db.exec(`
    create schema auth;
    create role anon;
    create role authenticated;
    grant usage on schema auth to authenticated;
    create table auth.users (id uuid primary key, email text unique);
    create function auth.uid() returns uuid language sql stable as
      $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    create publication ${publication};
  `);
  for (const [index, row] of matrix.people.entries()) {
    await db.query('insert into auth.users values ($1,$2)', [uid(index + 1), row.email]);
  }
  // The two hosted extensions are exercised separately on PostgreSQL.
  await db.exec(sql.replace(/^create extension .*;$/gm, ''));
}

async function actor(db, number) {
  await db.exec('reset role');
  await db.query("select set_config('request.jwt.claim.sub', $1, false)", [number ? uid(number) : '']);
  if (number) await db.exec('set role authenticated');
}

async function rows(db, query) {
  return (await db.query(query)).rows;
}

async function schemaChecks(db) {
  const tables = await rows(db, "select rowsecurity from pg_tables where schemaname = 'public'");
  assert.equal(tables.length, 13);
  assert.ok(tables.every(t => t.rowsecurity));
  const changes = await rows(db, 'select tablename from pg_publication_tables order by tablename');
  assert.deepEqual(changes.map(r => r.tablename), [
    'cfo_drive_varieties', 'cfo_que_items', 'cfo_stock_items', 'daily_briefings', 'family_events', 'shopping_items'
  ]);
  const access = sql.slice(sql.indexOf('insert into public.user_access'), sql.indexOf('-- End generated'));
  await db.exec(access);
  const linked = await rows(db, 'select user_id from user_access where user_id is not null');
  assert.equal(linked.length, matrix.people.length);
  await db.exec('set role anon');
  await assert.rejects(db.query('select * from shopping_items'), denied);
  await assert.rejects(db.query('select current_user_role()'), denied);
  await db.exec('reset role');
}

async function authChecks(db) {
  const signup = 'insert into auth.users values ($1,$2)';
  await assert.rejects(db.query(signup, [uid(4), 'outside@example.invalid']), denied);
  await db.exec("insert into user_access (email,display_name,role,is_active) " +
    "values ('other@example.invalid','Other','admin',false)");
  await assert.rejects(db.query(signup, [uid(4), 'other@example.invalid']), denied);
  await db.exec("update user_access set is_active = true where display_name = 'Other'");
  await db.query(signup, [uid(4), 'Other@example.invalid']);
  await assert.rejects(db.query("update auth.users set email = 'new@example.invalid' where id = $1", [uid(4)]), denied);
  await assert.rejects(db.query("update user_access set can_view_finance_vault = true where display_name = 'Other'"),
    { code: '23514' });
  assert.deepEqual(await rows(db, "select user_id from user_access where display_name = 'Other'"), [{ user_id: uid(4) }]);
}

async function adminChecks(db, admin) {
  await actor(db, admin);
  await db.query(vaultInsert);
  await db.exec("insert into bank_snapshots (account_name,balance) values ('test',0);" +
    "insert into household_bills (payee,amount,due_date) values ('test',0,current_date)");
  const [item] = await rows(db, "insert into shopping_items (item_name,category) values ('Rice','staple') returning *");
  assert.equal(item.status, 'approved');
  assert.equal(item.approved_by, uid(admin));
  assert.equal(item.category, 'staple');
  assert.equal((await rows(db, 'select * from user_access')).length, matrix.people.length + 1);
}

async function kidChecks(db, kid, admin) {
  await actor(db, kid);
  assert.deepEqual(await rows(db, 'select role from user_access'), [{ role: 'kid' }]);
  await assert.rejects(db.query("update user_access set role = 'admin'"), denied);
  for (const table of ['household_bills', 'bank_snapshots', 'cfo_household_vault']) {
    assert.deepEqual(await rows(db, 'select * from ' + table), []);
  }
  await assert.rejects(db.query(vaultInsert.replace("'test'", "'blocked'")), denied);
  await assert.rejects(db.query("insert into bank_snapshots (account_name,balance) values ('test',0)"), denied);
  assert.deepEqual(await rows(db, "update cfo_household_vault set salt='test' returning id"), []);
  const [item] = await rows(db, `insert into shopping_items
    (item_name,category,status,added_by,approved_by,last_purchased_at)
    values ('Milk','staple','purchased','${uid(admin)}','${uid(admin)}',now()) returning *`);
  assert.equal(item.status, 'pending_approval');
  assert.equal(item.category, 'one_off');
  assert.equal(item.added_by, uid(kid));
  assert.equal(item.approved_by, null);
  assert.equal(item.last_purchased_at, null);
  assert.deepEqual(await rows(db, "update shopping_items set status='approved' returning id"), []);
  assert.deepEqual(await rows(db, 'delete from shopping_items returning id'), []);
  assert.equal((await rows(db, 'select * from shopping_items')).length, 2);
}

async function secondAdminChecks(db, admin) {
  await actor(db, 4);
  assert.deepEqual(await rows(db, 'select * from cfo_household_vault'), []);
  assert.equal((await rows(db, 'select * from household_bills')).length, 1);
  assert.deepEqual(await rows(db, 'delete from shopping_items returning id'), []);
  await actor(db, admin);
  const [vault] = await rows(db, "update cfo_household_vault set salt='new' returning updated_by");
  assert.equal(vault.updated_by, uid(admin));
  await assert.rejects(db.query('delete from cfo_household_vault'), denied);
  const [milk] = await rows(db, "update shopping_items set status='approved' where item_name='Milk' returning *");
  assert.equal(milk.approved_by, uid(admin));
  const purchased = await rows(db, `update shopping_items set status='purchased',last_purchased_at=now()
    where status='approved' returning status,last_purchased_at`);
  assert.equal(purchased.length, 2);
  assert.ok(purchased.every(item => item.status === 'purchased' && item.last_purchased_at));
  assert.equal((await rows(db, 'delete from shopping_items returning id')).length, 2);
}

async function inactiveChecks(db, admin) {
  await actor(db);
  await db.query('update user_access set is_active=false where user_id=$1', [uid(admin)]);
  await actor(db, admin);
  const [result] = await rows(db, "select current_user_role() as role, user_can('can_view_finance_vault') as vault");
  assert.deepEqual(result, { role: null, vault: false });
  assert.deepEqual(await rows(db, 'select * from cfo_household_vault'), []);
  await assert.rejects(db.query("insert into shopping_items(item_name) values ('Milk')"), denied);
}

test('RLS and triggers enforce access for each identity', async () => {
  const db = new PGlite();
  const find = name => matrix.people.findIndex(r => r.display_name === name) + 1;
  try {
    await fixture(db);
    await schemaChecks(db);
    await authChecks(db);
    await adminChecks(db, find('Dylan'));
    await kidChecks(db, find('Boston'), find('Dylan'));
    await secondAdminChecks(db, find('Clarissa'));
    await inactiveChecks(db, find('Dylan'));
  } finally {
    await db.close();
  }
});
