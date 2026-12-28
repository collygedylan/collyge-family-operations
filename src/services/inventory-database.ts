import type { InventoryCategory, InventoryItem, ProjectReadyBanner, UUID } from '../core/inventory-contracts.ts';

// A single connected session. The caller owns connection lifetime and authentication.
export interface InventoryDatabase {
  query<T extends object>(sql: string, params?: unknown[]): Promise<{ rows: T[] }>;
}

export async function listCategories(db: InventoryDatabase): Promise<InventoryCategory[]> {
  const result = await db.query<InventoryCategory>(
    'SELECT * FROM inventory_categories ORDER BY sort_order, department, subcategory, id'
  );
  return result.rows;
}

export async function addCategory(db: InventoryDatabase, category: Omit<InventoryCategory, 'id'>): Promise<InventoryCategory> {
  const { top_tab, department, department_icon, subcategory, sort_order } = category;
  const result = await db.query<InventoryCategory>(`
    INSERT INTO inventory_categories (top_tab, department, department_icon, subcategory, sort_order)
    VALUES ($1, $2, $3, $4, $5) RETURNING *
  `, [top_tab, department, department_icon, subcategory, sort_order]);
  return result.rows[0];
}

export async function listInventory(db: InventoryDatabase, aisle?: UUID): Promise<InventoryItem[]> {
  // Serialize at the database boundary so numeric and timestamptz match the JSON contracts.
  const result = await db.query<{ item: InventoryItem }>(`
    SELECT to_jsonb(i) AS item FROM inventory_items i
    WHERE $1::uuid IS NULL OR primary_category_id = $1 OR cross_listed_category_ids @> ARRAY[$1::uuid]
    ORDER BY name, id
  `, [aisle ?? null]);
  return result.rows.map(row => row.item);
}

export async function evaluateProjectReadiness(db: InventoryDatabase): Promise<void> {
  await db.query('SELECT "evaluateProjectReadiness"()');
}

// Use the same reader on initial connection and on project_ready notifications.
// A delayed delivery cannot reactivate a banner for a project that lost stock.
export async function activeProjectBanners(db: InventoryDatabase, project?: UUID): Promise<ProjectReadyBanner[]> {
  const result = await db.query<{ banner: ProjectReadyBanner }>(`
    SELECT json_build_object('type', 'PROJECT_READY', 'active', true,
      'project_id', id, 'title', title, 'ready_notified_at', ready_notified_at) AS banner
    FROM projects
    WHERE status = 'READY_TO_START' AND ready_notified_at IS NOT NULL
      AND ($1::uuid IS NULL OR id = $1)
    ORDER BY ready_notified_at DESC, id
  `, [project ?? null]);
  return result.rows.map(row => row.banner);
}
