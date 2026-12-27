export const holidayKey = 'cfo_holiday_decor_state_json';
export const zones = ['24-FT GATE', 'S 4725 RD FENCE', 'DRIVEWAY', 'ROOFS', 'POOL HANGOUT', 'STAND'];
export const toteCodes = Array.from({ length: 18 }, (_, i) => 'TOTE-' + String(i + 1).padStart(2, '0'));
export const stations = ['01', '02', '03', '04', '05'];

// Annual planning windows, in local month-day order. Several displays can overlap.
const windows = {
  Christmas: ['Christmas', '11-25', '12-01', '01-06'],
  'New Year’s': ['New Year’s', '12-26', '12-31', '01-03'],
  'Valentine’s': ['Valentine’s', '02-01', '02-07', '02-15'],
  'St. Patrick’s': ['St. Patrick’s', '03-01', '03-08', '03-18'],
  'Easter / Spring Stand': ['Spring', '03-19', '03-31', '05-15'],
  'Patriotic · Memorial Day / July 4th / Labor Day': ['Patriotic', '05-16', '05-22', '09-10'],
  Halloween: ['Halloween', '10-01', '10-07', '11-01'],
  'Fall Harvest / Thanksgiving': ['Harvest', '09-11', '09-20', '11-30']
};

const [gate, fence, drive, roofs, pool, stand] = zones;
const placements = {
  c9: [1, fence, drive, roofs], 'rail-clips': [1, fence], 'roof-clips': [2, roofs], nylon: [2, drive],
  'gate-wreath': [3, gate], 'peak-wreath': [3, roofs], 'post-wreath': [4, fence], wraps: [4, fence],
  banners: [5, gate], lanterns: [5, pool], 'heart-wreath': [6, gate], hearts: [6, drive],
  shamrocks: [7, gate], canvas: [7, drive, gate], 'green-flood': [7, drive],
  spring: [8, gate], bunnies: [8, drive], barrels: [9, stand],
  brackets: [10, fence, gate], 'us-flags': [10, fence], 'ok-flags': [11, gate], fans: [11, stand, gate],
  jack: [12, fence], 'pumpkins-gate': [12, gate], tall: [13, drive], skeletons: [13, drive],
  fogger: [14, pool], luminaries: [14, pool], 'purple-flood': [15, drive],
  straw: [16, stand], stalks: [16, fence, drive], mums: [17, stand], pumpkins: [17, stand],
  leaners: [18, roofs], totes: [18, 'WOOD SHOP']
};
const lighting = new Set(['c9', 'wraps', 'green-flood', 'purple-flood', 'jack', 'pumpkins-gate', 'luminaries']);

function holiday(phaseStage, rows) {
  const [season, start, end, takedownDate] = windows[phaseStage];
  return rows.map(([id, name, qtyNeeded, unit, specNote]) => {
    const [tote, installZone, ...extraZones] = placements[id];
    return Object.freeze({
      id, system: 'HOLIDAYS', phaseStage, name, qtyNeeded, unit, specNote, estUnitCost: null,
      season, installZone, installZones: [installZone, ...extraZones], toteCode: toteCodes[tote - 1],
      installWindow: [start, end], takedownDate, solarStationWatts: lighting.has(id) ? null : 0,
      woodShopBuild: ['hearts', 'bunnies', 'barrels', 'leaners'].includes(id)
    });
  });
}

export const holidayDecor = Object.freeze([
  ...holiday('Christmas', [
    ['c9', '12V solar C9 bulbs', 2150, 'bulbs', '1,015 road fence on both sides of gate · 575 drive · 480 roofs · 80 spares'],
    ['rail-clips', 'Fence rail clips', 1100, 'clips', 'For 2×6 rails'],
    ['roof-clips', 'Magnetic clips', 500, 'clips', 'Metal roofs'],
    ['nylon', 'Nylon light stakes', 600, 'stakes', 'Driveway edges'],
    ['gate-wreath', 'Solar gate wreaths', 2, 'wreaths', '36″ · one per gate leaf'],
    ['peak-wreath', 'Peak wreaths', 3, 'wreaths', '48″ · roof peaks'],
    ['post-wreath', 'Post wreaths with red bows', 49, 'wreaths', '24″ · every fourth post'],
    ['wraps', '12V post wraps', 12, 'wraps', 'Accent posts']
  ]),
  ...holiday('New Year’s', [
    ['banners', 'New Year banners', 2, 'banners', 'Dual gate'],
    ['lanterns', 'Rechargeable lanterns', 6, 'lights', 'Fire pit']
  ]),
  ...holiday('Valentine’s', [
    ['heart-wreath', 'Heart wreaths', 2, 'wreaths', '28″ · gate pair'],
    ['hearts', 'Cedar heart stakes', 14, 'stakes', 'Wood Shop · driveway']
  ]),
  ...holiday('St. Patrick’s', [
    ['shamrocks', 'Shamrock wreaths', 2, 'wreaths', 'Dual gate'],
    ['canvas', 'Canvas flags', 8, 'flags', 'Driveway and gate'],
    ['green-flood', 'Green floods', 4, 'lights', '12V · oaks']
  ]),
  ...holiday('Easter / Spring Stand', [
    ['spring', 'Spring wreaths', 2, 'wreaths', 'Gate pair'],
    ['bunnies', 'Painted eggs and bunnies', 24, 'pieces', 'Wood Shop · 30″'],
    ['barrels', 'Cedar barrel planters', 6, 'planters', 'Wood Shop · spring stand']
  ]),
  ...holiday('Patriotic · Memorial Day / July 4th / Labor Day', [
    ['brackets', 'Cast-aluminum flag brackets', 52, 'brackets', '45° post mounts'],
    ['us-flags', 'US flags with spinning poles', 50, 'sets', '3′ × 5′'],
    ['ok-flags', 'Oklahoma flags with spinning poles', 2, 'sets', 'Gate pair'],
    ['fans', 'Pleated bunting fans', 16, 'fans', '3′ × 6′']
  ]),
  ...holiday('Halloween', [
    ['jack', 'Post jack-o’-lanterns', 49, 'lights', 'Every fourth post'],
    ['pumpkins-gate', 'Gate pumpkin lanterns', 2, 'lights', 'One per leaf'],
    ['tall', 'Giant skeleton', 1, 'piece', '12 ft'],
    ['skeletons', 'Skeletons', 6, 'pieces', '5 ft'],
    ['fogger', 'Waterfall fogger', 1, 'unit', 'Pool terrace'],
    ['luminaries', 'Stair luminaries', 24, 'lights', 'Lumber staircase'],
    ['purple-flood', 'Purple / orange tree floods', 6, 'lights', '12V · trees']
  ]),
  ...holiday('Fall Harvest / Thanksgiving', [
    ['straw', 'Straw bales', 26, 'bales', 'Harvest displays'],
    ['stalks', 'Cornstalk bundles', 30, 'bundles', 'Fence and drive'],
    ['mums', 'Farm mums', 45, 'plants', 'Harvest displays'],
    ['pumpkins', 'Pumpkins', 60, 'pieces', 'Harvest displays'],
    ['leaners', 'Reversible cedar leaners', 2, 'signs', 'Front porch'],
    ['totes', 'Labeled storage totes', 18, 'totes', '27 gal · Wood Shop']
  ])
]);

export function activeSeasons(date = new Date()) {
  const format = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Chicago', month: '2-digit', day: '2-digit' });
  const day = format.format(date).replace('/', '-');
  return Object.values(windows).filter(([, start, , end]) =>
    start > end ? day >= start || day < end : day >= start && day < end).map(([season]) => season);
}

function validWatts(watts) {
  return watts === null || (Number.isFinite(watts) && watts >= 0 && watts <= 100000);
}

function validateLoads(values) {
  if (!Array.isArray(values) || values.length !== stations.length || !values.every(validWatts)) {
    throw Error('Check saved station wattages before editing.');
  }
}

function readDecor(snapshot) {
  const saved = snapshot?.App_Settings?.find(row => row.key === holidayKey);
  const data = saved ? JSON.parse(saved.value) : { items: {}, limits: stations.map(() => null) };
  if (!data?.items || typeof data.items !== 'object' || Array.isArray(data.items)) throw Error('Check saved holiday records.');
  validateLoads(data.limits);
  for (const item of Object.values(data.items)) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) throw Error('Invalid holiday item.');
    if (item.watts !== undefined) validateLoads(item.watts);
    for (const key of ['bought', 'putUp', 'packed']) {
      if (typeof item[key] !== 'boolean') throw Error('Invalid holiday status.');
    }
    if (item.putUp && item.packed || !item.bought && (item.putUp || item.packed)) throw Error('Check installed and packed statuses.');
  }
  return data;
}

function decorate(row, item) {
  const bought = item?.bought ?? (row.remaining === 0);
  const watts = item?.watts ?? stations.map(() => null);
  const solarStationWatts = watts.some(w => w !== null) ? watts.reduce((sum, w) => sum + (w ?? 0), 0) : row.solarStationWatts;
  return { ...row, bought, putUp: bought && Boolean(item?.putUp), packed: bought && Boolean(item?.packed), watts, solarStationWatts };
}

export function holidayPlan(snapshot, purchases) {
  const { items, limits } = readDecor(snapshot);
  const rows = purchases.filter(r => r.system === 'HOLIDAYS').map(row => decorate(row, items[row.id]));
  const installed = rows.filter(row => row.putUp);
  const loads = stations.map((station, i) => {
    const watts = installed.reduce((sum, row) => sum + (row.watts[i] ?? 0), 0);
    const limit = limits[i];
    return { station, watts, limit, over: limit !== null && watts > limit };
  });
  const unknown = installed.filter(row => row.solarStationWatts === null).length;
  const missing = loads.some(load => load.watts && load.limit === null);
  const over = loads.some(load => load.over);
  const total = loads.reduce((sum, load) => sum + load.watts, 0);
  return { rows, loads, total, unknown, missing, over, bought: rows.filter(row => row.bought).length, installed: installed.length };
}

function setRating(values, index, value) {
  if (!Number.isInteger(index) || index < 0 || index >= stations.length || !validWatts(value)) throw Error('Check station and watts.');
  values[index] = value;
}

function updateStatus(item, field, value) {
  if (!['bought', 'putUp', 'packed'].includes(field) || typeof value !== 'boolean') throw Error('Invalid status.');
  if (field !== 'bought' && !item.bought) throw Error('Mark this line bought first.');
  item[field] = value;
  if ((field === 'packed' && value) || !item.bought) item.putUp = false;
  if ((field === 'putUp' && value) || !item.bought) item.packed = false;
}

function editItem(data, row, change) {
  const { id, field, value, index } = change;
  const { bought, putUp, packed, watts } = decorate(row, data.items[id]);
  const item = { bought, putUp, packed, watts };
  if (field === 'watts') setRating(watts, index, value);
  else updateStatus(item, field, value);
  data.items[id] = item;
}

// Existing purchases seed the checklist. Checking physical stock never authorizes spending.
export function changeHoliday({ client, shoppingList, recordPurchase }, owner, change) {
  const snapshot = client.getSnapshot();
  if (!snapshot || owner.username !== owner.current.username || owner.preview !== owner.current.preview) {
    throw Error('Session changed. Reopen Holiday Decorating.');
  }
  const data = readDecor(snapshot);
  const { id, field, value, index } = change;
  if (field === 'limit') setRating(data.limits, index, value);
  else {
    const row = shoppingList(snapshot).rows.find(item => item.id === id && item.system === 'HOLIDAYS');
    if (!row) throw Error('Unknown holiday item.');
    if (field === 'estUnitCost' || field === 'qtyBought') {
      return recordPurchase(owner.username, { id, field, value });
    }
    editItem(data, row, change);
  }
  client.upsertRow('App_Settings', { key: holidayKey, value: JSON.stringify(data) });
}
