import { Client } from 'pg';
import { auditedInventory, lowesTaxonomy } from '../src/core/inventory-seed.js';
import { type InventoryDatabase, listCategories } from '../src/services/inventory-database.ts';

const insertCategories = `
  INSERT INTO inventory_categories (id, top_tab, department, department_icon, subcategory, sort_order)
  SELECT id, top_tab, department, department_icon, subcategory, sort_order
  FROM jsonb_populate_recordset(NULL::inventory_categories, $1::jsonb)
  ON CONFLICT DO NOTHING
  RETURNING id
`;

const insertItems = `
  INSERT INTO inventory_items (
    id, primary_category_id, cross_listed_category_ids, name, brand, item_number, model_number,
    qty_on_hand, unit_label, length_ft_each, specs_json, storage_location
  )
  SELECT id, primary_category_id, cross_listed_category_ids, name, brand, item_number, model_number,
    qty_on_hand, unit_label, length_ft_each, specs_json, storage_location
  FROM jsonb_populate_recordset(NULL::inventory_items, $1::jsonb)
  ON CONFLICT (id) DO NOTHING
  RETURNING id
`;

export async function seedLowesTaxonomyAndInventory(db: InventoryDatabase) {
  await db.query('BEGIN');
  try {
    const categories = await db.query(insertCategories, [JSON.stringify(lowesTaxonomy)]);
    const catalog = await listCategories(db);
    const items = await db.query(insertItems, [JSON.stringify(auditedInventory(catalog))]);
    await db.query('COMMIT');
    return { categories: categories.rows.length, items: items.rows.length };
  } catch (error) {
    await db.query('ROLLBACK');
    throw error;
  }
}

async function seedDatabase() {
  const db = new Client();
  await db.connect();
  try {
    const result = await seedLowesTaxonomyAndInventory(db);
    console.log(`Added ${result.categories} aisles and ${result.items} inventory items.`);
  } finally {
    await db.end();
  }
}

if (import.meta.main) await seedDatabase();
