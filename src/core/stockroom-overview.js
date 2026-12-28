// @ts-check
import { catalogFor, tabs } from '../engine/inventory-catalog.js';

export const stockTabs = Object.freeze({ ALL: 'Stock Room', ...tabs });

/** @param {import('./inventory-contracts.ts').InventorySnapshot} data @param {keyof typeof stockTabs} tab */
export function stockCatalog(data, tab) {
  if (tab !== 'ALL') return catalogFor(data, tab);
  const { categories, items } = data;
  const departments = new Map(categories.map(row => [row.department, row.department_icon]));
  const { ready } = catalogFor(data, 'PROJECTS');
  return { items, categories, departments, ready };
}
