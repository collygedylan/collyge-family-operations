import { getSnapshot, upsertRow } from '../core/cfo-data-client.js';

export const years = [2027, 2028, 2029, 2030, 2031];
export const seasons = ['Winter', 'Spring', 'Summer', 'Fall'];
export const harvest = 'About 735 cut trees and 220 wreaths per year starting December 2031';
const months = ['Unscheduled', 'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'];
const north = 'ZONE_1A';
const south = 'ZONE_3B';
const greenhouse = 'GH_30X84';
const header = 'LANDSCAPE_HEADER';
export const allocations = { [north]: 250, [south]: 550 };
export const annualTarget = allocations[north] + allocations[south];
// Numeric PLAN_<year> suffixes belong to the existing Schedule_Tasks rows.
const seedMonths = { 1: 3, 2: 3, 3: 5, 4: 5, 5: 6, 6: 8, 7: 10, 8: 4, 9: 2, 10: 3, 11: 3, 12: 4 };
const zones = {
  ZONE_1A: '1A · North trees', ZONE_1B: '1B · Berries, vines & figs', GH_30X84: '30×84 greenhouse',
  ZONE_2: '2 · Bush cherries', ZONE_3A: '3A · Orchard', ZONE_3B: '3B · South trees',
  LANDSCAPE_HEADER: 'Landscape & irrigation'
};

export function deckWidth(year) {
  return year < 2029 ? 60 : 42;
}

function fieldGuide(year, zone) {
  if (zone === north || zone === south) {
    const slope = zone === north ? 'ENE → WSW' : 'NNE → SSW';
    return `8′ alleys · BigDog ${deckWidth(year)}″ · ${slope} downhill`;
  }
  const guides = {
    ZONE_1B: '10.5′ alleys · BigDog 72″ / 60″ · ENE → WSW · blueberry pH 4.8–5.2',
    GH_30X84: 'Two 70′ mist benches · 20-gal citrus pots',
    ZONE_2: '12′ alleys × 6′ in-row · five alternating rows · NNE → SSW',
    ZONE_3A: '16′ alleys · NNE → SSW downhill',
    LANDSCAPE_HEADER: '1,150 LF flowerbed · 2″ layflat · 12 sequential zones'
  };
  return guides[zone] ?? '';
}

function seasonalJobs(year) {
  const jobs = [
    ['MOW_N', 5, north, 'Mow the north conifer alleys'],
    ['MOW_S', 5, south, 'Mow the south conifer alleys'],
    ['SHEAR_N', 6, north, 'Shear north Christmas trees'],
    ['SHEAR_S', 6, south, 'Shear south Christmas trees'],
    ['PROP_A', 6, greenhouse, 'Start softwood propagation batch A · bench 1'],
    ['PROP_B', 6, greenhouse, 'Start softwood propagation batch B · bench 2'],
    ['BLOWOUT', 11, header, 'Winterize all 12 zones · 35–40 PSI blowout']
  ];
  if (year === 2027) jobs.push(['CLEAR', 1, south, 'Clear brush on ~1.36 ac before staking']);
  if (year === 2031) jobs.push(['HARVEST', 12, north, 'First Christmas harvest · ' + harvest]);
  return jobs;
}

// Project new jobs until the first edit. Reopening the workspace never writes or reseeds a table.
function annualRows(tasks, year) {
  const prefix = 'PLAN_' + year + '_';
  const rows = new Map();
  for (const row of tasks) {
    const planned = row.id.startsWith('PLAN_');
    if (!(planned ? row.id.startsWith(prefix) : row.title?.startsWith(String(year)))) continue;
    const key = row.id.slice(prefix.length);
    rows.set(row.id, { row, month: planned ? seedMonths[key] ?? 0 : 0, key: planned ? key : '' });
  }
  for (const [key, month, zone_id, name] of seasonalJobs(year)) {
    const id = prefix + key;
    const row = rows.get(id)?.row ?? { id, title: year + ' · ' + name, zone_id, status: 'Planned', notes: '' };
    rows.set(id, { row, month, key });
  }
  return [...rows.values()].sort((a, b) => (a.month || 13) - (b.month || 13));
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

function cropList(blocks, zone, trees) {
  return blocks.filter(block => block.zone_id === zone).map(block => {
    const count = trees || (block.quantity ?? '—');
    const name = zone === 'ZONE_1B' ? block.crop : block.variety;
    return { name, count };
  });
}

function describe({ row, month, key }, year, blocks) {
  const zone = row.zone_id;
  const harvestJob = key === 'HARVEST';
  const trees = ['1', '2'].includes(key) ? allocations[zone] ?? 0 : 0;
  const propagation = key === 'PROP_A' || key === 'PROP_B';
  const crops = Object.hasOwn(seedMonths, key) && key !== '3' ? cropList(blocks, zone, trees) : [];
  const title = row.title.replace(/^\d{4}\s*·\s*/, '');
  const season = month ? seasons[Math.floor(month % 12 / 3)] : 'Unscheduled';
  return {
    row, year, season, month: months[month], title, zone, harvestJob,
    zoneName: harvestJob ? '1A + 3B · Christmas trees' : zones[zone] ?? zone,
    trees, propagation, crops, guide: harvestJob ? '' : fieldGuide(year, zone), ...readRecord(row.notes),
    status: row.status === 'Done' ? 'Done' : 'Open'
  };
}

export function schedule(snapshot) {
  return years.flatMap(year => annualRows(snapshot.Schedule_Tasks, year)
    .map(job => describe(job, year, snapshot.Crop_Blocks)));
}

export function filterTasks(tasks, filters) {
  const keys = ['year', 'season', 'status'];
  return tasks.filter(task => {
    const matches = task.harvestJob ? [north, south].includes(filters.zone) : task.zone === filters.zone;
    if (filters.zone && !matches) return false;
    return keys.every(key => !filters[key] || String(task[key]) === String(filters[key]));
  });
}

export function conveyor(tasks) {
  let total = 0;
  return years.map((year, index) => {
    const complete = tasks.filter(t => t.year === year && t.status === 'Done');
    const planted = complete.reduce((sum, task) => sum + task.trees, 0);
    total += planted;
    return { year, planted, total, target: annualTarget * (index + 1), deck: deckWidth(year) };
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
