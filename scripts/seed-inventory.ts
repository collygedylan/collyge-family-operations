import { Client } from 'pg';
import { auditedInventory, lowesTaxonomy, missingShopBatchTwo } from '../src/core/inventory-seed.js';
import { type InventoryDatabase, listCategories, listInventory } from '../src/services/inventory-database.ts';

const insertCategories = `
  INSERT INTO inventory_categories (id, top_tab, department, department_icon, subcategory, sort_order)
  SELECT id, top_tab, department, department_icon, subcategory, sort_order
  FROM jsonb_populate_recordset(NULL::inventory_categories, $1::jsonb)
  ON CONFLICT DO NOTHING
  RETURNING id
`;

const insertItems = `
  INSERT INTO inventory_items (
    id, primary_category_id, cross_listed_category_ids, name, brand, item_number, model_number, upc,
    qty_on_hand, unit_label, length_ft_each, specs_json, storage_location, stock_photo_url, photo_status
  )
  SELECT id, primary_category_id, cross_listed_category_ids, name, brand, item_number, model_number, upc,
    qty_on_hand, unit_label, length_ft_each, specs_json, storage_location, stock_photo_url, photo_status
  FROM jsonb_populate_recordset(NULL::inventory_items, $1::jsonb)
  ON CONFLICT (id) DO NOTHING
  RETURNING id
`;

async function fillMissingShopPhotos(db: InventoryDatabase) {
  const photos = missingShopBatchTwo(lowesTaxonomy, []).filter(row => row.stock_photo_url);
  await db.query(`
    UPDATE inventory_items AS item
    SET stock_photo_url = seed.stock_photo_url, photo_status = 'READY'
    FROM jsonb_populate_recordset(NULL::inventory_items, $1::jsonb) AS seed
    WHERE item.id = seed.id AND item.photo_status = 'NONE'
      AND item.raw_photo_url IS NULL AND item.stock_photo_url IS NULL
  `, [JSON.stringify(photos)]);
}

export async function seedLowesTaxonomyAndInventory(db: InventoryDatabase) {
  await db.query('BEGIN');
  try {
    const categories = await db.query(insertCategories, [JSON.stringify(lowesTaxonomy)]);
    const catalog = await listCategories(db);
    const items = await db.query(insertItems, [JSON.stringify(auditedInventory(catalog))]);
    const additions = missingShopBatchTwo(catalog, await listInventory(db));
    const batch = await db.query(insertItems, [JSON.stringify(additions)]);
    await fillMissingShopPhotos(db);
    await db.query('COMMIT');
    return { categories: categories.rows.length, items: items.rows.length + batch.rows.length };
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
