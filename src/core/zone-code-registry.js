import { productionCatalog } from './agronomy-production-catalog.js';

export const parcel = Object.freeze({
  address: '472620 & 472648 S 4725 Rd, Westville, OK 74965',
  earth: Object.freeze([36.02234445, -94.6078912]),
  center: Object.freeze([36.02255, -94.60875]),
  mobileZoom: 16, desktopZoom: 17, maxZoom: 20
});

const catalog = new Map(productionCatalog.map(item => [item.id, item]));
const alleyFeet = 8;
const treeFeet = 6;
const trees = { family: 'trees', spacing: `${alleyFeet}′ alleys × ${treeFeet}′ in-row`, mowerDeck: '60″ years 1–2 → 42″ years 3–5' };
const north = { ...trees, zoneId: 'ZONE_1A', blockId: 'TREES_N', color: '#50e2ac', slope: 'ENE → WSW' };
const south = { ...trees, zoneId: 'ZONE_3B', blockId: 'TREES_S', color: '#69baff', slope: 'NNE → SSW' };
const landscape = { family: 'landscape', zoneId: 'LANDSCAPE_HEADER', blockId: 'ORNAMENTAL',
  color: '#e0ee73', estimated: true, mowerDeck: 'Hand access in beds' };
const structure = { family: 'buildings', color: '#f1c38c', spacing: 'No planting', mowerDeck: 'None' };

function lot(id, code, variety) {
  const crop = catalog.get(id);
  return { id, code, quantity: crop.qty, spacing: crop.spacing, crop: crop.name, variety: variety || crop.cultivars.join(', ') };
}

const berryLots = [
  lot('BLUE', '27.BR-BLU'), lot('BLACK', '27.BR-BLK'), lot('RASP', '27.BR-RSP'),
  lot('GRAPE', '27.BR-GRP'), lot('ELDER', '27.BR-ELD'), lot('FIG', '27.BR-FIG')
];
const citrusLots = [
  lot('LEMON', '27.CIT-LEM'), lot('LIME', '27.CIT-LIM'), lot('SATSUMA', '27.CIT-SAT'), lot('ORANGE', '27.CIT-ORG')
];
const cherries = [lot('ROMEO', '27.CH-ROM'), lot('JULIET', '27.CH-JUL')];
const orchard = [
  lot('APPLE', '28.OR-APL'), lot('PEAR', '28.OR-PER'), lot('PEACH', '28.OR-PCH'), lot('MIXED', '28.OR-MIX', 'Plums & persimmons')
];

const sum = rows => rows.reduce((total, row) => total + row.quantity, 0);
const format = number => number.toLocaleString('en-US');

function area(code, name, details, polygon) {
  const quantity = details.lots ? sum(details.lots) : details.quantity ?? 0;
  const year = /^\d{2}\./.test(code) ? 2000 + Number(code.slice(0, 2)) : null;
  const label = code === 'EX-DAD' ? 'EX-DAD 472648' : code + (quantity ? ' · ' + format(quantity) : '');
  const lots = (details.lots || []).map(item => Object.freeze({ ...item, year, mowerDeck: details.mowerDeck }));
  return Object.freeze({ ...details, id: code, code, year, name, quantity, label, lots: Object.freeze(lots),
    polygon: Object.freeze(polygon.map(pair => Object.freeze(pair))) });
}

// Supplied coordinates are latitude, longitude. Estimated beds and equipment remain editable.
export const areas = Object.freeze([
  area('27.CT-NW1', 'Fast Wave 1 · West pasture', {
    ...north, quantity: 800, notes: '500 Leyland + 300 Carolina Sapphire'
  }, [
    [36.023550, -94.610710], [36.023560, -94.610210],
    [36.022870, -94.609742], [36.022763, -94.609989],
    [36.022920, -94.610695]
  ]),
  area('28.CT-NW2', 'Wave 2A · North point tip', { ...north, quantity: 450, color: '#8ad7c3' }, [
    [36.024137, -94.610730], [36.024148, -94.610595],
    [36.023560, -94.610210], [36.023550, -94.610710]
  ]),
  area('27.BR-1B', 'Tilled berries, vines & figs', {
    family: 'fruit', zoneId: 'ZONE_1B', lots: berryLots, color: '#cf98ff', slope: 'ENE → WSW',
    spacing: '10.5′ alleys', mowerDeck: '72″ / 60″', notes: 'Blueberries on 12″ pine-bark, peat and sulfur berms. No strawberries or wood row frames.'
  }, [
    [36.022920, -94.610695], [36.022763, -94.609989],
    [36.022531, -94.609809], [36.022299, -94.610517],
    [36.022661, -94.610685]
  ]),
  area('27.CIT-GH', '30 × 84 greenhouse & citrus pad', {
    family: 'fruit', zoneId: 'GH_30X84', lots: citrusLots, color: '#58deef', spacing: '20-gal handled pots · 5′ centers',
    mowerDeck: 'Hand access only', notes: 'Citrus indoors Nov–Mar above 38°F.'
  }, [
    [36.022763, -94.609989], [36.022670, -94.609580],
    [36.022485, -94.609690], [36.022531, -94.609809]
  ]),
  area('27.CH-Z2', 'Driveway loop · Bush cherries', {
    family: 'fruit', zoneId: 'ZONE_2', lots: cherries, color: '#ff8cb7', slope: 'NNE → SSW',
    spacing: '12′ alleys × 6′ in-row', mowerDeck: '60″ open · 42″ near canopy', notes: 'Five alternating Romeo and Juliet rows around the wood shop.'
  }, [
    [36.022288, -94.610124], [36.022107, -94.609372],
    [36.021768, -94.609507], [36.021768, -94.609956],
    [36.021892, -94.609934], [36.021909, -94.610124],
    [36.022096, -94.610303]
  ]),
  area('27.PH-POOL', '472620 · Farmhouse & oval pool', {
    ...structure, color: '#51d2ff', notes: '64 × 32 sunken pool hangout · timber walls · waterfall rim'
  }, [
    [36.021940, -94.610560], [36.021880, -94.610180],
    [36.021610, -94.610210], [36.021660, -94.610590]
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
    [36.022158, -94.609069], [36.021983, -94.608755],
    [36.021802, -94.608889], [36.021892, -94.609181]
  ]),
  area('28.OR-3A', 'Semi-dwarf orchard · West end', {
    family: 'fruit', zoneId: 'ZONE_3A', lots: orchard, color: '#ffc15a', slope: 'NNE → SSW',
    spacing: '16′ alleys', mowerDeck: '60″ open · 42″ near canopy'
  }, [
    [36.022039, -94.608385], [36.021860, -94.607900],
    [36.021440, -94.608260], [36.021610, -94.608665]
  ]),
  area('28.CT-SE1', 'Wave 2B · Southeast', { ...south, quantity: 350 }, [
    [36.021860, -94.607900], [36.021735, -94.607560],
    [36.021330, -94.607970], [36.021440, -94.608260]
  ]),
  area('29.CT-SE2', 'Wave 3 · Southeast', { ...south, quantity: 800, color: '#55dacb' }, [
    [36.021735, -94.607560], [36.021550, -94.607040],
    [36.021220, -94.607520], [36.021330, -94.607970]
  ]),
  area('30.CT-SE3', 'Wave 4 · Southeast', { ...south, quantity: 800, color: '#82adff' }, [
    [36.021550, -94.607040], [36.021375, -94.606520],
    [36.021155, -94.607060], [36.021220, -94.607520]
  ]),
  area('31.CT-SE4', 'Wave 5 · East taper', { ...south, quantity: 800, color: '#71dabc' }, [
    [36.021375, -94.606520], [36.021214, -94.606006],
    [36.021106, -94.606657], [36.021155, -94.607060]
  ]),
  area('27.LS-RD', 'S 4725 Rd · 1,150 LF native strip & 2″ layflat', {
    ...landscape, quantity: 56, spacing: '2–4′ by cultivar', guides: ['ROSES', 'POLLINATOR']
  }, [
    [36.02410, -94.61047], [36.02412, -94.61042], [36.02252, -94.60937], [36.02227, -94.60904],
    [36.02215, -94.60834], [36.02199, -94.60792], [36.02195, -94.60794], [36.02210, -94.60835],
    [36.02222, -94.60907], [36.02249, -94.60942]
  ]),
  area('27.LS-DRV', 'Curved gravel drive rims & well border', {
    ...landscape, quantity: 54, spacing: '30″ grasses · 12′ crape myrtles', guides: ['GRASS', 'CRAPE']
  }, [
    [36.02242, -94.60983], [36.02234, -94.61019], [36.02210, -94.61040], [36.02194, -94.61016],
    [36.02197, -94.61013], [36.02210, -94.61034], [36.02230, -94.61016], [36.02238, -94.60984]
  ]),
  area('27.LS-HSE', '472620 · Foundation, carport & propane screen', {
    ...landscape, quantity: 40, spacing: '4–5′ centers', guides: ['HYDRANGEA', 'SCREEN']
  }, [[36.02198, -94.61061], [36.02194, -94.61032], [36.02190, -94.61033], [36.02194, -94.61056],
    [36.02167, -94.61059], [36.02168, -94.61064]]),
  area('27.LS-POOL', '64 × 32 terrace & waterfall rim', {
    ...landscape, quantity: 40, spacing: '3–4′ centers', guides: ['HARDY', 'TROPICAL', 'ACCENT']
  }, [[36.02188, -94.61018], [36.02187, -94.61013], [36.02157, -94.61017],
    [36.02159, -94.61041], [36.02163, -94.61040], [36.02161, -94.61021]]),
  area('BLD-WELL', 'Well hub', { ...structure, estimated: true }, [
    [36.02259, -94.60962], [36.02258, -94.60957], [36.02254, -94.60959], [36.02255, -94.60964]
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
  ['fast', '⚡ 2027 Fast Wave 1 (27.LS + 27.CT + 27.PH)'],
  ['trees', '🌲 Christmas Trees (27.CT–31.CT)'],
  ['landscape', '🌸 Landscape (27.LS · ' + format(plantTotals.landscape) + ')'],
  ['fruit', '🍒 Fruit & Berries'], ['buildings', '🏊 Pool & Buildings']
];

export function matchesFilter(item, filter) {
  if (filter === 'fast') return /^27\.(LS|CT|PH)-/.test(item.code);
  return filter === 'all' || item.family === filter;
}

export function resolveZone(input) {
  const key = String(input).toUpperCase();
  const lot = areas.flatMap(item => item.lots).find(row => row.code === key || row.id === key);
  const matches = areas.filter(item => item.id === key || item.zoneId === key || item.blockId === key || item.alias === key
    || item.guides?.includes(key) || item.lots.includes(lot) || item.code.split('-')[0] === key);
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
  const item = catalog.get(lot.id);
  const category = { GH_30X84: 'Potted Citrus', ZONE_2: 'Dwarf Bush Cherries', ZONE_3A: 'Semi-Dwarf Orchard Trees' };
  return { id: lot.id, zone_id, quantity: lot.quantity, crop: category[zone_id] || item.name, variety: lot.variety, status: 'Planned' };
}

// Keep the original Sheets row IDs, including the shared field counters for split lots.
export function plannedBlocks(zoneId) {
  const group = inZone(zoneId);
  const first = group[0];
  if (first.lots.length) return first.lots.map(row => cropFor(row, zoneId));
  if (!first.blockId) return [];
  const item = catalog.get(first.blockId);
  return [{ id: first.blockId, zone_id: zoneId, quantity: sum(group), crop: item ? 'Christmas Trees' : 'Ornamentals',
    variety: item ? item.cultivars.join(', ') : 'Landscape mix', status: 'Planned' }];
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

export function geometry(snapshot) {
  const raw = rawGeometry(snapshot);
  if (raw) {
    const shape = JSON.parse(raw);
    if (!(shape?.center?.[0] < minLatitude)) return validateGeometry(shape);
  }
  const polygons = Object.fromEntries(areas.map(item => [item.id, item.polygon.map(pair => [...pair])]));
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
