const columns = {
  Zones: 'id name description photo_url',
  Crop_Blocks: 'id zone_id crop variety planted_on status photo_url',
  Irrigation_Zones: 'id zone_id name schedule notes photo_url',
  Schedule_Tasks: 'id title zone_id assigned_to due_on status notes photo_url',
  Containers_Supplies: 'id name quantity unit location photo_url',
  Woodshop_SKUs: 'id name description price published cost notes photo_url',
  Labor_Logs: 'id username task_id date hours notes photo_url',
  Finance_Ledger: 'id date category amount description photo_url',
  App_Settings: 'key value',
  Store_Orders: 'id sku_id customer quantity total status notes photo_url'
};

export function requireValid(valid, code) {
  if (!valid) throw Error(code);
}

export function keyFor(tab) {
  return tab === 'App_Settings' ? 'key' : 'id';
}
export function validateRows(tab, rows) {
  requireValid(Object.hasOwn(columns, tab), 'invalid_tab');
  requireValid(Array.isArray(rows) && rows.length > 0 && rows.length <= 200, 'invalid_rows');
  const fields = columns[tab].split(' ');
  const seen = new Set();
  for (const row of rows) {
    requireValid(row && typeof row === 'object' && !Array.isArray(row), 'invalid_row');
    const key = row[keyFor(tab)];
    requireValid(typeof key === 'string' && /^[\w-]{1,128}$/.test(key) && !seen.has(key), 'invalid_key');
    seen.add(key);
    for (const [field, value] of Object.entries(row)) validateCell(fields, field, value);
  }
}

function validateCell(fields, field, value) {
  requireValid(fields.includes(field), 'invalid_field');
  if (Number.isFinite(value) || typeof value === 'boolean') return;
  requireValid(typeof value === 'string' && value.length <= 49000 && !/^\s*=/.test(value), 'invalid_value');
}

export const workspaceTabs = Object.keys(columns);
