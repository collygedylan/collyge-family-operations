import { APP_NAME } from './env-config.js';
import { accounts } from './family-auth.js';
import { schedule, supplies, shop } from './seed-schedule-and-shop.js';
import { areaNotes, inZone, parcel, plannedBlocks, zoneIds } from './zone-code-registry.js';

export const westville = Object.freeze({ address: parcel.address, latitude: parcel.center[0], longitude: parcel.center[1] });
const location = westville.address + ' (' + parcel.center.join(', ') + ')';
export const cropBlocks = zoneIds.flatMap(plannedBlocks);

export function countPlants(blocks) {
  const totals = { production: 0, ornamental: 0 };
  for (const block of blocks) {
    const kind = block.zone_id === 'LANDSCAPE_HEADER' ? 'ornamental' : 'production';
    totals[kind] += block.quantity;
  }
  return totals;
}

function zoneRow(id) {
  const group = inZone(id);
  const notes = group.map(item => item.label + ' · ' + areaNotes(item));
  const detail = cropBlocks.filter(row => row.zone_id === id).map(row => row.quantity + ' ' + row.crop + ' (' + row.variety + ')');
  const name = group.length === 1 ? group[0].name : group.map(item => item.code).join(' / ');
  return { id, name, description: [location, ...notes, ...detail].join(' · ') };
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
    Zones: zoneIds.map(zoneRow),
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
