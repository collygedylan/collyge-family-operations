export type Json = string | number | boolean | null | Json[] | { [key: string]: Json | undefined };
export type FamilyRole = 'admin' | 'kid';

type Link<Name extends string, Column extends string, Target extends string> = {
  foreignKeyName: Name;
  columns: [Column];
  isOneToOne: false;
  referencedRelation: Target;
  referencedColumns: ['id'];
};

type Table<Row, Required extends keyof Row, Relations extends unknown[] = []> = {
  Row: Row;
  Insert: Pick<Row, Required> & Partial<Omit<Row, Required>>;
  Update: Partial<Row>;
  Relationships: Relations;
};

export type Database = {
  public: {
    Tables: {
      bank_snapshots: Table<{
        id: string;
        account_name: string;
        balance: number;
        captured_at: string;
      }, 'account_name' | 'balance'>;
      cfo_drive_rows: Table<{
        id: string;
        variety_id: string;
        zone: string;
        plant_count: number;
        length_ft: number;
        spacing_ft: number;
      }, 'id' | 'variety_id' | 'zone' | 'plant_count' | 'length_ft' | 'spacing_ft', [Link<'cfo_drive_rows_variety_id_fkey', 'variety_id', 'cfo_drive_varieties'>]>;
      cfo_drive_varieties: Table<{
        id: string;
        name: string;
        block_code: string;
        zone_id: string;
        plant_count: number;
        catalog: Json;
        progress: Json;
      }, 'id' | 'name' | 'block_code' | 'zone_id' | 'plant_count' | 'catalog'>;
      cfo_household_vault: Table<{
        id: string;
        ciphertext_payload: string;
        iv: string;
        salt: string;
        kdf_iterations: number | null;
        format_version: number;
        updated_by: string | null;
        updated_at: string;
      }, 'id' | 'ciphertext_payload' | 'iv' | 'salt' | 'format_version'>;
      cfo_irrigation_zones: Table<{
        id: string;
        zone_id: string;
        name: string;
        schedule: string | null;
        notes: string | null;
        photo_url: string | null;
      }, 'id' | 'zone_id' | 'name'>;
      cfo_que_items: Table<{
        id: string;
        title: string;
        status: string;
        details: Json;
        created_at: string;
      }, 'title'>;
      cfo_stock_items: Table<{
        id: string;
        name: string;
        brand: string | null;
        item_number: string | null;
        model: string | null;
        category: string;
        unit_label: string;
        unit_price: number | null;
        specs: Json;
        image_path: string | null;
        store_search_query: string;
        wood_shop: number;
        well_house: number;
        barn: number;
        green_house: number;
        other_balances: Json;
      }, 'name' | 'category' | 'unit_label' | 'store_search_query'>;
      cfo_stock_ledger: Table<{
        id: string;
        stock_item_id: string;
        location: string;
        delta: number;
        recorded_by: string | null;
        recorded_at: string;
      }, 'stock_item_id' | 'location' | 'delta', [Link<'cfo_stock_ledger_stock_item_id_fkey', 'stock_item_id', 'cfo_stock_items'>]>;
      daily_briefings: Table<{
        id: string;
        briefing_date: string;
        body: string;
        created_at: string;
      }, 'briefing_date' | 'body'>;
      family_events: Table<{
        id: string;
        title: string;
        starts_at: string;
        ends_at: string | null;
        notes: string | null;
      }, 'title' | 'starts_at'>;
      household_bills: Table<{
        id: string;
        payee: string;
        amount: number;
        due_date: string;
        paid_at: string | null;
      }, 'payee' | 'amount' | 'due_date'>;
      shopping_items: Table<{
        id: string;
        item_name: string;
        qty_notes: string | null;
        category: 'staple' | 'one_off';
        added_by: string | null;
        status: 'pending_approval' | 'approved' | 'denied' | 'purchased';
        approved_by: string | null;
        last_purchased_at: string | null;
        created_at: string;
        updated_at: string;
      }, 'item_name'>;
      user_access: Table<{
        email: string;
        user_id: string | null;
        display_name: string;
        role: FamilyRole;
        is_active: boolean;
        can_edit_drive_mode: boolean;
        can_edit_av: boolean;
        can_edit_que: boolean;
        can_edit_smart_field: boolean;
        can_edit_map_zones: boolean;
        can_edit_schedule: boolean;
        can_edit_inventory: boolean;
        can_edit_stockroom: boolean;
        can_edit_woodshop: boolean;
        can_edit_labor: boolean;
        can_edit_finance: boolean;
        can_edit_storefront: boolean;
        can_edit_agronomy: boolean;
        can_edit_ops_equipment: boolean;
        can_edit_materials_bom: boolean;
        can_edit_holiday_decor: boolean;
        can_edit_farm_photos: boolean;
        can_edit_profit_mulch: boolean;
        can_edit_farm_brain: boolean;
        can_edit_comms: boolean;
        can_edit_table_management: boolean;
        can_edit_boston_tracker: boolean;
        can_edit_personal_finance: boolean;
        can_manage_user_access: boolean;
        can_view_finance_vault: boolean;
        can_approve_shopping: boolean;
        updated_at: string;
      }, 'email' | 'display_name' | 'role'>;
    };
    Views: Record<never, never>;
    Functions: {
      current_user_role: { Args: Record<never, never>; Returns: FamilyRole | null };
      user_can: { Args: { perm: Permission }; Returns: boolean };
    };
    Enums: Record<never, never>;
    CompositeTypes: Record<never, never>;
  };
};

type Schema = Database['public']['Tables'];
export type Tables<Name extends keyof Schema> = Schema[Name]['Row'];
export type TablesInsert<Name extends keyof Schema> = Schema[Name]['Insert'];
export type TablesUpdate<Name extends keyof Schema> = Schema[Name]['Update'];
export type Permission = Extract<keyof Tables<'user_access'>, `can_${string}`>;
