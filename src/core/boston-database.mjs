import { readFile } from 'node:fs/promises';
import { canAccessBostonTracker } from './boston-access.js';

const tables = {
  contacts: 'boston_contacts_config', days: 'boston_time_logs', messages: 'boston_comm_logs',
  incidents: 'boston_care_and_incidents', expenses: 'boston_expenses', orders: 'boston_court_orders'
};

const allowed = actor => {
  if (!canAccessBostonTracker(actor)) throw Error('Private tracker access denied.');
};

async function run(db, callback) {
  if (typeof db.transaction === 'function') return db.transaction(callback);
  // A checked-out PostgreSQL client keeps all statements on one connection.
  await db.query('BEGIN');
  try {
    const result = await callback(db);
    await db.query('COMMIT');
    return result;
  } catch (error) {
    await db.query('ROLLBACK');
    throw error;
  }
}

export async function migrateTracker(db) {
  const sql = await readFile(new URL('./boston-schema.sql', import.meta.url), 'utf8');
  return run(db, tx => tx.exec ? tx.exec(sql) : tx.query(sql));
}

async function save(tx, table, rows) {
  if (!rows.length) return;
  const fields = await tx.query(`SELECT attname FROM pg_attribute
    WHERE attrelid=$1::regclass AND attnum>0 AND NOT attisdropped`, [table]);
  const names = fields.rows.map(row => row.attname);
  const updates = names.filter(name => !['id', 'logged_by', 'created_at'].includes(name));
  const list = names.map(name => '"' + name + '"').join(',');
  const assignments = updates.map(name => '"' + name + '" = EXCLUDED."' + name + '"');
  await tx.query(`INSERT INTO ${table} (${list}) SELECT ${list}
    FROM jsonb_populate_recordset(NULL::${table}, $1::jsonb)
    ON CONFLICT (id) DO UPDATE SET ${assignments.join(',')}`, [JSON.stringify(rows)]);
}

function normalizeTimes(row) {
  for (const key of ['created_at', 'updated_at', 'event_timestamp']) {
    if (row[key]) row[key] = new Date(row[key]).toISOString();
  }
}

async function snapshot(tx) {
  const result = {};
  for (const [name, table] of Object.entries(tables)) {
    const { rows } = await tx.query('SELECT to_jsonb(t) AS row FROM ' + table + ' t ORDER BY created_at, id');
    result[name] = rows.map(({ row }) => {
      normalizeTimes(row);
      return row;
    });
  }
  return result;
}

export function persistTracker(db, actor, data) {
  allowed(actor);
  return run(db, async tx => {
    for (const [name, table] of Object.entries(tables)) await save(tx, table, data[name]);
    return snapshot(tx);
  });
}

export function readTracker(db, actor) {
  allowed(actor);
  return run(db, snapshot);
}
