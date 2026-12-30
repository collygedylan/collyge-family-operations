import { getSnapshot, upsertRow } from '../core/cfo-data-client.js';
import { plantTotals, capacityNote, resolveZone } from '../core/zone-code-registry.js';
import { matchesGroup, plants } from './agronomy-lifecycle-engine.js';

export const years = [2027, 2028, 2029, 2030, 2031];
export const seasons = ['Winter', 'Spring', 'Summer', 'Fall'];
export const harvest = 'Review cultivar harvest windows and maturity before picking';
const months = ['Unscheduled', 'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'];
export const annualTarget = plantTotals.all;
const zones = {
  ZONE_1B: 'Tilled berries and vines', GH_30X84: 'Greenhouse and pad',
  ZONE_2: 'Block 2 bush fruits',
  LANDSCAPE_HEADER: 'Landscape beds', '27.PH-POOL': 'Sunken terrace', 'BLD-WELL': 'Well and irrigation', '27.PROP': 'Mist benches'
};

export const phases = ['Phase 0 · Citrus', 'Phase 1 · 2027 Wave 1', 'Phase 2 · Entrance & Landscape'];
export const plantingMonths = ['Feb – Mar', 'Mar', 'Mar – Apr', 'Apr', 'Apr – May'];
const types = ['PRODUCTION', 'LANDSCAPE', 'WOODSHOP', 'FIELD'];

export function matchesPlanting(row, filters) {
  const { plantingType, phaseStage, plantingMonth } = filters;
  if (plantingType && row.plantingType !== plantingType) return false;
  if (phaseStage != null && phaseStage !== '' && row.phaseStage !== Number(phaseStage)) return false;
  return !plantingMonth || row.plantingMonth === plantingMonth;
}

function plantingOrder(a, b) {
  return types.indexOf(a.plantingType) - types.indexOf(b.plantingType) || a.phaseStage - b.phaseStage ||
    plantingMonths.indexOf(a.plantingMonth) - plantingMonths.indexOf(b.plantingMonth);
}

export function plantingGroups(rows) {
  const groups = new Map();
  for (const row of rows.toSorted(plantingOrder)) {
    const key = [row.plantingType, row.phaseStage, row.plantingMonth].join('|');
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }
  return [...groups.values()];
}

export function harvestActivity(plant, month) {
  if (plant.plantingType !== 'PRODUCTION') return '';
  if (plant.harvestMonths.includes(month)) return 'Harvest';
  const elapsed = (month - plant.harvestMonths.at(-1) + 12) % 12;
  return elapsed <= Math.ceil(plant.coldStorageWeeks / 4) ? 'Cold hold' : '';
}

function firstWave() {
  return [
    ['POOL_LAYOUT', 2, '27.PH-POOL', 'Confirm clearances and stake the 64 × 32 terrace outline'],
    ['POOL_WALL', 4, '27.PH-POOL', 'Review terrace grading, drainage and buff sandstone wall completion'],
    ['POOL_RIM', 5, '27.PH-POOL', 'Confirm waterfall rim and maintenance access before planting'],
    ['9', 2, '27.CIT-GH', 'Prepare gravel pad, mist benches and handled citrus pots']
  ];
}

function addPlanting(jobs, plant) {
  const { id, plantingMonth, blockCode, name } = plant;
  const month = months.findIndex(label => label.startsWith(plantingMonth.slice(0, 3)));
  jobs.set(id, ['SET_' + id, month, blockCode, name, plant]);
}

function plantingJobs(year) {
  const jobs = new Map();
  for (const plant of plants) {
    if (plant.year === year) addPlanting(jobs, plant);
  }
  return [...jobs.values()];
}

function fruitChecks(year) {
  const jobs = [];
  for (const plant of plants) {
    if (!/^(27\.BR-|28\.OR-)/.test(plant.blockCode) || plant.year > year) continue;
    const title = 'Check soil pH and plan picking';
    jobs.push(['CHECK_' + plant.id, 5, plant.blockCode, title + ' · ' + plant.name, plant]);
  }
  return jobs;
}

function yearPlan(year) {
  return [
    ['3', 5, 'BLD-WELL', 'Test all 16 irrigation zones in sequence'],
    ['5', 6, '27.CH-Z2', 'Inspect cherry rows and plan picking'],
    ['7', 10, '27.CIT-GH', 'Move citrus indoors for November–March above 38°F'],
    ['PROP_A', 6, '27.PROP', 'Start softwood propagation batch A · bench 1'],
    ['PROP_B', 6, '27.PROP', 'Start softwood propagation batch B · bench 2'],
    ['BLOWOUT', 11, 'BLD-WELL', 'Winterize all 16 zones · 35–40 PSI blowout'],
    ...plantingJobs(year), ...fruitChecks(year), ...(year === 2027 ? firstWave() : [])
  ];
}

function taskInfo(code, cultivar) {
  const { areas: [area], lot } = resolveZone(code);
  const members = cultivar ? [cultivar] : plants.filter(plant => plant.blockCode === code);
  const quantity = cultivar?.qty ?? lot?.quantity ?? area.quantity;
  return { area, members, quantity, blockCode: code, badge: code + ' · ' + quantity.toLocaleString('en-US') };
}

function stakingGuide(card) {
  if (!card) return '';
  const type = card.plantingType === 'PRODUCTION' ? 'Production' : 'Landscape';
  const window = card.harvestMonths.length ? 'Harvest: ' + card.harvestWindow : 'Bloom: ' + card.bloomWindow;
  return [type, phases[card.phaseStage], 'Plant: ' + card.plantingMonth, window].join(' · ');
}

function directions(info, year, snapshot, card) {
  const { area, members } = info;
  const plant = members[0];
  const fixtures = {
    '27.PH-POOL': '472620 farmhouse · oval pool. Start at the NW terrace corner and follow the 64 × 32 perimeter.',
    '27.PROP': 'Greenhouse beside the tilled rows. Start at the west end of the two 70′ mist benches.',
    'BLD-WELL': 'Well hub beside the greenhouse. Follow the header from the hub through all 16 zones.'
  };
  const where = members.length === 1 ? plant.whereToPlant : fixtures[area.code] ?? area.name;
  const layout = plant?.rowLayout ?? (fixtures[area.code] ? '' : area.notes);
  const deck = area.mowerDeck;
  const mower = deck.includes('″') && !deck.startsWith('BigDog') ? 'BigDog ' + deck : deck;
  const spacing = members.length === 1 ? plant.spacing : area.spacing;
  return [stakingGuide(card), where, layout, spacing, mower, area.estimated && 'Estimated outline', capacityNote(area, snapshot)]
    .filter(Boolean).join(' · ');
}

// Rows project locally until a crew member records work. Never transfer checks to a different planting target.
function describe(year, [key, month, code, title, cultivar], saved, snapshot) {
  const info = taskInfo(code, cultivar);
  const planting = key.startsWith('SET_') || key.startsWith('PLANT_');
  const card = planting ? info.members[0] : null;
  const zone = info.area.zoneId ?? code;
  const sheetZone = code === '27.PROP' ? 'GH_30X84' : info.area.zoneId ?? 'LANDSCAPE_HEADER';
  const id = 'PLAN_' + year + '_' + key;
  const row = saved ?? { id, title: year + ' · ' + (planting ? 'Stake and plant ' : '') + title, zone_id: sheetZone, status: 'Planned', notes: '' };
  const season = month ? seasons[Math.floor(month % 12 / 3)] : 'Unscheduled';
  const crops = info.members.map(p => ({
    name: p.name, count: p.qty, spacing: p.spacing, position: p.whereToPlant, itemCode: p.id,
    cropGroup: p.cropGroup, harvestWindow: p.harvestWindow, plantingMonth: p.plantingMonth
  }));
  return {
    row, year, season, month: months[month], title, zone, zoneName: zones[zone] ?? info.area.name,
    blockCode: code, badge: info.badge, quantity: info.quantity, fast: year === 2027 && matchesGroup(info, 'FAST'),
    planting, plantingType: card?.plantingType ?? 'FIELD', phaseStage: card?.phaseStage, plantingMonth: card?.plantingMonth,
    plantingGoal: planting ? info.quantity : 0,
    propagation: key === 'PROP_A' || key === 'PROP_B', crops, guide: directions(info, year, snapshot, card),
    status: row.status === 'Done' ? 'Done' : 'Open', ...readRecord(row.notes)
  };
}

const superseded = /^(?:1|2|4|6|8|10|11|12|BED_(?:RD|DRV|HSE|POOL)|MOW_[NS]|SHEAR_[NS])$/;

function annualRows(snapshot, year) {
  const prefix = 'PLAN_' + year + '_';
  const saved = new Map(snapshot.Schedule_Tasks.map(row => [row.id, row]));
  const jobs = yearPlan(year).map(spec => describe(year, spec, saved.get(prefix + spec[0]), snapshot));
  for (const job of jobs) saved.delete(job.row.id);
  for (const row of saved.values()) {
    const planned = row.id.startsWith('PLAN_');
    if (!(planned ? row.id.startsWith(prefix) : row.title?.startsWith(String(year)))) continue;
    if (planned && superseded.test(row.id.slice(prefix.length))) continue;
    const target = resolveZone(row.zone_id);
    if (target?.areas.length !== 1) continue;
    const code = target.lot?.code ?? target.areas[0].code;
    jobs.push(describe(year, ['CUSTOM', 0, code, row.title], row, snapshot));
  }
  return jobs.sort((a, b) => Number(b.planting) - Number(a.planting) ||
    (a.planting ? plantingOrder(a, b) : (months.indexOf(a.month) || 13) - (months.indexOf(b.month) || 13)));
}

export function priorWork(snapshot, year) {
  const prefix = 'PLAN_' + year + '_';
  return snapshot.Schedule_Tasks.filter(row => {
    if (!row.id.startsWith('PLAN_')) return row.title?.startsWith(String(year)) && resolveZone(row.zone_id)?.areas.length !== 1;
    if (!row.id.startsWith(prefix)) return false;
    return superseded.test(row.id.slice(prefix.length)) && (row.status === 'Done' || record.test(row.notes));
  });
}

const record = /(?:^| )\[Field checks ([01]{5})(?: · cuttings (\d+))?\]$/;

function readRecord(notes) {
  const fields = record.exec(notes ?? '');
  const checks = [...(fields?.[1] ?? '00000')].map(bit => bit === '1');
  return { checks, cuttings: fields?.[2] ?? '' };
}

function writeRecord(task) {
  const bits = task.checks.map(Number).join('');
  const amount = task.cuttings === '' ? '' : ' · cuttings ' + task.cuttings;
  const original = (task.row.notes ?? '').replace(record, '');
  return (original ? original + ' ' : '') + `[Field checks ${bits}${amount}]`;
}

export function schedule(snapshot) {
  return years.flatMap(year => annualRows(snapshot, year));
}

export function filterTasks(tasks, filters) {
  const keys = ['year', 'status', 'zone', 'blockCode'];
  const inSeason = task => !filters.season || task.season === filters.season ||
    (task.plantingMonth === 'Feb – Mar' && filters.season === 'Spring');
  return tasks.filter(task => inSeason(task) && matchesPlanting(task, filters) && (!filters.fast || task.fast)
    && keys.every(key => !filters[key] || String(task[key]) === String(filters[key])));
}

export function conveyor(tasks) {
  let total = 0;
  return years.map(year => {
    const complete = tasks.filter(t => t.year === year && t.status === 'Done');
    const planted = complete.reduce((sum, task) => sum + (task.plantingGoal ?? 0), 0);
    total += planted;
    return { year, planted, total, target: annualTarget, deck: 60 };
  });
}

function saveCuttings(task, value) {
  if (!/^\d{1,7}$/.test(value)) throw Error('Enter a whole number of cuttings.');
  task.cuttings = String(Number(value));
  return { ...task.row, notes: writeRecord(task) };
}

function editTask(task, action, value) {
  if (action === 'reopen') return { ...task.row, status: 'Planned' };
  if (task.status === 'Done') throw Error('Reopen this job first.');
  if (action === 'done') {
    const row = task.propagation && value !== undefined ? saveCuttings(task, value) : task.row;
    return { ...row, status: 'Done' };
  }
  if (action === 'cuttings' && task.propagation) return saveCuttings(task, value);
  if (action === 'check') {
    if (!Number.isInteger(value) || value < 0 || value >= task.checks.length) throw Error('Invalid field check.');
    task.checks[value] = !task.checks[value];
  } else throw Error('Unknown schedule action.');
  return { ...task.row, notes: writeRecord(task) };
}

export function updateTask(id, action, value) {
  const snapshot = getSnapshot();
  const task = snapshot && schedule(snapshot).find(item => item.row.id === id);
  if (!task) throw Error('Schedule job unavailable.');
  const row = editTask(task, action, value);
  upsertRow('Schedule_Tasks', row);
}
