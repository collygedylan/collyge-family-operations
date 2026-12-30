import { productionCatalog } from './agronomy-production-catalog.js';
import { landscapeCatalog } from './agronomy-landscape-catalog.js';
import { plantingZones } from './planting-zones.js';
import { hydraulics } from './farm-survey.js';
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

function roster(id) {
  const zone = plantingZones[id];
  if (!zone) return '';
  const entries = [];
  for (const plant of [...productionCatalog, ...landscapeCatalog]) {
    const part = plant.allocations.find(p => p.zone === id);
    if (!part) continue;
    const rows = part.rows?.map(row => row.id + ' ' + row.length + 'ft × ' + row.qty);
    const layout = rows?.join(', ') ?? (part.tier ? 'T' + part.tier : 'pots');
    entries.push(plant.wholesaleContSize + ' ' + plant.name + ' × ' + part.fullGoal + ' (' + layout + ')');
  }
  return zone.name + ' · ' + entries.join(' / ');
}

function zoneRow(id) {
  const group = inZone(id);
  const notes = group.map(item => item.label + ' · ' + areaNotes(item));
  const detail = [...new Set(group.map(item => item.surveyId))].map(roster);
  const name = group.length === 1 ? group[0].name : id === 'ZONE_1B' ? 'Blocks 1 & 3A–3D' : 'Three flowerbeds';
  return { id, name, description: [location, ...notes, ...detail].join(' · ') };
}

export const irrigationZones = hydraulics.map(([n, cluster, name, outlets, flow, start, end, inlet, regulator, last]) => ({
  id: 'Z' + n, name: 'Z' + n + ' · ' + name,
  zone_id: irrigationGroup(n),
  schedule: 'Cluster ' + cluster + ' · ' + flow.toFixed(1) + ' GPM · ' + regulator + ' PSI regulator',
  notes: outlets + ' outlets · ' + start + ' → ' + end + ' m · ' + inlet + ' → ' + last + ' PSI · PASS'
}));

function irrigationGroup(n) {
  if ([1, 2, 4].includes(n)) return 'GH_30X84';
  if ([5, 9, 13, 14, 15, 16].includes(n)) return 'LANDSCAPE_HEADER';
  return n === 12 ? 'ZONE_2' : 'ZONE_1B';
}

// Sheet headers are fixed. The zone descriptions preserve the full planting allocation on Drive.
export function blueprint() {
  return {
    Family_Users: accounts,
    Zones: plannedZones,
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

const plannedZones = zoneIds.map(zoneRow);
const plannedCounts = new Map(cropBlocks.map(row => [row.id, row.quantity]));
const parTargets = new Map(supplies.map(row => [row.id, row.par]));

export function hydratePlan(tables) {
  const active = tables.Crop_Blocks.filter(row => !['TREES_N', 'TREES_S', 'APPLE', 'PEACH', 'PEAR', 'MIXED', 'SATSUMA', 'ORANGE', 'ROMEO'].includes(row.id));
  const crops = active.map(row => ({ ...row, quantity: plannedCounts.get(row.id) ?? null }));
  const stock = tables.Containers_Supplies.map(row => ({ ...row, par: parTargets.get(row.id) ?? null }));
  for (const block of cropBlocks) {
    if (!crops.some(row => row.id === block.id)) crops.push({ ...block });
  }
  const water = irrigationZones.map(zone => ({ ...zone, ...tables.Irrigation_Zones?.find(row => row.id === zone.id) }));
  const zones = plannedZones.map(zone => ({ ...tables.Zones?.find(row => row.id === zone.id), ...zone }));
  return { ...tables, Zones: zones, Irrigation_Zones: water, Family_Users: accounts, Crop_Blocks: crops, Containers_Supplies: stock };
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
