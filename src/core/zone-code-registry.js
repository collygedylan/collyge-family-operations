import { landmarks, shapes } from './farm-survey.js';
import { plantingZones } from './planting-zones.js';
import { productionCatalog } from './agronomy-production-catalog.js';
import { landscapeCatalog } from './agronomy-landscape-catalog.js';

export const parcel = Object.freeze({
  address: '472620 & 472648 S 4725 Rd, Westville, OK 74965',
  earth: landmarks[0].slice(1, 3),
  center: landmarks[0].slice(1, 3),
  mobileZoom: 16, desktopZoom: 17, maxZoom: 20
});

const catalog = [...productionCatalog, ...landscapeCatalog];
function lot(id, code) {
  const members = productionCatalog.filter(plant => plant.counterId === id);
  const { blockCode, name } = members[0];
  const spacing = [...new Set(members.map(plant => plant.spacing))].join(' / ');
  const crop = members.length === 1 ? name : members[0].cropGroup;
  const quantity = members.reduce((total, plant) => total + plant.maxGoalQty, 0);
  return { id, code: code ?? blockCode, quantity, spacing, crop, variety: members.map(plant => plant.name).join(', ') };
}

const citrusLots = [
  lot('LEMON', '27.CIT-LEM'), lot('LIME', '27.CIT-LIM'), lot('CALAMONDIN', '27.CIT-CAL')
];
const cherries = [lot('JULIET', '27.CH-JUL'), lot('ELDER'), lot('FIG'), lot('HONEY'), lot('CHOKE')];

const format = number => number.toLocaleString('en-US');
const total = rows => rows.reduce((n, row) => n + row.quantity, 0);

function gps([east, north]) {
  const [, lat, lng] = landmarks[0];
  return [lat + north / 364200, lng + east / 295700];
}

function surveyArea(code, shape, zoneId, lots = []) {
  const id = shape === 'B3AN' ? 'B3A' : shape;
  const zone = plantingZones[id];
  const members = catalog.filter(p => p.allocations.some(part => part.zone === id));
  const parts = members.flatMap(p => p.allocations.filter(part => part.zone === id));
  const quantity = parts.reduce((n, part) => n + partCount(shape, part), 0);
  const section = { B3AN: ' · R05–14', B3A: ' · R01–04' }[shape] ?? '';
  return {
    id: code, code, zoneId, surveyId: id, blockId: zone.length ? 'ORNAMENTAL' : null, year: 2027, name: zone.name + section, quantity, color: zone.color,
    label: code + ' · ' + format(quantity), family: zone.length ? 'landscape' : 'fruit',
    guides: members.map(p => p.id), lots, line: Boolean(zone.length), polygon: shapes[shape].map(gps),
    spacing: zone.centers ? zone.centers + ' ft centers' : zone.length ? zone.length + ' ft · 3 tiers' : 'Container pad',
    mowerDeck: zone.centers ? '60″' : 'Hand access', notes: zone.valves.map(n => 'Z' + n).join(' / ')
  };
}

function partCount(shape, part) {
  if (!shape.startsWith('B3A')) return part.fullGoal;
  const rows = part.rows.filter(row => (row.id <= 'B3-R04') === (shape === 'B3A'));
  return rows.reduce((n, row) => n + row.qty, 0);
}

function landmark(code, index, alias, zoneId) {
  const [name, lat, lng, altitude] = landmarks[index];
  return {
    id: code, code, zoneId, alias, name, label: name, family: 'buildings', color: '#f1c38c',
    lots: [], quantity: 0, polygon: index === 2 ? shapes.GH.map(gps) : [[lat, lng]],
    mowerDeck: 'None', spacing: altitude.toFixed(2) + ' m'
  };
}

// Retain the Sheets counter identities independently of the surveyed bed boundaries.
export const areas = [
  surveyArea('27.BR-1B', 'B1', 'ZONE_1B', [lot('BLUE')]),
  surveyArea('27.CH-Z2', 'B2', 'ZONE_2', cherries),
  surveyArea('27.B3-AS', 'B3A', 'ZONE_1B', [lot('BLACK')]),
  surveyArea('27.B3-AN', 'B3AN', 'ZONE_1B'),
  surveyArea('27.B3-B', 'B3B', 'ZONE_1B', [lot('GRAPE')]),
  surveyArea('27.B3-C', 'B3C', 'ZONE_1B'),
  surveyArea('27.B3-D', 'B3D', 'ZONE_1B', [lot('RASP')]),
  surveyArea('27.CIT-GH', 'PAD', 'GH_30X84', citrusLots),
  surveyArea('27.LS-RD', 'N', 'LANDSCAPE_HEADER'),
  surveyArea('27.LS-SE', 'SE', 'LANDSCAPE_HEADER'),
  surveyArea('27.LS-DRV', 'DRV', 'LANDSCAPE_HEADER'),
  landmark('BLD-WELL', 0), landmark('BLD-BARN', 1), landmark('27.PROP', 2),
  landmark('EX-DAD', 3, null, 'DAD_EXCLUSION'), landmark('BLD-SHP', 4, 'WOOD_SHOP'),
  landmark('27.PH-HSE', 5), landmark('27.PH-POOL', 6)
];

export const zoneIds = [...new Set(areas.map(item => item.zoneId).filter(Boolean))];
export const inZone = id => areas.filter(item => item.zoneId === id);
export const plantTotals = Object.freeze({
  trees: 0, landscape: total(inZone('LANDSCAPE_HEADER')), all: total(areas)
});

export const filters = [
  ['all', 'All Zones (' + format(plantTotals.all) + ')'],
  ['fast', 'Week 1 · Block 1 + flowerbeds'],
  ['landscape', '🌸 Landscape (27.LS · ' + format(plantTotals.landscape) + ')'],
  ['fruit', '🍒 Fruit & Berries'], ['buildings', '🏊 Pool & Buildings']
];

export function matchesFilter(item, filter) {
  if (filter === 'fast') return item.family === 'landscape' || item.id === '27.BR-1B';
  return filter === 'all' || item.family === filter;
}

export function resolveZone(input) {
  const key = String(input).toUpperCase();
  const card = catalog.find(plant => plant.id === key || plant.counterId === key);
  const counter = catalog.find(plant => plant.blockCode === key)?.counterId;
  const lot = areas.flatMap(item => item.lots).find(row => row.code === key || row.id === key || row.id === (card?.counterId ?? counter));
  const exact = areas.find(item => item.id === key);
  if (exact) return { areas: [exact] };
  const matches = areas.filter(item => item.surveyId === key || item.zoneId === key || item.blockId === key || item.alias === key
    || item.guides?.includes(card?.id ?? key) || item.lots.includes(lot) || item.code.split('-')[0] === key);
  if (matches.length) return { areas: matches, lot };
  return null;
}

export function capacityNote(item) {
  return item.notes ?? '';
}

export function areaNotes(item) {
  const mower = item.mowerDeck.includes('″') ? 'BigDog ' + item.mowerDeck : item.mowerDeck;
  return [item.name, item.spacing, mower, item.slope, item.notes, item.estimated && 'Estimated outline'].filter(Boolean).join(' · ');
}

function cropFor(lot, zone_id) {
  const category = { GH_30X84: 'Potted Citrus' };
  return { id: lot.id, zone_id, quantity: lot.quantity, crop: lot.id === 'JULIET' ? 'Bush Cherry' : category[zone_id] || lot.crop, variety: lot.variety, status: 'Planned' };
}

// Keep the original Sheets row IDs, including the shared field counters for split lots.
export function plannedBlocks(zoneId) {
  const group = inZone(zoneId);
  const first = group[0];
  if (first.lots.length) return group.flatMap(area => area.lots).map(row => cropFor(row, zoneId));
  if (first.family !== 'landscape') return [];
  return [{ id: first.blockId, zone_id: zoneId, quantity: total(group), crop: 'Ornamentals',
    variety: 'Landscape mix', status: 'Planned' }];
}

export const geometryKey = 'survey_map_geometry_json';
const minLatitude = 36.018;

export function rawGeometry(snapshot) {
  return snapshot?.App_Settings?.find(row => row.key === geometryKey)?.value || '';
}

export function point(pair) {
  return Array.isArray(pair) && pair.length === 2 && pair.every(Number.isFinite)
    && Math.abs(pair[0]) <= 85 && Math.abs(pair[1]) <= 180;
}

export function pastedPoint(text) {
  const parts = text.split(',').map(part => part.trim());
  const pair = parts.map(Number);
  if (!parts.every(part => /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(part)) || !point(pair)) {
    throw Error('Enter latitude, longitude in decimal degrees.');
  }
  return pair;
}

function turn(a, b, c) {
  return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
}

function crosses(a, b, c, d) {
  return turn(a, b, c) * turn(a, b, d) < 0 && turn(c, d, a) * turn(c, d, b) < 0;
}

function simpleRing(points) {
  const n = points.length;
  if (new Set(points.map(pair => pair.join(','))).size !== n) return false;
  for (let i = 0; i < n; i++) {
    const next = points[(i + 1) % n];
    if (turn(points[i], next, points[(i + 2) % n]) === 0) return false;
    for (let j = i + 2; j < n; j++) {
      if (crosses(points[i], next, points[j], points[(j + 1) % n])) return false;
    }
  }
  return true;
}

export function validateGeometry(shape) {
  if (!point(shape?.center) || shape.center[0] < minLatitude) throw Error('Invalid map center.');
  for (const area of areas) {
    const ring = shape.polygons?.[area.id];
    if (!Array.isArray(ring) || ring.length !== area.polygon.length || !ring.every(point) || (!area.line && ring.length > 1 && !simpleRing(ring))) {
      throw Error('Check corners for ' + area.label + '. Use separate points without crossing edges.');
    }
  }
  return shape;
}

function defaultPolygons() {
  return Object.fromEntries(areas.map(item => [item.id, item.polygon.map(pair => [...pair])]));
}

export function geometry(snapshot) {
  const raw = rawGeometry(snapshot);
  if (raw) {
    const shape = JSON.parse(raw);
    if (!(shape?.center?.[0] < minLatitude)) return validateGeometry(shape);
  }
  const polygons = defaultPolygons();
  return validateGeometry({ center: [...parcel.center], polygons });
}

export function translateGeometry(shape, target) {
  if (!point(target) || target[0] < minLatitude) throw Error('Pan to a valid map center.');
  const deltaLat = target[0] - shape.center[0];
  const deltaLng = target[1] - shape.center[1];
  const polygons = {};
  for (const [id, ring] of Object.entries(shape.polygons)) {
    polygons[id] = ring.map(([lat, lng]) => [lat + deltaLat, lng + deltaLng]);
  }
  return validateGeometry({ center: [...target], polygons });
}
