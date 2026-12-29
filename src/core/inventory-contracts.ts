export type UUID = `${string}-${string}-${string}-${string}-${string}`;
export type TopTab = 'TOOLS' | 'EQUIPMENT' | 'SUPPLIES' | 'HOLIDAY_DECOR';
export type UnitLabel = 'units' | 'boxes' | 'rolls' | 'stakes' | 'cords' | 'kits' | 'tubes' | 'cans' | 'boards' | 'packs' | 'knobs' | 'jugs';
export type PhotoStatus = 'NONE' | 'QUEUED' | 'CLEANING' | 'READY' | 'USE_RAW';
export type ProjectStatus = 'WAITING_ON_SUPPLIES' | 'READY_TO_START' | 'IN_PROGRESS' | 'COMPLETED';
export type SourceType = 'RAPID_AUDIT' | 'SINGLE_PHOTO' | 'RECEIPT_SCAN' | 'MANUAL_STEPPER';
export type Json = string | number | boolean | null | Json[] | { [key: string]: Json };

export interface InventoryCategory {
  id: UUID;
  top_tab: TopTab;
  department: string;
  department_icon: string;
  subcategory: string;
  sort_order: number;
}

export interface InventorySpecs {
  shop_batch_three?: boolean;
  location_balances?: Record<string, number>;
  bulb_count?: number;
  wire_color?: string;
  wattage?: number;
  amperage?: number;
  max_connect_sets?: number;
  voltage?: number;
  battery_included?: boolean;
  size_or_volume?: string;
  color_or_finish?: string;
  notes?: string;
  lighted_length_ft_each?: number;
  sets_per_box?: number;
  pieces_per_box?: number;
}

export interface InventoryItem {
  id: UUID;
  primary_category_id: UUID;
  cross_listed_category_ids: UUID[];
  name: string;
  brand: string | null;
  item_number: string | null;
  model_number: string | null;
  upc: string | null;
  qty_on_hand: number;
  unit_label: UnitLabel;
  length_ft_each: number | null;
  readonly total_length_ft: number;
  specs_json: InventorySpecs;
  storage_location: string;
  location_balances?: Record<string, number>;
  quantity?: number;
  location?: string;
  raw_photo_url: string | null;
  stock_photo_url: string | null;
  photo_status: PhotoStatus;
  updated_at: string;
}

export interface Project {
  id: UUID;
  title: string;
  description: string | null;
  status: ProjectStatus;
  ready_notified_at: string | null;
}

export interface ProjectRequirement {
  id: UUID;
  project_id: UUID;
  inventory_item_id: UUID;
  required_qty: number;
  is_consumable: boolean;
}

export interface InventoryTransaction {
  id: UUID;
  source_type: SourceType;
  vendor: string | null;
  receipt_image_url: string | null;
  payload_json: Json;
  created_at: string;
}

export interface ProjectReadyEvent {
  type: 'PROJECT_READY';
  active: true;
  project_id: UUID;
  ready_notified_at: string;
}

export interface ProjectReadyBanner extends ProjectReadyEvent {
  title: string;
}

export interface InventorySnapshot {
  categories: InventoryCategory[];
  items: InventoryItem[];
  projects: Project[];
  requirements: ProjectRequirement[];
  transactions: InventoryTransaction[];
}

export interface ReceiptLine {
  raw_line_text: string;
  clean_product_name: string;
  item_or_upc_code: string | null;
  qty_purchased: number;
  unit_price: number | null;
  suggested_category_id: UUID;
  matched_existing_item_id: UUID | null;
  is_inventory_candidate: boolean;
  override_aisle?: boolean;
}

export interface InventoryInput extends Partial<Omit<InventoryItem, 'qty_on_hand' | 'length_ft_each'>> {
  qty_on_hand?: number | string;
  length_ft_each?: number | string;
  use_raw?: boolean;
  delta?: number;
  operation?: 'move' | 'transfer' | 'adjust' | 'breakdown';
  from?: string;
  to?: string;
  amount?: number;
  title?: string;
  description?: string;
  planned?: boolean;
  project_id?: UUID;
  inventory_item_id?: UUID;
  required_qty?: number | string;
  is_consumable?: boolean;
  parent?: UUID;
  subcategory?: string;
  line_items?: ReceiptLine[];
  vendor?: string;
  purchase_date?: string;
  receiptImageUrl?: string;
  transactionId?: UUID;
  intake?: 'SINGLE_PHOTO' | 'RAPID_AUDIT';
  original?: string | null;
}
