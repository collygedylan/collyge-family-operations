import type { InventoryCategory, InventoryItem, UUID } from './inventory-contracts.ts';

export declare const lowesTaxonomy: InventoryCategory[];
export declare function auditedInventory(categories: InventoryCategory[]): Omit<InventoryItem,
  'total_length_ft' | 'updated_at' | 'raw_photo_url'>[];
export declare function studioPhoto(id: UUID): string | undefined;
export declare function migratePhoto(item: InventoryItem): InventoryItem;
