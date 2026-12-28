import { PGlite } from '@electric-sql/pglite';
import { readFile } from 'node:fs/promises';
import { seedLowesTaxonomyAndInventory } from '../scripts/seed-inventory.ts';
import { inventoryCommand } from '../src/core/inventory-store.js';

const tables = {
  categories: ['inventory_categories', 'id top_tab department department_icon subcategory sort_order'],
  projects: ['projects', 'id title description status ready_notified_at'],
  items: ['inventory_items', 'id primary_category_id cross_listed_category_ids name brand item_number model_number upc ' +
    'qty_on_hand unit_label length_ft_each specs_json storage_location raw_photo_url stock_photo_url photo_status'],
  requirements: ['project_requirements', 'id project_id inventory_item_id required_qty is_consumable'],
  transactions: ['inventory_transactions', 'id source_type vendor receipt_image_url payload_json created_at']
};

export async function openDatabase(path) {
  const db = new PGlite(path);
  try {
    await migrate(db, 'inventory_items', '001_inventory');
    await migrate(db, 'stock_readiness', '002_project_readiness');
    await seedLowesTaxonomyAndInventory(db);
    return db;
  } catch (error) {
    await db.close();
    throw error;
  }
}

async function migrate(db, marker, name) {
  const query = name === '001_inventory' ? 'SELECT FROM pg_tables WHERE schemaname=current_schema() AND tablename=$1'
    : 'SELECT FROM pg_trigger WHERE tgname=$1';
  if ((await db.query(query, [marker])).rows.length) return;
  await db.exec(await readFile(new URL('../migrations/' + name + '.sql', import.meta.url), 'utf8'));
}

async function snapshot(tx) {
  const data = {};
  for (const [key, [name]] of Object.entries(tables)) {
    const order = key === 'categories' ? 'sort_order, id' : 'id';
    const result = await tx.query('SELECT to_jsonb(t) AS record FROM ' + name + ' t ORDER BY ' + order);
    data[key] = result.rows.map(row => row.record);
  }
  return data;
}

async function saveTable(tx, key, before, after) {
  const [table, fields] = tables[key];
  const columns = fields.split(' ');
  const original = new Map(before.map(row => [row.id, JSON.stringify(row)]));
  const rows = after.filter(row => original.get(row.id) !== JSON.stringify(row));
  if (key === 'requirements') {
    const retained = new Set(after.map(row => row.id));
    const removed = before.filter(row => !retained.has(row.id)).map(row => row.id);
    if (removed.length) await tx.query('DELETE FROM project_requirements WHERE id = ANY($1::uuid[])', [removed]);
  }
  if (!rows.length) return;
  // Identifiers come only from the fixed table map. Never write generated footage.
  const update = columns.slice(1).map(field => field + '=excluded.' + field);
  const list = columns.join(',');
  await tx.query(`
    INSERT INTO ${table} (${list})
    SELECT ${list} FROM jsonb_populate_recordset(NULL::${table}, $1::jsonb)
    ON CONFLICT (id) DO UPDATE SET ${update.join(',')}
  `, [JSON.stringify(rows)]);
}

export function readInventory(db) {
  return db.transaction(snapshot);
}

export function commitInventory(db, action, input) {
  return db.transaction(async tx => {
    const before = await snapshot(tx);
    const { data, result, events } = inventoryCommand(before, action, input);
    for (const key of Object.keys(tables)) await saveTable(tx, key, before[key], data[key]);
    return { data: await snapshot(tx), result, events };
  });
}
