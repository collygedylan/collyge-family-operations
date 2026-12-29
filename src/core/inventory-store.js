// @ts-check
/** @import { InventorySnapshot, InventoryItem, InventoryInput, PhotoStatus } from './inventory-contracts.ts' */
import { adjustStock, locationChange, savedStock, stockFields, stockTarget } from './inventory-locations.js';
import { newId } from './uuid.js';

import { stockroomTaxonomy, migratePhoto, missingInventory, reconcileBatch } from './inventory-seed.js';
import { units } from '../engine/inventory-catalog.js';
import { applyPhoto, queuePhoto, receiptCommand, recordCapture } from '../engine/intake-commands.js';
import {
  createProject, setRequirement, removeRequirement, startProject, completeProject,
  evaluateProjectReadiness, findRow, quantity, requireText
} from '../engine/project-readiness.js';

const seededAt = new Date().toISOString();
/** @param {InventorySnapshot} data */
function mergeCatalog(data) {
  const known = new Set(data.categories.map(row => row.id));
  const missing = stockroomTaxonomy.filter(seed => !known.has(seed.id) && !data.categories.some(category =>
    category.top_tab === seed.top_tab && category.department === seed.department &&
    category.subcategory === seed.subcategory));
  data.categories = [...data.categories, ...structuredClone(missing)].sort((a, b) => a.sort_order - b.sort_order);
  const additions = missingInventory(data.categories, data.items);
  if (additions.length) data.items = [...data.items, ...additions.map(seedRow)];
}

/** @param {ReturnType<typeof missingInventory>[number]} row @returns {InventoryItem} */
function seedRow(row) {
  return { ...row, total_length_ft: 0, raw_photo_url: null, updated_at: seededAt };
}

/** @returns {InventorySnapshot} */
export function inventoryBase() {
  return { items: [], categories: [], projects: [], requirements: [], transactions: [] };
}

/** @returns {InventorySnapshot} */
export function inventorySnapshot() {
  return hydrateInventory(inventoryBase());
}

/** @param {InventorySnapshot} data */
export function hydrateInventory(data) {
  data.transactions ??= [];
  mergeCatalog(data);
  data.items = data.items.map(reconcileBatch);
  return normalizeStock(data);
}

/** @param {InventorySnapshot} data */
function normalizeStock(data) {
  data.items = data.items.map(item => {
    const fields = stockFields(item);
    const total_length_ft = Number((fields.qty_on_hand * (item.length_ft_each ?? 0)).toPrecision(15));
    const specs_json = { ...item.specs_json };
    delete specs_json.location_balances;
    return { ...migratePhoto(item), ...fields, specs_json, total_length_ft };
  });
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
  if (/^\.\/(?:assets|src)\/inventory-stock\/[a-z0-9-]+\.webp(?:\?v=\d+)?$/.test(url) || /^data:image\/(jpeg|png|webp);base64,/i.test(url)) return url;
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
    ...savedStock(item, input), unit_label: input.unit_label,
    length_ft_each: input.length_ft_each ? quantity(input.length_ft_each, true) : null,
    specs_json: input.specs_json ?? {}, updated_at: now
  };
  if (item?.specs_json.shop_batch_three) row.specs_json = { ...row.specs_json, shop_batch_three: true };
  if (item) Object.assign(item, row);
  else data.items.push(row);
  if (input.intake) recordCapture(data, row, input, now);
  return row;
}

/** @param {InventorySnapshot} data @param {InventoryInput} input @param {string} now */
function step(data, input, now) {
  const row = findRow(data.items, input.id);
  const { delta } = input;
  if (typeof delta !== 'number' || !Number.isSafeInteger(delta) || (delta < 1 && delta !== -1)) {
    throw Error('Enter a positive whole number to add.');
  }
  const { name, count } = stockTarget(row, input.to);
  if (delta < 0 && !count) return;
  Object.assign(row, adjustStock(row, Math.max(-count, delta), name), { updated_at: now });
}

/** @param {InventorySnapshot} data @param {InventoryInput} input @param {string} now */
function manageStock(data, input, now) {
  const row = findRow(data.items, input.id);
  if (input.updated_at && row.updated_at !== input.updated_at) throw Error('Stock changed. Reopen the item to edit.');
  Object.assign(row, locationChange(row, input), { updated_at: now });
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
  newAisle, saveItem, step, manageStock, createProject, requirement, removeRequirement, startProject, completeProject,
  importReceipt: receiptCommand(saveItem), queuePhoto, applyPhoto
};

// The local SQL adapter compares entire rows and only has a JSON column for
// extra fields. Do not turn a read migration into writes to untouched rows.
/** @param {InventorySnapshot} snapshot @param {InventorySnapshot} data */
function preserveStorageShape(snapshot, data) {
  const original = new Map(snapshot.items.filter(row => !row.location_balances).map(row => [row.id, row]));
  if (!original.size) return;
  for (const [index, row] of data.items.entries()) {
    const prior = original.get(row.id);
    if (!prior) continue;
    const canonical = { ...prior, ...stockFields(prior) };
    const specs = { ...canonical.specs_json };
    delete specs.location_balances;
    canonical.specs_json = specs;
    if (JSON.stringify(canonical) === JSON.stringify(row)) {
      data.items[index] = structuredClone(prior);
    } else if (row.location_balances && Object.keys(row.location_balances).length > 1) {
      row.specs_json.location_balances = row.location_balances;
    }
  }
}

/** @param {InventorySnapshot} snapshot @param {keyof typeof commands} action @param {InventoryInput} input */
export function inventoryCommand(snapshot, action, input, now = new Date().toISOString()) {
  if (!Object.hasOwn(commands, action)) throw Error('Unknown inventory command.');
  const data = structuredClone(snapshot);
  const result = commands[action](data, input, now);
  const events = evaluateProjectReadiness(data, now);
  normalizeStock(data);
  preserveStorageShape(snapshot, data);
  return { data, result, events };
}
