// @ts-check
/** @import { InventorySnapshot, InventoryInput, InventoryItem, ReceiptLine, UUID } from '../core/inventory-contracts.ts' */
import { adjustStock } from '../core/inventory-locations.js';
import { newId } from '../core/uuid.js';
import { findRow, quantity, requireText } from './project-readiness.js';

/** @param {InventorySnapshot} data @param {InventoryItem} item @param {InventoryInput} input @param {string} now */
export function recordCapture(data, item, input, now) {
  if (!input.intake || !item.raw_photo_url) throw Error('Choose a product photo.');
  item.photo_status = 'CLEANING';
  item.stock_photo_url = null;
  data.transactions.push({
    id: newId(), source_type: input.intake, vendor: null, receipt_image_url: null,
    payload_json: { item_id: item.id, count: item.qty_on_hand }, created_at: now
  });
}

/** @param {InventorySnapshot} data @param {InventoryInput} input @param {string} now */
export function queuePhoto(data, input, now) {
  const item = findRow(data.items, input.id);
  if (input.raw_photo_url) {
    item.raw_photo_url = input.raw_photo_url;
    item.stock_photo_url = null;
  }
  if (!item.raw_photo_url) throw Error('Upload an original photo first.');
  item.photo_status = 'CLEANING';
  item.updated_at = now;
  return item;
}

/** @param {InventorySnapshot} data @param {InventoryInput} input @param {string} now */
export function applyPhoto(data, input, now) {
  const item = findRow(data.items, input.id);
  if (item.raw_photo_url !== input.original || !['QUEUED', 'CLEANING'].includes(item.photo_status)) return item;
  item.stock_photo_url = input.stock_photo_url || null;
  item.photo_status = item.stock_photo_url ? 'READY' : item.raw_photo_url ? 'USE_RAW' : 'NONE';
  item.updated_at = now;
  return item;
}

/** @param {InventorySnapshot} data @param {ReceiptLine} line @param {UUID} id @param {string} now */
function increment(data, line, id, now) {
  const row = findRow(data.items, id);
  if (line.override_aisle) {
    row.primary_category_id = line.suggested_category_id;
    row.cross_listed_category_ids = row.cross_listed_category_ids.filter(key => key !== row.primary_category_id);
  }
  Object.assign(row, adjustStock(row, quantity(line.qty_purchased)));
  row.updated_at = now;
  return row;
}

/** @typedef {(data:InventorySnapshot, input:InventoryInput, now:string) => InventoryItem} SaveItem */
/** @param {SaveItem} saveItem */
export function receiptCommand(saveItem) {
  /** @param {InventorySnapshot} data @param {InventoryInput} input @param {string} now */
  return function importReceipt(data, input, now) {
    const id = input.transactionId;
    const lines = input.line_items?.filter(line => line.is_inventory_candidate);
    if (!id || !lines?.length || lines.length > 150) throw Error('Select 1 to 150 receipt lines.');
    if (data.transactions.some(tx => tx.id === id)) return [];
    /** @type {Map<string, UUID>} */
    const created = new Map();
    const purchases = [];
    for (const line of lines) {
      findRow(data.categories, line.suggested_category_id);
      if (line.unit_price != null) quantity(line.unit_price, true);
      const name = requireText(line.clean_product_name, 'a product name');
      const code = line.item_or_upc_code?.trim() || null;
      const key = code ? 'code:' + code : line.suggested_category_id + name.toLowerCase();
      const match = line.matched_existing_item_id || created.get(key);
      const item = match ? increment(data, line, match, now) : saveItem(data, {
        name, primary_category_id: line.suggested_category_id, item_number: code,
        qty_on_hand: quantity(line.qty_purchased), unit_label: 'units'
      }, now);
      if (!match) {
        item.photo_status = 'QUEUED';
        created.set(key, item.id);
      }
      purchases.push({ ...line, inventory_item_id: item.id });
    }
    data.transactions.push({
      id, source_type: 'RECEIPT_SCAN', created_at: now, vendor: input.vendor || null,
      receipt_image_url: input.receiptImageUrl || null,
      payload_json: { purchase_date: input.purchase_date || null, line_items: purchases }
    });
    return [...created.values()];
  };
}
