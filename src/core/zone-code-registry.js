import { productionCatalog } from './agronomy-production-catalog.js';
import { landscapeCatalog } from './agronomy-landscape-catalog.js';

export const parcel = Object.freeze({
  address: '472620 & 472648 S 4725 Rd, Westville, OK 74965',
  earth: Object.freeze([36.02234445, -94.6078912]),
  center: Object.freeze([36.02255, -94.60875]),
  mobileZoom: 16, desktopZoom: 17, maxZoom: 20
});

const catalog = [...productionCatalog, ...landscapeCatalog];
const { rowWidthFt: alleyFeet, inRowSpacingFt: treeFeet } = productionCatalog.find(plant => plant.cropGroup === 'Conifer');
const trees = { family: 'trees', spacing: `${alleyFeet}′ alleys × ${treeFeet}′ in-row`, mowerDeck: '60″ years 1–2 → 42″ years 3–5' };
const north = { ...trees, zoneId: 'ZONE_1A', blockId: 'TREES_N', color: '#50e2ac', slope: 'ENE → WSW' };
const south = { ...trees, zoneId: 'ZONE_3B', blockId: 'TREES_S', color: '#69baff', slope: 'NNE → SSW' };
const landscape = { family: 'landscape', zoneId: 'LANDSCAPE_HEADER', blockId: 'ORNAMENTAL',
  color: '#e0ee73', estimated: true, mowerDeck: 'Hand access in beds' };
const structure = { family: 'buildings', color: '#f1c38c', spacing: 'No planting', mowerDeck: 'None' };

function lot(id, code) {
  const members = productionCatalog.filter(plant => plant.counterId === id);
  const { blockCode, name } = members[0];
  const spacing = [...new Set(members.map(plant => plant.spacing))].join(' / ');
  const crop = id === 'MIXED' ? 'Plums, Pluots & Nectarines' : members.length === 1 ? name : members[0].cropGroup;
  const quantity = members.reduce((total, plant) => total + plant.maxGoalQty, 0);
  return { id, code: code ?? blockCode, quantity, spacing, crop, variety: members.map(plant => plant.name).join(', ') };
}

const berryLots = [
  lot('BLUE'), lot('BLACK'), lot('RASP'),
  lot('GRAPE'), lot('ELDER'), lot('FIG')
];
const citrusLots = [
  lot('LEMON', '27.CIT-LEM'), lot('LIME', '27.CIT-LIM'), lot('CALAMONDIN', '27.CIT-CAL')
];
const cherries = [lot('JULIET', '27.CH-JUL')];
const orchard = [
  lot('APPLE'), lot('PEAR'), lot('PEACH'), lot('MIXED')
];

const sum = rows => rows.reduce((total, row) => total + row.quantity, 0);
const format = number => number.toLocaleString('en-US');

// Bind mapped locations and row directions while registering the guides, before lifecycle cards are built.
function registerGuides(members, start, layout) {
  if (!members.length) return undefined;
  for (const plant of members) {
    if (start) plant.whereToPlant = start(plant);
    if (layout) plant.rowLayout = layout(plant);
  }
  return Object.freeze(members.map(plant => plant.id));
}

function area(code, name, { start, layout, ...details }, polygon) {
  const members = catalog.filter(plant => plant.blockCode === code || details.lots?.some(lot => lot.id === plant.counterId));
  const guides = registerGuides(members, start, layout);
  const quantity = details.lots ? sum(details.lots) : members.reduce((total, plant) => total + plant.maxGoalQty, 0);
  const spacing = details.family === 'landscape' ? [...new Set(members.map(plant => plant.spacing))].join(' / ') : details.spacing;
  const year = /^\d{2}\./.test(code) ? 2000 + Number(code.slice(0, 2)) : null;
  const label = code === 'EX-DAD' ? 'EX-DAD 472648' : code + (quantity ? ' · ' + format(quantity) : '');
  const lots = (details.lots || []).map(item => Object.freeze({ ...item, year, mowerDeck: details.mowerDeck }));
  return Object.freeze({ ...details, guides, spacing, id: code, code, year, name, quantity, label, lots: Object.freeze(lots),
    polygon: Object.freeze(polygon.map(pair => Object.freeze(pair))) });
}

// Supplied coordinates are latitude, longitude. Estimated beds and equipment remain editable.
export const areas = Object.freeze([
  area('27.CT-NW1', 'Fast Wave 1 · West pasture', {
    ...north, notes: productionCatalog.filter(plant => plant.blockCode === '27.CT-NW1').map(plant => plant.maxGoalQty + ' ' + plant.name).join(' + ')
  }, [
    [36.023142, -94.610602], [36.023164, -94.610074],
    [36.022925, -94.609855], [36.022839, -94.609925],
    [36.022920, -94.610601]
  ]),
  area('28.CT-NW2', 'Wave 2A · North point tip', { ...north, color: '#8ad7c3' }, [
    [36.023417, -94.610603], [36.023619, -94.610486],
    [36.023164, -94.610074], [36.023142, -94.610602]
  ]),
  area('27.BR-1B', 'Tilled berries, vines & figs', {
    family: 'fruit', zoneId: 'ZONE_1B', lots: berryLots, color: '#cf98ff', slope: 'ENE → WSW',
    layout: plant => `Run WSW–ENE along the tilled rows with ${plant.rowWidthFt}′ alleys.`,
    spacing: '10′ alleys · 12′ for figs', mowerDeck: '72″ / 60″', notes: 'Blueberries on 4′ berms with 5″ pine bark mulch. No strawberries or wood row frames.'
  }, [
    [36.022920, -94.610601], [36.022839, -94.609925],
    [36.022531, -94.609809], [36.022289, -94.610600],
    [36.022661, -94.610606]
  ]),
  area('27.CIT-GH', '30 × 84 greenhouse & citrus pad', {
    family: 'fruit', zoneId: 'GH_30X84', lots: citrusLots, color: '#58deef', spacing: '6′ rows × 4′ pot centers',
    start: plant => plant.whereToPlant ?? 'Start at the NE corner of the greenhouse pad in the east pot lane.',
    mowerDeck: 'Hand access only', notes: 'Citrus indoors Nov–Mar above 38°F.'
  }, [
    [36.022839, -94.609925], [36.022670, -94.609580],
    [36.022485, -94.609690], [36.022531, -94.609809]
  ]),
  area('27.CH-Z2', 'Driveway loop · Bush cherries', {
    family: 'fruit', zoneId: 'ZONE_2', lots: cherries, color: '#ff8cb7', slope: 'NNE → SSW',
    start: () => 'Start at the NW corner inside the curved drive.',
    layout: plant => `Run five NNE–SSW rows of ${plant.maxGoalQty / 5} around the wood shop.`,
    spacing: '10′ alleys × 6′ in-row', mowerDeck: '60″ open · 42″ near canopy', notes: 'Five rows of 36 · 6–7′ hedge around the wood shop.'
  }, [
    [36.022288, -94.610124], [36.022107, -94.609372],
    [36.021768, -94.609507], [36.021768, -94.609956],
    [36.021892, -94.609934], [36.021909, -94.610124],
    [36.022096, -94.610303]
  ]),
  area('27.PH-POOL', '472620 · Farmhouse & oval pool', {
    ...structure, color: '#51d2ff', notes: '64 × 32 sunken pool hangout · timber walls · waterfall rim'
  }, [
    [36.021661, -94.610408], [36.021620, -94.610202],
    [36.021419, -94.610278], [36.021458, -94.610484]
  ]),
  area('BLD-SHP', '32 × 30 Wood Shop', { ...structure, alias: 'WOOD_SHOP' }, [
    [36.021892, -94.610124], [36.021878, -94.609934],
    [36.021745, -94.609956], [36.021760, -94.610140]
  ]),
  area('BLD-STD', '52 × 58 Roadside Stand', { ...structure, alias: 'STAND' }, [
    [36.022455, -94.609630], [36.022405, -94.609500],
    [36.022320, -94.609560], [36.022370, -94.609690]
  ]),
  area('EX-DAD', '472648 · Dad’s house exclusion', {
    ...structure, zoneId: 'DAD_EXCLUSION', color: '#ff535e', notes: 'Strict exclusion · 0 farm plants'
  }, [
    [36.021733, -94.609482], [36.021558, -94.609168],
    [36.021377, -94.609302], [36.021553, -94.609594]
  ]),
  area('28.OR-3A', 'Semi-dwarf orchard · West end', {
    family: 'fruit', zoneId: 'ZONE_3A', lots: orchard, color: '#ffc15a', slope: 'NNE → SSW',
    spacing: '16′ alleys', mowerDeck: '60″ open · 42″ near canopy'
  }, [
    [36.021900, -94.608333], [36.021860, -94.607900],
    [36.021440, -94.608260], [36.021610, -94.608665]
  ]),
  area('28.CT-SE1', 'Wave 2B · Southeast', { ...south }, [
    [36.021860, -94.607900], [36.021735, -94.607560],
    [36.021330, -94.607970], [36.021440, -94.608260]
  ]),
  area('29.CT-SE2', 'Wave 3 · Southeast', { ...south, color: '#55dacb' }, [
    [36.021735, -94.607560], [36.021550, -94.607040],
    [36.021220, -94.607520], [36.021330, -94.607970]
  ]),
  area('30.CT-SE3', 'Wave 4 · Southeast', { ...south, color: '#82adff' }, [
    [36.021550, -94.607040], [36.021188, -94.606800],
    [36.021155, -94.607060], [36.021220, -94.607520]
  ]),
  area('31.CT-SE4', 'Wave 5 · East taper', { ...south, color: '#71dabc' }, [
    [36.021188, -94.606800], [36.020811, -94.606608],
    [36.020957, -94.606975], [36.021155, -94.607060]
  ]),
  area('27.LS-RD', 'S 4725 Rd · 1,350 LF roadside bed', {
    ...landscape
  }, [
    [36.02359, -94.61036], [36.02361, -94.61031], [36.02252, -94.60937], [36.02227, -94.60904],
    [36.02215, -94.60834], [36.02199, -94.60792], [36.02195, -94.60794], [36.02210, -94.60835],
    [36.02222, -94.60907], [36.02249, -94.60942]
  ]),
  area('27.LS-DRV', 'Curved gravel drive rims', {
    ...landscape
  }, [
    [36.02242, -94.60983], [36.02234, -94.61019], [36.022006, -94.610464], [36.021909, -94.610342],
    [36.021938, -94.610303], [36.022018, -94.610410], [36.02230, -94.61016], [36.02238, -94.60984]
  ]),
  area('27.LS-HSE', '472620 · Foundation, carport & propane screen', {
    ...landscape
  }, [[36.021899, -94.610413], [36.021854, -94.610201], [36.021818, -94.610209], [36.021858, -94.610380],
    [36.021661, -94.610408], [36.021674, -94.610455]]),
  area('27.LS-HUB', 'Well hub border', { ...landscape }, [
    [36.022901, -94.609874], [36.022853, -94.609785], [36.022841, -94.609795], [36.022889, -94.609884]
  ]),
  area('27.LS-GH', 'Greenhouse border', { ...landscape }, [
    [36.022676, -94.609565], [36.022501, -94.609670], [36.022495, -94.609654], [36.022670, -94.609549]
  ]),
  area('27.LS-SHOP', 'Wood shop border', { ...landscape }, [
    [36.021757, -94.610142], [36.021742, -94.609956], [36.021728, -94.609958], [36.021743, -94.610144]
  ]),
  area('27.LS-FNC', 'Fence line', { ...landscape }, [
    [36.02314, -94.610596], [36.02202, -94.610590], [36.02202, -94.610576], [36.02314, -94.610582]
  ]),
  area('27.LS-POOL', '64 × 32 terrace & waterfall rim', {
    ...landscape
  }, [[36.021620, -94.610202], [36.021612, -94.610154], [36.021377, -94.610248],
    [36.021418, -94.610492], [36.021458, -94.610484], [36.021419, -94.610278]]),
  area('BLD-WELL', 'Well hub', { ...structure, estimated: true }, [
    [36.022839, -94.609925], [36.022868, -94.609870], [36.022841, -94.609825], [36.022824, -94.609865]
  ]),
  area('27.PROP', 'Two 70′ mist benches', { ...structure, estimated: true }, [
    [36.02271, -94.60994], [36.02266, -94.60971], [36.02262, -94.60973], [36.02267, -94.60996]
  ])
]);

export const zoneIds = [...new Set(areas.map(item => item.zoneId).filter(Boolean))];
export const inZone = id => areas.filter(item => item.zoneId === id);
export const plantTotals = Object.freeze({
  trees: sum(areas.filter(item => item.family === 'trees')),
  landscape: sum(areas.filter(item => item.code.startsWith('27.LS-'))),
  all: sum(areas)
});

export const filters = [
  ['all', 'All Zones (' + format(plantTotals.all) + ')'],
  ['fast', '⚡ 2027 Fast Wave 1 (27.LS + 27.CT + 27.CIT + 27.PH)'],
  ['trees', '🌲 Christmas Trees (27.CT–31.CT)'],
  ['landscape', '🌸 Landscape (27.LS · ' + format(plantTotals.landscape) + ')'],
  ['fruit', '🍒 Fruit & Berries'], ['buildings', '🏊 Pool & Buildings']
];

export function matchesFilter(item, filter) {
  if (filter === 'fast') return /^27\.(LS|CT|CIT|PH)-/.test(item.code);
  return filter === 'all' || item.family === filter;
}

export function resolveZone(input) {
  const key = String(input).toUpperCase();
  const card = catalog.find(plant => plant.id === key || plant.counterId === key);
  const lot = areas.flatMap(item => item.lots).find(row => row.code === key || row.id === key || row.id === card?.counterId);
  const matches = areas.filter(item => item.id === key || item.zoneId === key || item.blockId === key || item.alias === key
    || item.guides?.includes(card?.id ?? key) || item.lots.includes(lot) || item.code.split('-')[0] === key);
  if (matches.length) return { areas: matches, lot };
  return null;
}

export function capacityNote(item, snapshot) {
  if (item.family !== 'trees') return '';
  let shape;
  try {
    shape = geometry(snapshot);
  } catch (error) {
    return 'Cannot check area. ' + error.message;
  }
  const [lat, lng] = shape.center;
  const scale = Math.cos(lat * Math.PI / 180);
  const ring = shape.polygons[item.id].map(([y, x]) => [(x - lng) * scale * 364000, (y - lat) * 364000]);
  let twiceArea = 0;
  for (const [index, [x, y]] of ring.entries()) {
    const [nextX, nextY] = ring[(index + 1) % ring.length];
    twiceArea += x * nextY - nextX * y;
  }
  const squareFeet = Math.abs(twiceArea) / 2;
  const target = item.quantity * alleyFeet * treeFeet;
  if (squareFeet >= target) return '';
  return 'Check spacing before staking. About ' + format(Math.round(squareFeet / 100) * 100)
    + ' ft² mapped vs ' + format(target) + ' ft² at target spacing.';
}

export function areaNotes(item) {
  const mower = item.mowerDeck.includes('″') ? 'BigDog ' + item.mowerDeck : item.mowerDeck;
  return [item.name, item.spacing, mower, item.slope, item.notes, item.estimated && 'Estimated outline'].filter(Boolean).join(' · ');
}

function cropFor(lot, zone_id) {
  const category = { GH_30X84: 'Potted Citrus', ZONE_2: 'Dwarf Bush Cherries', ZONE_3A: 'Semi-Dwarf Orchard Trees' };
  return { id: lot.id, zone_id, quantity: lot.quantity, crop: category[zone_id] || lot.crop, variety: lot.variety, status: 'Planned' };
}

// Keep the original Sheets row IDs, including the shared field counters for split lots.
export function plannedBlocks(zoneId) {
  const group = inZone(zoneId);
  const first = group[0];
  if (first.lots.length) return first.lots.map(row => cropFor(row, zoneId));
  if (!first.blockId) return [];
  const isTreeBlock = first.family === 'trees';
  const names = productionCatalog.filter(plant => plant.zoneId === zoneId).map(plant => plant.name);
  return [{ id: first.blockId, zone_id: zoneId, quantity: sum(group), crop: isTreeBlock ? 'Christmas Trees' : 'Ornamentals',
    variety: isTreeBlock ? [...new Set(names)].join(', ') : 'Landscape mix', status: 'Planned' }];
}

export const geometryKey = 'custom_map_geometry_json';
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
    if (!Array.isArray(ring) || ring.length !== area.polygon.length || !ring.every(point) || !simpleRing(ring)) {
      throw Error('Check corners for ' + area.label + '. Use separate points without crossing edges.');
    }
  }
  return shape;
}

// Saved maps from the four-bed layout lack these estimated outlines.
function withNewBeds(shape) {
  const additions = ['27.LS-HUB', '27.LS-GH', '27.LS-SHOP', '27.LS-FNC'];
  if (!shape.polygons || additions.some(code => Object.hasOwn(shape.polygons, code))) return shape;
  const polygons = { ...shape.polygons };
  const defaults = translateGeometry({ center: parcel.center, polygons: defaultPolygons() }, shape.center);
  for (const code of additions) polygons[code] = defaults.polygons[code];
  return { ...shape, polygons };
}

function defaultPolygons() {
  return Object.fromEntries(areas.map(item => [item.id, item.polygon.map(pair => [...pair])]));
}

export function geometry(snapshot) {
  const raw = rawGeometry(snapshot);
  if (raw) {
    const shape = JSON.parse(raw);
    if (!(shape?.center?.[0] < minLatitude)) return validateGeometry(withNewBeds(shape));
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
