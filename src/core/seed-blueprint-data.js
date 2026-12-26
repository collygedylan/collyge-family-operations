import { APP_NAME } from './env-config.js';
import { accounts } from './family-auth.js';
import { schedule, supplies, shop } from './seed-schedule-and-shop.js';

export const westville = Object.freeze({
  address: '472620 & 472648 S 4725 Rd, Westville',
  latitude: 36.0141,
  longitude: -94.6068
});

const location = westville.address + ' (' + westville.latitude + ', ' + westville.longitude + ')';
const zones = [
  ['ZONE_1A', 'North Christmas trees', '0.80 ac, ENE → WSW downhill, 8′ alleys, BigDog 60″ → 42″.'],
  ['ZONE_1B', 'Berries, grapes & figs', '1.35 ac, ENE → WSW downhill, 10.5′ alleys, BigDog 72″/60″. '
    + 'Blueberries on 12″ high pine-bark, peat and sulfur berms, pH 4.8–5.2. No strawberries or wood row frames.'],
  ['GH_30X84', '30 × 84 greenhouse', '2,520 sq ft plus gravel pad. Two 70′ mist benches. '
    + 'Citrus in 20-gal handled pots, indoors Nov–Mar above 38°F.'],
  ['ZONE_2', 'Dwarf bush cherries', '0.35 ac, NNE → SSW downhill, 12′ alleys × 6′ in-row. '
    + 'Five alternating rows. Sole cherry block.'],
  ['DAD_EXCLUSION', '472648 S 4725 Rd + south woods', 'Strict exclusion. No planting.'],
  ['ZONE_3A', 'Semi-dwarf orchard', '1.45 ac, NNE → SSW downhill, 16′ alleys.'],
  ['ZONE_3B', 'South Christmas trees', '2.21 ac, NNE → SSW downhill, 8′ alleys. '
    + 'Across both Christmas tree blocks, plant 800 annually in 2027–2031 for 4,000 total.'],
  ['LANDSCAPE_HEADER', 'Landscape & pool', '1,150 LF dirt-road flowerbed hiding 2″ layflat, driveway curve, '
    + 'existing house corners and 64 × 32 pool hangout at -3.25 ft with wood timber walls.']
];

const plan = [
  ['TREES_N', 'ZONE_1A', 1250, 'Christmas Trees', 'Leyland Cypress, Carolina Sapphire Arizona Cypress'],
  ['BLUE', 'ZONE_1B', 400, 'Blueberries', 'Duke, Blueray, Legacy, Premier, Powderblue'],
  ['BLACK', 'ZONE_1B', 570, 'Thornless Blackberries', 'Natchez, Ouachita, Sweet-Ark Ponca, Prime-Ark Freedom'],
  ['RASP', 'ZONE_1B', 300, 'Raspberries', 'Jewel, Heritage, Anne'],
  ['GRAPE', 'ZONE_1B', 138, 'Grapes', 'Jupiter, Reliance, Mars, Concord'],
  ['ELDER', 'ZONE_1B', 60, 'Elderberries', 'Wyldewood'],
  ['FIG', 'ZONE_1B', 40, 'Figs', 'Chicago Hardy'],
  ['LEMON', 'GH_30X84', 24, 'Potted Citrus', 'Meyer Lemon'],
  ['LIME', 'GH_30X84', 16, 'Potted Citrus', 'Lime'],
  ['SATSUMA', 'GH_30X84', 12, 'Potted Citrus', 'Owari Satsuma'],
  ['ORANGE', 'GH_30X84', 8, 'Potted Citrus', 'Blood Orange'],
  ['ROMEO', 'ZONE_2', 90, 'Dwarf Bush Cherries', 'Dwarf Romeo'],
  ['JULIET', 'ZONE_2', 90, 'Dwarf Bush Cherries', 'Dwarf Juliet'],
  ['APPLE', 'ZONE_3A', 140, 'Semi-Dwarf Orchard Trees', 'Apples'],
  ['PEAR', 'ZONE_3A', 70, 'Semi-Dwarf Orchard Trees', 'Pears'],
  ['PEACH', 'ZONE_3A', 110, 'Semi-Dwarf Orchard Trees', 'Peaches'],
  ['MIXED', 'ZONE_3A', 35, 'Semi-Dwarf Orchard Trees', 'Plums, Nectarines, Fuyu Persimmons'],
  ['TREES_S', 'ZONE_3B', 2750, 'Christmas Trees', 'Virginia Pine, Leyland Cypress, Arizona Cypress'],
  ['ORNAMENTAL', 'LANDSCAPE_HEADER', 190, 'Ornamentals', 'Landscape mix']
];

export const cropBlocks = plan.map(([id, zone_id, quantity, crop, variety]) => ({
  id, zone_id, quantity, crop, variety, status: 'Planned'
}));

export function countPlants(blocks) {
  const totals = { production: 0, ornamental: 0 };
  for (const block of blocks) {
    const kind = block.zone_id === 'LANDSCAPE_HEADER' ? 'ornamental' : 'production';
    totals[kind] += block.quantity;
  }
  return totals;
}

function zoneRow([id, name, notes]) {
  const blocks = cropBlocks.filter(block => block.zone_id === id);
  const detail = blocks.map(row => row.quantity + ' ' + row.crop + ' (' + row.variety + ')');
  const plants = detail.join(', ') || '0 plants';
  return { id, name, description: [location, notes, plants].join(' · ') };
}

const watering = [
  ['ZONE_1A', 'North trees 1'], ['ZONE_1A', 'North trees 2'],
  ['ZONE_1B', 'Blueberry berms'], ['ZONE_1B', 'Cane berries'], ['ZONE_1B', 'Grapes, elderberries & figs'],
  ['GH_30X84', 'Greenhouse'], ['ZONE_2', 'Bush cherries'], ['ZONE_3A', 'Orchard'],
  ['ZONE_3B', 'South trees 1'], ['ZONE_3B', 'South trees 2'], ['ZONE_3B', 'South trees 3'],
  ['LANDSCAPE_HEADER', 'Landscape']
];

export const irrigationZones = watering.map(([zone_id, name], index) => ({
  id: 'IRR_' + String(index + 1).padStart(2, '0'),
  zone_id,
  name,
  schedule: 'Sequential ' + (index + 1) + ' of 12 · one at a time · 8–10 GPM',
  notes: '90-ft 1 HP well, CSV1A 50 PSI valve, Sched-80 steel asphalt sleeve with 2″ Camlocks, '
    + '3/4″ poly and 5-GPH downward micro-sprayers.'
}));

// Sheet headers are fixed. The zone descriptions preserve the full planting allocation on Drive.
export function blueprint() {
  return {
    Family_Users: accounts,
    Zones: zones.map(zoneRow),
    Crop_Blocks: cropBlocks,
    Irrigation_Zones: irrigationZones,
    Schedule_Tasks: schedule,
    Containers_Supplies: supplies,
    Woodshop_SKUs: shop,
    Labor_Logs: [],
    Finance_Ledger: [],
    App_Settings: [{ key: 'app_name', value: APP_NAME }, { key: 'time_zone', value: 'America/Chicago' }],
    Store_Orders: []
  };
}

const plannedCounts = new Map(cropBlocks.map(row => [row.id, row.quantity]));
const parTargets = new Map(supplies.map(row => [row.id, row.par]));

export function hydratePlan(tables) {
  const crops = tables.Crop_Blocks.map(row => ({ ...row, quantity: plannedCounts.get(row.id) ?? null }));
  const stock = tables.Containers_Supplies.map(row => ({ ...row, par: parTargets.get(row.id) ?? null }));
  return { ...tables, Family_Users: accounts, Crop_Blocks: crops, Containers_Supplies: stock };
}

export function sheetRow(table, record) {
  const row = { ...record };
  if (table === 'Crop_Blocks' && 'quantity' in row && row.quantity !== (plannedCounts.get(row.id) ?? null)) {
    throw new Error('fixed_plan_quantity');
  }
  if (table === 'Containers_Supplies' && 'par' in row && row.par !== (parTargets.get(row.id) ?? null)) {
    throw new Error('fixed_plan_par');
  }
  if (table === 'Crop_Blocks') delete row.quantity;
  if (table === 'Containers_Supplies') delete row.par;
  return row;
}
