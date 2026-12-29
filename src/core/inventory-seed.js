// @ts-check
/** @import { InventoryCategory, InventoryItem, UUID } from './inventory-contracts.ts' */
import { adjustStock, stockFields } from './inventory-locations.js';
import { item, holidayAudit, toolAudit, woodShopAudit, shopBatchTwo } from './inventory-audit.js';
import { lowesTaxonomy, stockroomTaxonomy } from './inventory-taxonomy.js';

export { lowesTaxonomy, stockroomTaxonomy };

const pvc = 'PVC Fittings & Couplings';
const fuel = 'Fuel Cans & Containers';
const barn = { storage_location: 'Barn' };

const shopBatchThree = [
  item(401, 'Cabinet Hardware', 'Style Selections Mitchell 1-3/16-in Matte Black Cabinet Knob', {
    brand: 'Style Selections', item_number: '5977679', qty_on_hand: 17, unit_label: 'knobs',
    specs_json: { notes: '1-3/16" (30 mm) x 1-1/16" (27 mm) • Zinc alloy • Matte black • Mounting hardware included' }
  }),
  item(402, pvc, 'LASCO 2-in Schedule 40 PVC Slip Tee', {
    brand: 'LASCO', model_number: '401-020', upc: '025528146245', qty_on_hand: 4,
    specs_json: { notes: '2" x 2" x 2" Slip x Slip x Slip • SCH 40 • ASTM D-2466 • 280 PSI' }
  }),
  item(403, pvc, 'LASCO 1-1/2-in Schedule 40 PVC Male Adapter', {
    brand: 'LASCO', model_number: '436-015', qty_on_hand: 5, specs_json: { notes: '1-1/2" Slip x MPT • SCH 40 • PVC 1 • NSF-pw • ASTM D2466' }
  }),
  item(404, pvc, 'LASCO 1-1/2-in Schedule 40 PVC Slip Cap', {
    brand: 'LASCO', qty_on_hand: 8,
    specs_json: { notes: '1-1/2" Slip • SCH 40 • PVC 1 • NSF-pw • D2466 • Mold 12 • Made in USA' }
  }),
  item(405, pvc, 'LASCO 1-1/2-in Schedule 40 PVC Slip Coupling', {
    brand: 'LASCO', model_number: '429-015', qty_on_hand: 2,
    specs_json: { notes: '1-1/2" Slip x Slip with center stop • 429-015 family • SCH 40 • PVC 1 • NSF-pw • D2466 • Mold 5 • Made in USA' }
  }),
  item(406, 'String Trimmers', 'STIHL FS 131 R Gas String Trimmer', {
    ...barn, brand: 'STIHL', model_number: 'FS 131 R', qty_on_hand: 5,
    specs_json: { notes: '36.3 cc 4-MIX • Loop handle (R) • Straight solid steel drive shaft • Label 4180-967-1575-A' }
  }),
  item(407, 'Chainsaws', 'STIHL MS 250 Gas Chainsaw', {
    ...barn, brand: 'STIHL', model_number: 'MS 250', qty_on_hand: 2,
    specs_json: { notes: 'Orange/black housing • STIHL bar scabbards included' }
  }),
  item(408, 'Chainsaws', 'STIHL MS 162 Gas Chainsaw', {
    ...barn, brand: 'STIHL', model_number: 'MS 162', specs_json: { notes: 'Orange/white housing • STIHL bar scabbard included' }
  }),
  item(409, 'Pressure Washers', 'PRAMAC Lifter LD35 Contractor-Grade Pressure Washer', {
    ...barn, brand: 'PRAMAC', model_number: 'LD35',
    specs_json: { notes: 'Honda GX390 13.0 HP Commercial • 3500 PSI • 4.0 GPM • 14000 CU • Red cart • 5-slot rack (0°/15°/25°/40°/CHEM)' }
  }),
  item(410, 'Zero-Turn Mowers', 'BigDog Commercial Zero-Turn Mower — Unit A', {
    ...barn, brand: 'BigDog',
    specs_json: { notes: 'Red chassis • Punched-X traction floor pan • Triangular pin-plate deck adjuster • Gray seat without armrests • ROPS • Made in USA' }
  }),
  item(411, 'Zero-Turn Mowers', 'BigDog Commercial Zero-Turn Mower — Unit B', {
    ...barn, brand: 'BigDog',
    specs_json: { notes: 'Red chassis • Smooth floor pan • Spring-assisted foot deck lift • High-back gray seat with armrests • ROPS • Intact BIGDOG decals' }
  }),
  item(412, 'ATVs & Utility Vehicles', 'Yamaha Big Bear 350 Utility ATV', {
    ...barn, brand: 'Yamaha', model_number: 'Big Bear 350',
    specs_json: { notes: 'Tan/beige BIG BEAR 350 bodywork • Black front/rear steel cargo racks • SunF tires' }
  }),
  item(413, 'Sprayers', '12V Poly Tank ATV/UTV Boom & Spot Sprayer', {
    ...barn, specs_json: { voltage: 12, notes: 'Translucent white tank • Dual steel straps • Red frame • Top-mounted pump • Gauge • 3-valve manifold • Coiled hose • Folding spring-loaded steel rear boom' }
  }),
  item(414, 'Coolant & Antifreeze', "O'Reilly Universal 50/50 Prediluted Antifreeze & Coolant (1 Gal)", {
    ...barn, brand: "O'Reilly", model_number: 'ORA5X1-04', qty_on_hand: 4, unit_label: 'jugs',
    specs_json: { notes: '1 U.S. GAL (3.78 L) • Ready to use • DO NOT ADD WATER • Extended Life (150,000 mi / 5 yr) • All makes/models/colors' }
  }),
  item(415, fuel, 'Midwest Can 2-Gallon Gasoline Can', {
    ...barn, brand: 'Midwest Can', model_number: '2310', upc: '079223023103', qty_on_hand: 2, unit_label: 'cans',
    specs_json: { notes: '2 Gallon + 8 oz 2-cycle oil-mix headspace • Safe-Flo / Quick-Flow auto-shutoff spout • Red safety lock • Red HDPE • Made in USA' }
  }),
  item(416, fuel, '5-Gallon Red Gasoline Can (Push-to-Pour Spout)', {
    ...barn, qty_on_hand: 3, unit_label: 'cans',
    specs_json: { notes: '5 GAL (20 L) • Gasoline • Red HDPE • Yellow thumb-button spout • Green safety button • Tethered nozzle cap' }
  }),
  item(417, fuel, '5-Gallon Clear Utility Jug with Filler Hose (Diesel)', {
    ...barn, qty_on_hand: 3, unit_label: 'jugs',
    specs_json: { notes: '5 GAL (20 L) • Diesel • Translucent natural HDPE square motorsport jug • Molded gal/L markings • Hose-clamped filler spout with end plug' }
  }),
  item(418, 'Pole Saws & Pruners', 'STIHL HT 101 Gas Pole Pruner', {
    ...barn, brand: 'STIHL', model_number: 'HT 101',
    specs_json: { notes: 'Orange/white powerhead • Telescoping shaft • STIHL bar/chain • Black shoulder strap' }
  }),
  item(419, 'Edgers', 'STIHL FC 56 C Gas Lawn Edger', {
    ...barn, brand: 'STIHL', model_number: 'FC 56 C', specs_json: { notes: 'Straight shaft • Metal edger blade • Orange guard • Depth wheel' }
  }),
  item(420, 'String Trimmers', 'STIHL FS 56 RC Gas String Trimmer', {
    ...barn, brand: 'STIHL', model_number: 'FS 56 RC', qty_on_hand: 3,
    specs_json: { notes: 'Loop handle (R) • Straight shaft • 4144-967-15... decal' }
  }),
  item(421, 'Leaf Blowers', 'STIHL BR 550 Gas Backpack Leaf Blower', {
    ...barn, brand: 'STIHL', model_number: 'BR 550',
    specs_json: { notes: 'Commercial orange/white blower housing • Backpack harness • Flex tube and throttle handle' }
  })
];

/** @param {InventoryCategory[]} categories @param {string} aisle @param {boolean} [batchThree] @returns {UUID} */
function resolveAisle(categories, aisle, batchThree = false) {
  const directory = batchThree ? stockroomTaxonomy : lowesTaxonomy;
  const matches = directory.filter(row => row.subcategory === aisle &&
    (!batchThree || aisle !== 'Zero-Turn Mowers' || row.top_tab === 'EQUIPMENT'));
  if (matches.length !== 1) throw Error('Ambiguous or missing seed aisle: ' + aisle);
  const seed = matches[0];
  const category = categories.find(row => row.top_tab === seed.top_tab &&
    row.department === seed.department && row.subcategory === seed.subcategory);
  const existing = category ?? categories.find(row => row.id === seed.id);
  if (!existing) throw Error('Missing inventory category: ' + aisle);
  return existing.id;
}

const audit = [...holidayAudit, ...toolAudit, ...woodShopAudit];

// Resolve by permanent audit ID so renamed and relocated stock keeps its original thumbnail.
const catalog = [...audit, ...shopBatchTwo, ...shopBatchThree];
const batchIds = new Set(shopBatchThree.map(row => row.id));
const spikes = shopBatchTwo.find(row => row.model_number === '1984-10');
const reconciledModels = shopBatchThree.slice(-3);

/** @param {InventoryItem} row @param {typeof audit[number]} seed */
function sameProduct(row, seed) {
  if (isInventorySeed(row.id)) return row.id === seed.id;
  const keys = new Set(productKeys(row));
  return productKeys(seed).some(code => keys.has(code));
}

/** Record the audit on the affected row, so later edits and repeated syncs never replay it.
 * @param {InventoryItem} row @returns {InventoryItem} */
export function reconcileBatch(row) {
  if (row.specs_json?.shop_batch_three) return row;
  const increase = spikes && sameProduct(row, spikes);
  const specs_json = { ...row.specs_json, shop_batch_three: true };
  if (increase) return { ...row, ...adjustStock(row, 8, 'Wood Shop'), specs_json };
  const match = reconciledModels.find(seed => sameProduct(row, seed));
  if (!match) return row;
  const fields = stockFields(row);
  if (Object.keys(fields.location_balances).length > 1) return { ...row, specs_json };
  const counts = stockFields({ qty_on_hand: match.qty_on_hand, storage_location: fields.location });
  return { ...row, ...counts, specs_json };
}

const studio = new Map(catalog.map(({ id, name }) => {
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/-$/, '');
  const folder = batchIds.has(id) ? 'src' : 'assets';
  return [id, './' + folder + '/inventory-stock/' + slug + '.webp?v=08'];
}));

/** @param {UUID} id */
export function studioPhoto(id) {
  return studio.get(id);
}

/** @param {InventoryItem} item @returns {InventoryItem} */
export function migratePhoto(item) {
  const path = studioPhoto(item.id);
  if (!path || ['CLEANING', 'QUEUED'].includes(item.photo_status)) return item;
  const current = item.stock_photo_url?.trim();
  if (current === path && (item.photo_status === 'READY' || (item.photo_status === 'USE_RAW' && item.raw_photo_url))) return item;
  if (current !== path && current && !obsolete(current)) return item;
  const preferRaw = item.raw_photo_url && !obsolete(item.raw_photo_url) &&
    (item.photo_status === 'USE_RAW' || (!current && item.photo_status !== 'READY'));
  return { ...item, stock_photo_url: path, photo_status: preferRaw ? 'USE_RAW' : 'READY' };
}

/** @param {string} url */
function obsolete(url) {
  if (/^(data:image\/(jpeg|png|webp)|local-photo:|https:\/\/(?:drive|lh\d+)\.google(?:usercontent)?\.com\/)/i.test(url)) return false;
  if (/^\/inventory-stock\/[a-f0-9-]{36}\.webp\?/i.test(url)) return false;
  return /^data:image\/svg/i.test(url) || /(?:placeholder|simulated|no[-_]image|\.svg(?:[?#]|$))/i.test(url) ||
    /^(?:\/|\.\.?\/)?(?:(?:assets|public|src)\/)?inventory-stock\//.test(url) ||
    /^(?:\.\.?\/)?(?:assets|public)\//.test(url);
}

/** @typedef {Omit<InventoryItem, 'total_length_ft'|'updated_at'|'raw_photo_url'>} SeedRow */

/** @param {InventoryCategory[]} categories @param {typeof audit} rows @returns {SeedRow[]} */
function resolveRows(categories, rows) {
  return rows.map(({ aisle, crossList, ...fields }) => {
    const path = studioPhoto(fields.id);
    if (!path) throw Error('Missing catalog photo for ' + fields.name);
    return {
      ...fields, stock_photo_url: path, photo_status: 'READY',
      primary_category_id: resolveAisle(categories, aisle, batchIds.has(fields.id)),
      cross_listed_category_ids: crossList ? [resolveAisle(categories, crossList)] : []
    };
  });
}

/** @param {InventoryCategory[]} categories */
export function auditedInventory(categories) {
  return resolveRows(categories, audit);
}

/** @param {Pick<InventoryItem, 'id'|'item_number'|'model_number'|'upc'|'name'>} row */
function productKeys(row) {
  const codes = [row.item_number, row.model_number, row.upc].map(value =>
    value?.toLowerCase().replace(/[^a-z0-9]/g, '')).filter(Boolean);
  const name = row.name.toLowerCase().replace(/[^a-z0-9]/g, '');
  return [row.id, 'name:' + name, ...codes.map(code => 'code:' + code)];
}

/** @param {UUID} id */
export function isInventorySeed(id) {
  return studio.has(id);
}

/** Permanent IDs take precedence over editable product codes. A rekeyed
 * import can stand in for one seed only, even when two models overlap.
 * @param {typeof audit} rows @param {InventoryItem[]} existing */
function absentRows(rows, existing) {
  const known = new Set(existing.map(row => row.id));
  const candidates = rows.filter(row => !known.has(row.id));
  const keys = new Map(candidates.map(row => [row.id, productKeys(row)]));
  for (const item of existing) {
    if (isInventorySeed(item.id)) continue;
    const codes = new Set(productKeys(item));
    const matches = candidates.filter(row => keys.get(row.id)?.some(code => codes.has(code)));
    const match = matches.length === 1 ? matches[0] : matches.find(row => row.name === item.name);
    if (match) known.add(match.id);
  }
  return candidates.filter(row => !known.has(row.id));
}

/** @param {InventoryCategory[]} categories @param {InventoryItem[]} existing */
export function missingInventory(categories, existing) {
  return resolveRows(categories, absentRows(catalog, existing));
}

/** @param {InventoryCategory[]} categories @param {InventoryItem[]} existing */
export function missingShopBatchTwo(categories, existing) {
  return resolveRows(categories, absentRows(shopBatchTwo, existing));
}
