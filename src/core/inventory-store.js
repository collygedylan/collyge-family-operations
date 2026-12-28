// @ts-check
/** @import { InventorySnapshot, InventoryItem, InventoryInput, PhotoStatus } from './inventory-contracts.ts' */
import { newId } from './uuid.js';

import { auditedInventory, lowesTaxonomy, migratePhoto, missingShopBatchTwo } from './inventory-seed.js';
import { woodShopAudit, toolAudit, holidayAudit, shopBatchTwo } from './inventory-audit.js';
import { units } from '../engine/inventory-catalog.js';
import { applyPhoto, queuePhoto, receiptCommand, recordCapture } from '../engine/intake-commands.js';
import {
  createProject, setRequirement, removeRequirement, startProject, completeProject,
  evaluateProjectReadiness, findRow, quantity, requireText
} from '../engine/project-readiness.js';

const seededAt = new Date().toISOString();
const original = [...holidayAudit, ...toolAudit];
const additions = new Set(woodShopAudit.map(item => item.id));
const batchAisles = new Set(shopBatchTwo.map(row => row.aisle));
const batchCategories = lowesTaxonomy.filter(row => batchAisles.has(row.subcategory));

/** @param {InventorySnapshot} data */
function upgradeShopBatchTwo(data) {
  const ids = new Set(data.items.map(item => item.id));
  if (!original.every(row => ids.has(row.id))) return;
  const missing = batchCategories.filter(seed => !data.categories.some(category =>
    category.id === seed.id || (category.top_tab === seed.top_tab && category.department === seed.department &&
      category.subcategory === seed.subcategory)));
  if (missing.length) data.categories = [...data.categories, ...structuredClone(missing)];
  if (shopBatchTwo.every(row => ids.has(row.id))) return;
  const added = missingShopBatchTwo(data.categories, data.items);
  if (added.length) data.items = [...data.items, ...added.map(seedRow)];
}

/** @param {InventorySnapshot} data */
function upgradeWoodShop(data) {
  if (data.items.length < original.length) return;
  const ids = new Set(data.items.map(row => row.id));
  if (!original.every(row => ids.has(row.id)) || woodShopAudit.every(row => ids.has(row.id))) return;
  const defaults = auditedInventory(lowesTaxonomy).filter(row => additions.has(row.id));
  const known = new Set(data.categories.map(row => row.id));
  const aisles = new Set(defaults.map(row => row.primary_category_id));
  const missing = lowesTaxonomy.filter(row => aisles.has(row.id) && !known.has(row.id));
  if (!missing.length && woodShopAudit.some(row => ids.has(row.id))) return;
  data.categories = [...data.categories, ...structuredClone(missing)];
  const fresh = defaults.filter(row => !ids.has(row.id)).map(seedRow);
  data.items = [...data.items, ...fresh];
}

/** @param {ReturnType<typeof auditedInventory>[number]} row @returns {InventoryItem} */
function seedRow(row) {
  return { ...row, total_length_ft: 0, raw_photo_url: null, updated_at: seededAt };
}

/** @returns {InventorySnapshot} */
export function inventoryBase() {
  const items = auditedInventory(lowesTaxonomy).map(seedRow);
  return { items, categories: structuredClone(lowesTaxonomy), projects: [], requirements: [], transactions: [] };
}

/** @returns {InventorySnapshot} */
export function inventorySnapshot() {
  return hydrateInventory(inventoryBase());
}

/** @param {InventorySnapshot} data */
export function hydrateInventory(data) {
  data.transactions ??= [];
  upgradeWoodShop(data);
  upgradeShopBatchTwo(data);
  data.categories.sort((a, b) => a.sort_order - b.sort_order);
  data.items = data.items.map(item => ({
    ...migratePhoto(item), total_length_ft: Number((item.qty_on_hand * (item.length_ft_each ?? 0)).toPrecision(15))
  }));
  return data;
}

/** @param {InventorySnapshot} data @param {InventoryInput} input */
function newAisle(data, input) {
  const parent = findRow(data.categories, input.parent);
  const subcategory = requireText(input.subcategory, 'an aisle name');
  const group = data.categories.filter(row => row.top_tab === parent.top_tab && row.department === parent.department);
  if (group.some(row => row.subcategory.toLowerCase() === subcategory.toLowerCase())) {
    throw Error('That aisle already exists.');
  }
  const sort_order = Math.max(...group.map(row => row.sort_order)) + 1;
  const row = { ...parent, id: newId(), subcategory, sort_order };
  data.categories.push(row);
  return row;
}

/** @param {string | null | undefined} value */
function safePhoto(value) {
  const url = value?.trim();
  if (!url) return null;
  if (/^\.\/assets\/inventory-stock\/[a-z0-9-]+\.webp$/.test(url) || /^data:image\/(jpeg|png|webp);base64,/i.test(url)) return url;
  if (/^https:\/\//i.test(url) || /^\/(?![\\/])/.test(url) || /^local-photo:[a-f0-9-]{36}$/.test(url)) return url;
  throw Error('Use an HTTPS or site-relative photo URL.');
}

/** @param {InventoryInput} input @param {InventoryItem | null} item */
function photoFields(input, item) {
  const stock_photo_url = safePhoto(input.stock_photo_url);
  const raw_photo_url = safePhoto(input.raw_photo_url);
  if (input.use_raw && !raw_photo_url) throw Error('Add an original photo URL first.');
  /** @type {PhotoStatus} */
  let photo_status = stock_photo_url ? 'READY' : 'NONE';
  if (item?.photo_status === 'CLEANING' && item.raw_photo_url === raw_photo_url) photo_status = 'CLEANING';
  if (input.use_raw) photo_status = 'USE_RAW';
  return { stock_photo_url, raw_photo_url, photo_status };
}

/** @param {InventorySnapshot} data @param {InventoryInput} input */
function classifications(data, input) {
  const primary = findRow(data.categories, input.primary_category_id);
  const other = new Set(input.cross_listed_category_ids);
  other.delete(primary.id);
  for (const id of other) findRow(data.categories, id);
  return { primary_category_id: primary.id, cross_listed_category_ids: [...other] };
}

/** @param {InventorySnapshot} data @param {InventoryInput} input @param {string} now */
function saveItem(data, input, now) {
  const item = input.id ? findRow(data.items, input.id) : null;
  if (item && input.updated_at && item.updated_at !== input.updated_at) throw Error('Stock changed. Reopen the item to edit.');
  if (!input.unit_label || !units.includes(input.unit_label)) throw Error('Choose a unit.');
  /** @type {InventoryItem} */
  const row = {
    total_length_ft: 0, id: item?.id ?? newId(), name: requireText(input.name, 'an item name'),
    ...classifications(data, input), ...photoFields(input, item),
    brand: input.brand?.trim() || null, model_number: input.model_number?.trim() || null,
    item_number: input.item_number?.trim() || null, upc: input.upc?.trim() || null,
    storage_location: input.storage_location?.trim() || 'Wood Shop',
    unit_label: input.unit_label, qty_on_hand: quantity(input.qty_on_hand, true),
    length_ft_each: input.length_ft_each ? quantity(input.length_ft_each, true) : null,
    specs_json: input.specs_json ?? {}, updated_at: now
  };
  if (item) Object.assign(item, row);
  else data.items.push(row);
  if (input.intake) recordCapture(data, row, input, now);
  return row;
}

/** @param {InventorySnapshot} data @param {InventoryInput} input @param {string} now */
function step(data, input, now) {
  const row = findRow(data.items, input.id);
  if (input.delta !== 1 && input.delta !== -1) throw Error('Invalid stock adjustment.');
  row.qty_on_hand = quantity(Math.max(0, row.qty_on_hand + input.delta), true);
  row.updated_at = now;
}

/** @param {InventorySnapshot} data @param {InventoryInput} input @param {string} now */
function requirement(data, input, now) {
  if (!input.planned) return setRequirement(data, input);
  const category = findRow(data.categories, input.primary_category_id);
  if (category.top_tab !== 'SUPPLIES') throw Error('Select a supply aisle.');
  const item = saveItem(data, { ...input, id: undefined, qty_on_hand: 0 }, now);
  setRequirement(data, { ...input, inventory_item_id: item.id });
}

const commands = {
  newAisle, saveItem, step, createProject, requirement, removeRequirement, startProject, completeProject,
  importReceipt: receiptCommand(saveItem), queuePhoto, applyPhoto
};

/** @param {InventorySnapshot} snapshot @param {keyof typeof commands} action @param {InventoryInput} input */
export function inventoryCommand(snapshot, action, input, now = new Date().toISOString()) {
  if (!Object.hasOwn(commands, action)) throw Error('Unknown inventory command.');
  const data = structuredClone(snapshot);
  const result = commands[action](data, input, now);
  const events = evaluateProjectReadiness(data, now);
  return { data: hydrateInventory(data), result, events };
}
