// @ts-check
/** @import { InventoryItem, InventoryCategory, ReceiptLine, UUID, InventorySnapshot } from '../core/inventory-contracts.ts' */

/** @typedef {Pick<InventorySnapshot, 'categories'|'items'>} Catalog */
/** @typedef {Omit<ReceiptLine, 'matched_existing_item_id'|'suggested_category_id'> & {suggested_category_id?:UUID}} ReadLine */
/** @typedef {Pick<InventoryItem, 'name'|'brand'|'item_number'|'model_number'|'upc'|'unit_label'|'length_ft_each'|
 * 'specs_json'|'primary_category_id'|'cross_listed_category_ids'>} Product */

/** @param {unknown} value */
function normalize(value) {
  return String(value ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

/** @param {string} value */
function tokens(value) {
  return new Set(String(value).toLowerCase().match(/[a-z0-9]+/g) || []);
}

/** @param {string} left @param {string} right */
function score(left, right) {
  const a = tokens(left);
  const b = tokens(right);
  const hits = [...a].filter(token => b.has(token));
  if (hits.length < 2) return 0;
  return 2 * hits.length / (a.size + b.size);
}

/** @param {Pick<InventoryItem, 'item_number'|'upc'|'model_number'>} item */
function identifiers(item) {
  return [item.item_number, item.model_number, item.upc].map(normalize).filter(Boolean);
}

/** @param {(string|null)[]} codes @param {InventoryItem[]} items @returns {UUID|null} */
function matchCode(codes, items) {
  const keys = new Set(codes.map(normalize).filter(Boolean));
  const matches = items.filter(item => identifiers(item).some(key => keys.has(key)));
  if (matches.length > 1) throw Error('Conflicting product codes. Choose an existing item manually.');
  return matches[0]?.id ?? null;
}

/** @param {ReadLine} line @param {InventoryItem[]} items */
function suggestReceiptMatch(line, items) {
  const exact = matchCode([line.item_or_upc_code], items);
  if (exact) return exact;
  const name = line.clean_product_name;
  const ranked = items.map(item => ({
    id: item.id, value: normalize(item.name) === normalize(name) ? 1 : score(name, item.name)
  })).sort((a, b) => b.value - a.value);
  if (!ranked.length || ranked[0].value < 0.7 || ranked[0].value - (ranked[1]?.value ?? 0) < 0.12) return null;
  return ranked[0].id;
}

/** @param {Product} item @param {InventoryCategory[]} categories @param {InventoryItem[]} items */
export function assignProduct(item, categories, items) {
  const primary = categories.find(row => row.id === item.primary_category_id);
  if (!primary) throw Error('Unknown primary aisle. Refresh and try again.');
  const cross = new Set(item.cross_listed_category_ids);
  cross.delete(primary.id);
  const valid = new Set(categories.map(row => row.id));
  for (const id of cross) {
    if (!valid.has(id)) throw Error('Unknown cross-listing. Refresh and try again.');
  }
  if (/paint (sprayer|gun)|airless sprayer|hvlp/i.test(item.name)) {
    const aisle = primary.top_tab === 'TOOLS' ? 'Paint Guns & Sprayers' : toolAisle(item.name);
    const target = categories.find(row => row.subcategory === aisle &&
      row.department === (primary.top_tab === 'TOOLS' ? 'Paint, Caulk & Sundries' : 'Paint Sprayers & Equipment'));
    if (target && target.id !== primary.id) cross.add(target.id);
  }
  return { ...item, cross_listed_category_ids: [...cross], matched_existing_item_id: matchCode(identifiers(item), items) };
}

/** @param {string} name */
function toolAisle(name) {
  return /hvlp|paint gun/i.test(name) ? 'HVLP Paint Guns' : 'Airless Paint Sprayers';
}

/** @param {{vendor:string|null, purchase_date:string|null, line_items:ReadLine[]}} receipt
 * @param {InventoryCategory[]} categories @param {InventoryItem[]} items */
export function receiptSuggestions(receipt, categories, items) {
  const allowed = new Set(categories.map(row => row.id));
  const fallback = categories.find(row => row.top_tab === 'SUPPLIES') ?? categories[0];
  const line_items = receipt.line_items.map(line => {
    const matched = suggestReceiptMatch(line, items);
    const current = items.find(row => row.id === matched);
    const suggested = line.suggested_category_id && allowed.has(line.suggested_category_id) ? line.suggested_category_id : fallback.id;
    return { ...line, matched_existing_item_id: matched, suggested_category_id: current?.primary_category_id ?? suggested,
      is_inventory_candidate: line.is_inventory_candidate && line.qty_purchased > 0 };
  });
  return { ...receipt, line_items };
}

/** @param {string} hint @param {string} categoryId @param {Catalog} data */
export function manualProduct(hint, categoryId, data) {
  const name = hint?.trim() || 'Unidentified item';
  const code = name.match(/(?:#|upc\s+|model\s+)([\w-]+)/i)?.[1];
  const category = data.categories.find(row => row.id === categoryId) ?? data.categories[0];
  /** @type {Product} */
  const item = {
    name, brand: null, item_number: null, model_number: null, upc: null,
    unit_label: 'units', length_ft_each: null, specs_json: {},
    primary_category_id: category.id, cross_listed_category_ids: []
  };
  const match = code && matchCode([code], data.items);
  if (match) return { ...item, matched_existing_item_id: match };
  return assignProduct(item, data.categories, data.items);
}

/** @param {string} text @param {Catalog} data */
export function manualReceipt(text, data) {
  const lines = text.trim().split(/\r?\n/).filter(Boolean);
  const line_items = lines.map(raw_line_text => {
    const [label, code, price] = raw_line_text.split('|').map(part => part.trim());
    const qty = label.match(/^(\d+(?:\.\d+)?)\s*[x×]\s*/i);
    return {
      raw_line_text, clean_product_name: label.slice(qty?.[0].length ?? 0), item_or_upc_code: code || null,
      qty_purchased: Number(qty?.[1] ?? 1), unit_price: price && Number.isFinite(Number(price)) ? Number(price) : null,
      is_inventory_candidate: !/\b(bags?|fees?|snacks?|tax|total|soda|candy)\b/i.test(label)
    };
  });
  return receiptSuggestions({ vendor: null, purchase_date: null, line_items }, data.categories, data.items);
}
