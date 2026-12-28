// @ts-check
/** @import { InventoryCategory, InventoryItem, UUID } from './inventory-contracts.ts' */
import { holidayAudit, toolAudit, woodShopAudit, shopBatchTwo } from './inventory-audit.js';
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
const withPhoto = new Set([303, 304, 305, 307, 309, 311, 312, 313, 314, 315, 320, 322, 323, 325, 326, 327]);
const bundled = [...audit, ...shopBatchTwo.filter(row => withPhoto.has(Number(row.id.slice(-4))))];
const studio = new Map(bundled.map(({ id, name }) => {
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

/** @typedef {Omit<InventoryItem, 'total_length_ft'|'updated_at'|'raw_photo_url'>} SeedRow */

/** @param {InventoryCategory[]} categories @param {typeof audit} rows @returns {SeedRow[]} */
function resolveRows(categories, rows) {
  return rows.map(({ aisle, crossList, ...fields }) => {
    const path = studioPhoto(fields.id);
    return {
      ...fields, stock_photo_url: path ?? null, photo_status: path ? 'READY' : 'NONE',
      primary_category_id: resolveAisle(categories, aisle),
      cross_listed_category_ids: crossList ? [resolveAisle(categories, crossList)] : []
    };
  });
}

/** @param {InventoryCategory[]} categories */
export function auditedInventory(categories) {
  return resolveRows(categories, audit);
}

/** @param {Pick<InventoryItem, 'id'|'item_number'|'model_number'|'upc'|'name'>} row */
function productKeys(row) {
  const codes = [row.item_number, row.model_number, row.upc].map(value =>
    value?.toLowerCase().replace(/[^a-z0-9]/g, '')).filter(Boolean);
  const name = row.name.toLowerCase().replace(/[^a-z0-9]/g, '');
  return [row.id, 'name:' + name, ...codes.map(code => 'code:' + code)];
}

/** @param {InventoryCategory[]} categories @param {InventoryItem[]} existing */
export function missingShopBatchTwo(categories, existing) {
  const known = new Set(existing.flatMap(productKeys));
  const missing = [];
  for (const row of shopBatchTwo) {
    const keys = productKeys(row);
    if (keys.some(key => known.has(key))) continue;
    missing.push(row);
    for (const key of keys) known.add(key);
  }
  return resolveRows(categories, missing);
}
