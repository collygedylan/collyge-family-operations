import { getSnapshot } from '../core/cfo-data-client.js';
import { listCanonicalFarmRows, resolveCanonicalFarmRow } from './canonical-farm-row.js';
import { fieldDate, plantHistory } from './gdd-growth-disease-engine.js';
import { fieldRecords, writeFieldRecords } from './plant-vision-ml-engine.js';

const jobsKey = 'cfo_shear_jobs_json';
export const conflict = '🛑 DO NOT SHEAR — HEAT / HARVEST LOAD CONFLICT';

export function shearJobs(data = getSnapshot()) {
  return fieldRecords(data, jobsKey);
}

export function shearQuantity(plantedQty, pct) {
  if (!Number.isInteger(plantedQty) || plantedQty < 0) throw Error('Check planted count.');
  if (!Number.isFinite(pct) || pct <= 0 || pct > 100) throw Error('Enter a percentage greater than 0 and up to 100.');
  return Math.round((pct / 100) * plantedQty);
}

function groupRows(row, scope, data) {
  if (scope !== 'BLOCK') return [row];
  return listCanonicalFarmRows(data, row.blockCode).filter(item => item.blockCode === row.blockCode && item.plantedQty > 0);
}

function checkScope(row, scope, tagId) {
  if (!['BLOCK', 'CULTIVAR', 'TAG'].includes(scope)) throw Error('Choose block, cultivar or tag.');
  if (scope !== 'TAG') return;
  if (!tagId || !plantHistory(row).tags.some(tag => tag.tagId === tagId)) throw Error('Select an existing plant tag.');
}

export function shearGuard(rows, weather = {}, remainingGdd) {
  const days = weather.forecast ?? [];
  const highs = [...days.map(day => day.high), weather.high].filter(Number.isFinite);
  const gdd = days.at(-1)?.cumulative ?? weather.gdd;
  const months = new Set([fieldDate(), ...days.map(day => day.date)].filter(Boolean).map(date => Number(date.slice(5, 7))));
  const harvest = rows.some(row => row.harvestActive || row.harvestMonths?.some(month => months.has(month)));
  const threshold = remainingGdd != null && Number.isFinite(gdd) && gdd >= remainingGdd;
  if (highs.some(high => high >= 92) || weather.harvestConflict || harvest || threshold) return conflict;
  if (!highs.length || (remainingGdd != null && !Number.isFinite(gdd))) return 'Check Westville weather before shearing.';
  if (days.length && !days.some(day => day.date === fieldDate() && Number.isFinite(day.high))) return 'Refresh the Westville forecast.';
  return '';
}

export function guardJob(rows, weather, job) {
  const { remainingGdd, flagged } = job;
  if (!flagged || remainingGdd == null) return shearGuard(rows, weather, remainingGdd);
  const observed = degreeDaysSince(flagged, weather);
  const warning = shearGuard(rows, weather, Math.max(0, remainingGdd - observed.gdd));
  if (warning) return warning;
  return observed.partial ? 'Check missing Westville GDD before shearing.' : '';
}

function plan(ctx, options, weather) {
  const data = getSnapshot();
  const row = resolveCanonicalFarmRow(ctx.row, data);
  const { scope, pct, tagId, remainingGdd } = options;
  checkScope(row, scope, tagId);
  if (remainingGdd != null && (!Number.isFinite(remainingGdd) || remainingGdd < 0)) throw Error('Check harvest GDD remaining.');
  const rows = groupRows(row, scope, data);
  const guard = guardJob(rows, weather, options);
  if (guard) throw Error(guard);
  const planted = rows.reduce((sum, item) => sum + item.plantedQty, 0);
  const plantedQty = scope === 'TAG' ? Math.min(planted, 1) : planted;
  const quantity = shearQuantity(plantedQty, pct);
  if (!quantity) throw Error('This split covers zero plants. Check planted quantity and percentage.');
  return { scope, tagId: scope === 'TAG' ? tagId : '', pct, plantedQty, quantity, remainingGdd,
    blockCode: row.blockCode, itemCode: row.itemCode };
}

function overlaps(a, b) {
  if (a.blockCode !== b.blockCode) return false;
  if (a.scope === 'BLOCK' || b.scope === 'BLOCK') return true;
  if (a.itemCode !== b.itemCode) return false;
  return a.scope !== 'TAG' || b.scope !== 'TAG' || a.tagId === b.tagId;
}

export function flagForShear(ctx, options, weather) {
  const task = plan(ctx, options, weather);
  const jobs = shearJobs();
  const pending = jobs.find(job => job.status === '#?' && overlaps(job, task));
  if (pending) throw Error('An overlapping #? job is open on ' + pending.itemCode + '.');
  const job = { ...task, id: crypto.randomUUID(), status: '#?', flagged: fieldDate(), user: ctx.state.username };
  writeFieldRecords(ctx, jobsKey, [job, ...jobs]);
  return job;
}

function growthBase(row, job) {
  const readings = plantHistory(row).growth.filter(item => (item.tagId || '') === job.tagId && Number.isFinite(item.cumulativeGdd));
  return readings.sort((a, b) => a.date.localeCompare(b.date)).at(-1)?.cumulativeGdd ?? null;
}

export function completeShearJob(ctx, jobId, weather) {
  const jobs = shearJobs();
  const job = jobs.find(item => item.id === jobId && item.itemCode === ctx.row.itemCode && item.blockCode === ctx.row.blockCode);
  if (job?.status !== '#?') throw Error('Select an open #? job on the original cultivar.');
  const task = plan(ctx, job, weather);
  if (task.plantedQty < job.quantity) throw Error('Too few planted for the flagged quantity.');
  const completed = { ...job, status: '#v', sheared: fieldDate(), shearedBy: ctx.state.username,
    gddAtShear: growthBase(ctx.row, job), flushGdd: 0, through: fieldDate() };
  writeFieldRecords(ctx, jobsKey, jobs.map(item => item.id === jobId ? completed : item));
  return completed;
}

function degreeDaysSince(start, weather, initial = 0) {
  const end = fieldDate();
  const recent = weather?.recent ?? [];
  const readings = new Map(recent.map(day => [day.date, day.gdd]));
  let total = initial;
  let through = start;
  while (through < end && Number.isFinite(readings.get(through))) {
    total += readings.get(through);
    through = new Date(Date.parse(through) + 86400000).toISOString().slice(0, 10);
  }
  return { gdd: Math.round(total * 10) / 10, through, partial: through !== end };
}

export function flushProgress(job, weather) {
  if (!job.sheared) return null;
  return degreeDaysSince(job.through || job.sheared, weather, job.flushGdd);
}

export function logFlush(ctx, id, weather) {
  const jobs = shearJobs();
  const job = jobs.find(item => item.id === id && item.itemCode === ctx.row.itemCode && item.blockCode === ctx.row.blockCode);
  if (job?.status !== '#v') throw Error('Select a completed shear job.');
  const next = flushProgress(job, weather);
  if (next.through === job.through) throw Error('No new consecutive daily readings since ' + job.through + '.');
  const updated = { ...job, flushGdd: next.gdd, through: next.through };
  writeFieldRecords(ctx, jobsKey, jobs.map(item => item === job ? updated : item));
  return updated;
}

export function shearLine(job, weather) {
  const target = job.tagId || (job.scope === 'BLOCK' ? job.blockCode : job.itemCode);
  const quantity = job.quantity + ' of ' + job.plantedQty + ' · ' + job.pct + '%';
  const detail = job.scope + ' ' + target + ' · ' + quantity;
  if (job.status === '#?') return '#? Needs Shear · ' + detail;
  const flush = flushProgress(job, weather);
  const gdd = flush.partial ? 'Partial weather · ' + flush.gdd + ' GDD observed' : flush.gdd + ' GDD since cut';
  return '#v Sheared · GDD Flushing · ' + detail + ' · ' + job.sheared + ' · ' + gdd;
}
