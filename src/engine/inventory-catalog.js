// @ts-check
/** @import { InventorySnapshot, InventoryCategory, InventoryItem, UnitLabel } from '../core/inventory-contracts.ts' */

import { stockTarget } from '../core/inventory-locations.js';
import { findRow } from './project-readiness.js';

/** @typedef {{department:string, aisle:string, stock:string, query:string, location:string, retainedId?:string, retainedQuery?:string}} Filter */
export const tabs = {
  TOOLS: 'Tools', SUPPLIES: 'Supplies', EQUIPMENT: 'Equipment', HOLIDAY_DECOR: 'Holiday Decor', PROJECTS: 'Projects'
};

/** @type {UnitLabel[]} */
export const units = ['units', 'boxes', 'rolls', 'stakes', 'cords', 'kits', 'tubes', 'cans', 'boards', 'packs', 'knobs', 'jugs'];

/** @param {number} value */
export const format = value => value.toLocaleString('en-US', { maximumFractionDigits: 15 });

/** @param {UnitLabel} unit */
export const singularUnit = unit => unit === 'boxes' ? 'box' : unit.slice(0, -1);

/** @param {number} amount @param {UnitLabel} unit */
export const amountLabel = (amount, unit) => format(amount) + ' ' + (amount === 1 ? singularUnit(unit) : unit);

/** @param {InventorySnapshot} data @param {keyof typeof tabs} tab */
export function catalogFor(data, tab) {
  const categories = data.categories.filter(category => category.top_tab === tab);
  const departments = new Map(categories.map(category => [category.department, category.department_icon]));
  const items = matchingItems(data.items, categories);
  const ready = data.projects.filter(project => project.status === 'READY_TO_START');
  return { items, categories, departments, ready };
}

/** @param {InventoryItem[]} items @param {InventoryCategory[]} categories */
export function matchingItems(items, categories) {
  const ids = new Set(categories.map(row => row.id));
  return items.filter(item => ids.has(item.primary_category_id) || item.cross_listed_category_ids.some(id => ids.has(id)));
}

/** @param {InventoryItem[]} items @param {InventoryCategory[]} categories @param {string} department */
export function footage(items, categories, department) {
  const group = categories.filter(category => category.department === department &&
    (department !== 'Power & Mounting' || category.subcategory === 'Outdoor Extension Cords'));
  return format(matchingItems(items, group).reduce((sum, item) => sum + item.total_length_ft, 0));
}

/** @param {ReturnType<typeof catalogFor>} catalog @param {Filter} filter */
export function visibleCategories(catalog, filter) {
  return catalog.categories.filter(category => (!filter.department || category.department === filter.department)
    && (!filter.aisle || category.id === filter.aisle));
}

/** @param {InventoryItem} item @param {string} query @param {InventoryCategory} category */
function matchesText(item, query, category) {
  const text = [item.name, item.brand, item.item_number, item.model_number, item.upc,
    item.storage_location, ...Object.values(item.specs_json), category.department, category.subcategory];
  const search = text.join(' ').toLowerCase();
  return query.toLowerCase().replaceAll('#', '').trim().split(/\s+/).every(term => search.includes(term));
}

/** @param {InventorySnapshot} data @param {ReturnType<typeof catalogFor>} catalog @param {Filter} filter */
export function visibleItems(data, catalog, filter) {
  const categories = visibleCategories(catalog, filter);
  const result = [];
  for (const item of matchingItems(catalog.items, categories)) {
    const retained = item.id === filter.retainedId;
    const target = stockTarget(item, filter.location);
    if (!retained && filter.location && !target.count) continue;
    if (!retained && filter.stock === 'out' && item.qty_on_hand > 0) continue;
    if (!retained && filter.stock === 'in' && !item.qty_on_hand) continue;
    const primary = findRow(data.categories, item.primary_category_id);
    const category = categories.find(row => row.id === primary.id)
      ?? categories.find(row => item.cross_listed_category_ids.includes(row.id));
    if (!category) throw Error('Missing display category.');
    if (matchesText(item, filter.query, category) || (retained && filter.retainedQuery === filter.query)) {
      result.push({ item, primary, category, target, location: filter.location });
    }
  }
  return result;
}
