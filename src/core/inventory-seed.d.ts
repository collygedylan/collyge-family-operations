import type { InventoryCategory, InventoryItem, UUID } from './inventory-contracts.ts';

export declare const stockroomTaxonomy: InventoryCategory[];
export declare function reconcileBatch(item: InventoryItem): InventoryItem;
export declare const lowesTaxonomy: InventoryCategory[];
export declare function auditedInventory(categories: InventoryCategory[]): Omit<InventoryItem,
  'total_length_ft' | 'updated_at' | 'raw_photo_url'>[];
export declare function isInventorySeed(id: UUID): boolean;
export declare function missingInventory(categories: InventoryCategory[], existing: InventoryItem[]): ReturnType<typeof auditedInventory>;
export declare function missingShopBatchTwo(categories: InventoryCategory[], existing: InventoryItem[]): ReturnType<typeof auditedInventory>;
export declare function studioPhoto(id: UUID): string | undefined;
export declare function migratePhoto(item: InventoryItem): InventoryItem;
