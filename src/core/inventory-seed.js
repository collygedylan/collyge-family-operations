// @ts-check
/** @import { InventoryCategory, InventoryItem, UUID } from './inventory-contracts.ts' */
import { holidayAudit, toolAudit, woodShopAudit } from './inventory-audit.js';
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

const audit = [...holidayAudit, ...toolAudit, ...woodShopAudit];

// Resolve by permanent audit ID so renamed and relocated stock keeps its original thumbnail.
const studio = new Map(audit.map(({ id, name }) => {
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/-$/, '');
  return [id, './assets/inventory-stock/' + slug + '.webp'];
}));

/** @param {UUID} id */
export function studioPhoto(id) {
  return studio.get(id);
}

/** @param {InventoryItem} item @returns {InventoryItem} */
export function migratePhoto(item) {
  const path = studioPhoto(item.id);
  if (!path || ['CLEANING', 'QUEUED'].includes(item.photo_status)) return item;
  const current = item.stock_photo_url?.trim();
  if (current === path && item.photo_status === 'READY') return item;
  if (current !== path && current && !obsolete(current)) return item;
  const preferRaw = item.raw_photo_url && !obsolete(item.raw_photo_url) &&
    (item.photo_status === 'USE_RAW' || current !== path);
  return { ...item, stock_photo_url: path, photo_status: preferRaw ? 'USE_RAW' : 'READY' };
}

/** @param {string} url */
function obsolete(url) {
  if (/^(data:image\/(jpeg|png|webp)|local-photo:|https:\/\/(?:drive|lh\d+)\.google(?:usercontent)?\.com\/)/i.test(url)) return false;
  if (/^\/inventory-stock\/[a-f0-9-]{36}\.webp\?/i.test(url)) return false;
  return /^data:image\/svg/i.test(url) || /(?:placeholder|simulated|no[-_]image|\.svg(?:[?#]|$))/i.test(url) ||
    /^(?:\/|\.\.?\/)?(?:(?:assets|public)\/)?inventory-stock\//.test(url) ||
    /^(?:\.\.?\/)?(?:assets|public)\//.test(url);
}

/** @param {InventoryCategory[]} categories
 * @returns {Omit<InventoryItem, 'total_length_ft'|'updated_at'|'raw_photo_url'>[]} */
export function auditedInventory(categories) {
  return audit.map(({ aisle, crossList, ...fields }) => ({
    ...fields,
    stock_photo_url: studioPhoto(fields.id) ?? null,
    photo_status: 'READY',
    primary_category_id: resolveAisle(categories, aisle),
    cross_listed_category_ids: crossList ? [resolveAisle(categories, crossList)] : []
  }));
}
