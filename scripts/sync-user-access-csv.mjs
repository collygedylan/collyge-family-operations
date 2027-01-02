import { readFile, writeFile } from 'node:fs/promises';
import { globSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const seed = new URL('../seed/user_access.csv', import.meta.url);
export function migrationPath() {
  const files = globSync('*/migrations/20270102000001_collyge_family_ops_core.sql', {
    cwd: new URL('../', import.meta.url)
  });
  if (files.length !== 1) throw Error('Expected one family core migration');
  return new URL('../' + files[0].replaceAll('\\', '/'), import.meta.url);
}
const base = ['email', 'display_name', 'role', 'is_active'];
const admins = ['collygedylan@gmail.com', 'clarissacollyge96@gmail.com'];
const restricted = ['can_manage_user_access', 'can_approve_shopping', 'can_view_finance_vault'];
const begin = '-- Begin generated access matrix';
const end = '-- End generated access matrix';

function fields(line) {
  const tokens = (line + ',').match(/(?:"(?:[^"]|"")*"|[^",]*),/g);
  if (tokens?.join('') !== line + ',') throw Error('Invalid CSV quoting');
  return tokens.map(token => token.slice(0, -1).replace(/^"|"$/g, '').replaceAll('""', '"').trim());
}

function validateColumns(columns) {
  const flags = columns.slice(base.length);
  if (columns.slice(0, base.length).join() !== base.join()) throw Error('Invalid access header');
  if (new Set(columns).size !== columns.length || flags.some(k => !/^can_[a-z][a-z_0-9]{0,57}$/.test(k))) {
    throw Error('Invalid or repeated permission field');
  }
  if (restricted.some(key => !flags.includes(key))) throw Error('Missing protected permission');
}

function parsePerson(line, columns) {
  const cells = fields(line);
  if (cells.length !== columns.length) throw Error('Access row width mismatch');
  if (cells.slice(3).some(value => !['true', 'false'].includes(value))) throw Error('Expected boolean');
  const row = Object.fromEntries(columns.map((key, i) => [key, i < 3 ? cells[i] : cells[i] === 'true']));
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(row.email) || row.email !== row.email.toLowerCase()) {
    throw Error('Expected lowercase email');
  }
  if (!row.display_name || !['admin', 'kid'].includes(row.role)) throw Error('Invalid name or role');
  if (row.role !== 'admin' && restricted.some(key => row[key])) throw Error('Admin flag on kid');
  if (row.can_view_finance_vault && !admins.includes(row.email)) throw Error('Invalid vault grant');
  return row;
}

export function parseAccess(csv) {
  const [header, ...lines] = csv.trim().split(/\r?\n/);
  const columns = fields(header);
  validateColumns(columns);
  const people = lines.map(line => parsePerson(line, columns));
  if (!people.length || new Set(people.map(p => p.email)).size !== people.length) {
    throw Error('Empty or duplicate access rows');
  }
  return { columns, people };
}

const quote = value => typeof value === 'boolean' ? String(value) : "'" + value.replaceAll("'", "''") + "'";

function accessSchema(columns) {
  const flags = columns.slice(4).map(key => '  ' + key + ' boolean not null default false,');
  return [
    'create table public.user_access (',
    '  email text primary key check (email = lower(btrim(email)) and position(\'@\' in email) > 1),',
    '  user_id uuid unique references auth.users(id) on delete set null,',
    '  display_name text not null check (btrim(display_name) <> \'\'),',
    "  role text not null check (role in ('admin', 'kid')),",
    '  is_active boolean not null default false,',
    ...flags,
    '  updated_at timestamptz not null default now(),',
    "  check (role = 'admin' or not (can_manage_user_access or can_approve_shopping or can_view_finance_vault)),",
    '  check (not can_view_finance_vault or email in (' + admins.map(quote).join(', ') + '))',
    ');'
  ].join('\n');
}

function columnList(columns) {
  const lines = [];
  for (const column of columns) {
    if (!lines.length || lines.at(-1).length + column.length > 92) lines.push(column);
    else lines[lines.length - 1] += ', ' + column;
  }
  return '  ' + lines.join(',\n  ');
}

function seedSql({ columns, people }) {
  const values = people.map(row => '    (' + columns.map(k => quote(row[k])).join(', ') + ')');
  const names = [...columns, 'user_id'];
  const set = names.slice(1).map(key => '  ' + key + ' = excluded.' + key);
  return [
    'insert into public.user_access as existing (',
    columnList(names),
    ')',
    'select seed.*, account.id from (values',
    values.join(',\n'),
    ') as seed (',
    columnList(columns),
    ') left join auth.users account on lower(account.email) = seed.email',
    'on conflict (email) do update set',
    set.join(',\n') + ',',
    '  updated_at = now()',
    "where to_jsonb(existing) - 'updated_at' is distinct from to_jsonb(excluded) - 'updated_at';"
  ].join('\n');
}

export function renderAccess(source, matrix) {
  const before = source.split(begin);
  const after = source.split(end);
  if (before.length !== 2 || after.length !== 2 || before[0].includes(end)) throw Error('Bad SQL markers');
  return before[0] + [begin, accessSchema(matrix.columns), seedSql(matrix), end].join('\n') + after[1];
}

export async function transaction(task, { rollback = false } = {}) {
  const { CFO_PROJECT_REF, PGUSER, PGHOST, PGPASSWORD, PG_CA_PEM } = process.env;
  if (!/^[a-z]{20}$/.test(CFO_PROJECT_REF ?? '') || PGUSER !== 'postgres.' + CFO_PROJECT_REF ||
      !PGHOST || !PGPASSWORD || !PG_CA_PEM) throw Error('Expected verified family database credentials');
  const client = new pg.Client({ ssl: { ca: PG_CA_PEM, rejectUnauthorized: true }, connectionTimeoutMillis: 15000 });
  await client.connect();
  try {
    await client.query('begin');
    const result = await task(client);
    await client.query(rollback ? 'rollback' : 'commit');
    return result;
  } catch (error) {
    await client.query('rollback');
    throw error;
  } finally {
    await client.end();
  }
}

async function applyAccess(client, matrix) {
  const flags = await client.query("select column_name from information_schema.columns where table_schema = 'public' " +
    "and table_name = 'user_access' and left(column_name, 4) = 'can_' order by ordinal_position");
  if (flags.rows.map(r => r.column_name).join() !== matrix.columns.slice(4).join()) {
    throw Error('Permission schema drift requires a new migration');
  }
  const result = await client.query(seedSql(matrix));
  return { changed: result.rowCount };
}

async function main(mode = '--check') {
  const matrix = parseAccess(await readFile(seed, 'utf8'));
  if (mode === '--apply') return transaction(client => applyAccess(client, matrix));
  const migration = migrationPath();
  const sql = (await readFile(migration, 'utf8')).replaceAll('\r\n', '\n');
  const generated = renderAccess(sql, matrix);
  if (mode === '--generate') await writeFile(migration, generated);
  else if (mode !== '--check' || generated !== sql) throw Error('Check access matrix and migration');
  return { people: matrix.people.length, permissions: matrix.columns.length - 4 };
}

if (fileURLToPath(import.meta.url) === process.argv[1]) {
  main(process.argv[2]).then(result => console.info(result)).catch(error => {
    console.error('Access sync failed:', error.code ?? error.message);
    process.exitCode = 1;
  });
}
