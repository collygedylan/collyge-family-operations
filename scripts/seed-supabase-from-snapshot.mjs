import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { escapeIdentifier } from 'pg';
import { landscapeCatalog } from '../src/core/agronomy-landscape-catalog.js';
import { productionCatalog } from '../src/core/agronomy-production-catalog.js';
import { sheetsInventory } from '../src/services/inventory-sync.js';
import { migrationPath, transaction } from './sync-user-access-csv.mjs';

const tools = [
  {
    id: 'c01179e0-0001-4000-8000-000000000422',
    name: 'Project Source 2-Piece Caulk Finishing Set', brand: 'Project Source',
    item_number: '6565079', model: 'LWSC02', unit_price: 8.98, category: 'Caulking Tools',
    image_path: './assets/inventory-stock/project-source-6565079.webp',
    store_search_query: 'Project Source LWSC02 6565079 2-Piece Caulk Finishing Set'
  },
  {
    id: 'c01179e0-0001-4000-8000-000000000423',
    name: 'Kobalt 1-in Poly Cutter (1-5/16-in OD / 3/4-in PVC)', brand: 'Kobalt',
    item_number: '9023832', model: '9023832', unit_price: 16.98, category: 'Pipe Cutters',
    image_path: './assets/inventory-stock/kobalt-9023832.webp',
    store_search_query: 'Kobalt 9023832 1-in Poly Cutter 1-5/16-in'
  },
  {
    id: 'c01179e0-0001-4000-8000-000000000424',
    name: 'General Pipe Cleaners AutoCut 1/2-in Copper Tubing Cutter', brand: 'General Pipe Cleaners',
    item_number: '2416790', model: 'ATC12', unit_price: 23.97, category: 'Pipe Cutters',
    image_path: './assets/inventory-stock/general-atc12-2416790.webp',
    store_search_query: 'General Pipe Cleaners ATC12 AutoCut 1/2-in Copper Tubing Cutter'
  }
];

function records(table) {
  const [header, ...rows] = table;
  return rows.map(row => Object.fromEntries(header.map((name, i) => [name, row[i] ?? null])));
}

function balances(source) {
  const { 'Wood Shop': shop = 0, 'Wood Shop Storage': storage = 0, 'Well House': well = 0,
    Barn: barn = 0, 'Green House': greenhouse = 0, Greenhouse: alternate = 0, ...other } = source;
  return {
    wood_shop: shop + storage, well_house: well, barn,
    green_house: greenhouse + alternate, other_balances: other
  };
}

function stockItem(item, categories) {
  const { id, name, brand, item_number, model_number, unit_label } = item;
  const category = categories.get(item.primary_category_id);
  assert.ok(category, 'Unknown inventory category');
  return {
    id, name, brand, item_number, model: model_number, category: category.subcategory,
    unit_label, unit_price: item.unit_price ?? null, image_path: item.stock_photo_url ?? null,
    specs: {
      ...item.specs_json, upc: item.upc, length_ft_each: item.length_ft_each,
      source_location: item.storage_location, category_id: item.primary_category_id,
      cross_listed_category_ids: item.cross_listed_category_ids
    },
    store_search_query: [brand, model_number, item_number, name].filter(Boolean).join(' '),
    ...balances(item.location_balances)
  };
}

function inventory(tabs) {
  const settings = records(tabs.App_Settings);
  const stock = settings.filter(r => r.key.startsWith('stockroom_inventory_items_'));
  const source = new Map(stock.map(({ value }) => {
    const item = JSON.parse(value);
    return [item.id, item];
  }));
  assert.equal(source.size, 111, 'Incomplete stock snapshot');
  const data = sheetsInventory({ App_Settings: settings });
  const categories = new Map(data.categories.map(c => [c.id, c]));
  const items = data.items.map(item => {
    const original = source.get(item.id);
    assert.equal(item.qty_on_hand, original?.qty_on_hand, 'Catalog quantity differs from snapshot');
    assert.deepEqual(item.location_balances, original.location_balances, 'Location changes need review');
    return stockItem(item, categories);
  });
  for (const tool of tools) {
    assert.ok(!items.some(item => item.item_number === tool.item_number), 'Tool already in catalog');
    items.push({ ...tool, unit_label: 'units', specs: {}, ...balances({ 'Wood Shop': 1 }) });
  }
  return items;
}

function plantingPlan() {
  const varieties = [];
  const fields = [];
  for (const plant of [...productionCatalog, ...landscapeCatalog]) {
    const { id, name, blockCode, zoneId, qty, allocations, ...catalog } = plant;
    catalog.allocations = [];
    varieties.push({ id, name, block_code: blockCode, zone_id: zoneId, plant_count: qty, catalog });
    for (const { rows, ...placement } of allocations) {
      catalog.allocations.push(placement);
      for (const row of rows ?? []) {
        fields.push({ id: row.id, variety_id: id, zone: placement.zone, plant_count: row.qty,
          length_ft: row.length, spacing_ft: row.spacing });
      }
    }
  }
  return { varieties, fields };
}

function encryptedVault(table) {
  if (!table || table.length === 1) return [];
  return records(table).map(({ id, record_json }) => {
    const record = JSON.parse(record_json);
    const envelope = JSON.parse(record.payload);
    const { data, iv, salt, v, kdf_iterations, iterations } = envelope;
    assert.ok(id === record.id && v === 1, 'Unsupported vault format');
    assert.ok(Buffer.from(data, 'base64').length > 16, 'Incomplete ciphertext');
    assert.ok(Buffer.from(iv, 'base64').length === 12, 'Invalid vault IV');
    assert.ok(Buffer.from(salt, 'base64').length === 16, 'Invalid vault salt');
    return { id, ciphertext_payload: data, iv, salt, format_version: v,
      kdf_iterations: kdf_iterations ?? iterations ?? null };
  });
}

function validate(tables) {
  const expected = { cfo_stock_items: 114, cfo_drive_varieties: 104, cfo_drive_rows: 81, cfo_irrigation_zones: 16 };
  for (const [table, size] of Object.entries(expected)) {
    const ids = tables[table].map(r => r.id);
    assert.equal(ids.length, size, table + ' count');
    assert.equal(new Set(ids).size, size, table + ' duplicate IDs');
  }
  assert.equal(tables.cfo_drive_varieties.reduce((n, r) => n + r.plant_count, 0), 5059);
  assert.ok(tables.cfo_irrigation_zones.every(row => /^Z([1-9]|1[0-6])$/.test(row.id)));
}

async function prepare() {
  const file = join(homedir(), 'Downloads', 'cfo-sheets-backup.json');
  const { tabs } = JSON.parse(await readFile(file, 'utf8'));
  const { varieties, fields } = plantingPlan();
  const tables = {
    cfo_stock_items: inventory(tabs),
    cfo_drive_varieties: varieties,
    cfo_drive_rows: fields,
    cfo_irrigation_zones: records(tabs.Irrigation_Zones),
    cfo_household_vault: encryptedVault(tabs.Household_Finance)
  };
  validate(tables);
  return tables;
}

async function insertMissing(client, name, rows) {
  if (!rows.length) return 0;
  const target = 'public.' + escapeIdentifier(name);
  const columns = Object.keys(rows[0]).map(escapeIdentifier).join(', ');
  const sql = `insert into ${target} (${columns})
    select ${columns} from jsonb_populate_recordset(null::${target}, $1::jsonb)
    on conflict (id) do nothing`;
  return (await client.query(sql, [JSON.stringify(rows)])).rowCount;
}

async function verify(client, name, rows) {
  const target = 'public.' + escapeIdentifier(name);
  const sql = `select count(*)::int as total,
    count(*) filter (where to_jsonb(actual) @> expected.row)::int as matched
    from ${target} actual left join jsonb_array_elements($1::jsonb) expected(row)
    on actual.id::text = expected.row->>'id'`;
  const [counts] = (await client.query(sql, [JSON.stringify(rows)])).rows;
  if (counts.total !== rows.length || counts.matched !== rows.length) {
    throw Error(name + ' differs from the source. Existing rows were not overwritten.');
  }
  return counts.total;
}

async function load(client, tables, write) {
  const report = {};
  for (const [name, rows] of Object.entries(tables)) {
    const inserted = write ? await insertMissing(client, name, rows) : 0;
    report[name] = { inserted, verified: await verify(client, name, rows) };
  }
  const total = await client.query('select sum(plant_count)::int as plants from public.cfo_drive_varieties');
  report.plants = total.rows[0].plants;
  assert.equal(report.plants, 5059);
  return report;
}

async function rehearse(client, tables) {
  await client.query(await readFile(migrationPath(), 'utf8'));
  const first = await load(client, tables, true);
  const second = await load(client, tables, true);
  for (const name of Object.keys(tables)) assert.equal(second[name].inserted, 0);
  return { rehearsal: first, repeatedInserts: 0 };
}

async function main(mode = '--check') {
  const tables = await prepare();
  if (mode === '--check') return Object.fromEntries(Object.entries(tables).map(([name, rows]) => [name, rows.length]));
  if (mode === '--rehearse') return transaction(client => rehearse(client, tables), { rollback: true });
  if (!['--apply', '--verify'].includes(mode)) throw Error('Use --check, --rehearse, --apply, or --verify');
  return transaction(client => load(client, tables, mode === '--apply'));
}

if (fileURLToPath(import.meta.url) === process.argv[1]) {
  main(process.argv[2]).then(report => console.info(report)).catch(error => {
    console.error('Seed failed:', error.code ?? error.message);
    process.exitCode = 1;
  });
}
