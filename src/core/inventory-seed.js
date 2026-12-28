// @ts-check
/** @import { InventoryCategory, InventoryItem, UUID } from './inventory-contracts.ts' */
import { holidayAudit, toolAudit } from './inventory-audit.js';
import { lowesTaxonomy } from './inventory-taxonomy.js';

export { lowesTaxonomy };

/** @param {InventoryCategory[]} categories @param {string} aisle @returns {UUID} */
function resolveAisle(categories, aisle) {
  const matches = lowesTaxonomy.filter(row => row.subcategory === aisle);
  if (matches.length !== 1) throw Error('Ambiguous or missing seed aisle: ' + aisle);
  const seed = matches[0];
  const category = categories.find(row => row.top_tab === seed.top_tab &&
    row.department === seed.department && row.subcategory === seed.subcategory);
  const existing = category ?? categories.find(row => row.id === seed.id);
  if (!existing) throw Error('Missing inventory category: ' + aisle);
  return existing.id;
}

/** @param {InventoryCategory[]} categories
 * @returns {Omit<InventoryItem, 'total_length_ft'|'updated_at'|'upc'|'raw_photo_url'|'stock_photo_url'|'photo_status'>[]} */
export function auditedInventory(categories) {
  return [...holidayAudit, ...toolAudit].map(({ aisle, crossList, ...fields }) => ({
    ...fields,
    primary_category_id: resolveAisle(categories, aisle),
    cross_listed_category_ids: crossList ? [resolveAisle(categories, crossList)] : []
  }));
}
