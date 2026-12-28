import type { InventoryCategory, InventoryItem } from './inventory-contracts.ts';

export declare const lowesTaxonomy: InventoryCategory[];
export declare function auditedInventory(categories: InventoryCategory[]): Omit<InventoryItem,
  'total_length_ft' | 'updated_at' | 'upc' | 'raw_photo_url' | 'stock_photo_url' | 'photo_status'>[];
