import * as client from '../core/cfo-data-client.js';
import { readFarmSetting } from '../core/block-owner-resolver.js';
import { canEditRow } from '../core/family-auth.js';
import { readPlantTags } from '../core/plant-tag-registry.js';
import { farmKey, resolveCanonicalFarmRow } from './canonical-farm-row.js';
import { dailyGdd, westvilleWeather } from './weather-gdd-guard-engine.js';
import { createQueItem } from './que-lifecycle-engine.js';
import { saveCropLog, laborTypes } from './plant-profitability-engine.js';
import { logPlantPickup, logPlantsPlanted, readPlantProgress } from './dynamic-cutting-engine.js';

const growthKey = 'cfo_quarterly_growth_json';
const scoutKey = 'cfo_disease_scout_json';
export const stages = ['Planted', 'Q1', 'Q2', 'Q3', 'Q4'];
export const issues = ['Yellow leaves', 'Orange spots', 'Blackened shoots', 'Dark fruit spots', 'Brown fruit rot',
  'Cane dieback', 'Wilt / heat stress', 'Pest damage', 'Other'];
export { laborTypes };

export function fieldDate() {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Chicago' }).format(new Date());
}

function dayOffset(date, days) {
  return new Date(Date.parse(date) + days * 86400000).toISOString().slice(0, 10);
}

export function computeGddGrowthVelocity(records) {
  return records.map((record, index) => {
    const previous = records[index - 1];
    const before = previous?.cumulativeGdd ?? previous?.gdd;
    const after = record.cumulativeGdd ?? record.gdd;
    const deltaGdd = Number.isFinite(before) && Number.isFinite(after) ? after - before : null;
    const deltaHeightIn = previous ? record.heightIn - previous.heightIn : null;
    const inchesPer100Gdd = deltaGdd > 0 ? deltaHeightIn * 100 / deltaGdd : null;
    return { ...record, deltaHeightIn, deltaGdd, inchesPer100Gdd };
  });
}

export function diagnoseSymptomOffline(cropGroup, issueType, soilPhObserved) {
  const crop = String(cropGroup).toLowerCase();
  const issue = String(issueType).toLowerCase();
  if (/heat|drought|wilt|scorch/.test(issue)) return 'Heat/Drought stress · Check root-zone moisture and emitter flow. Recheck after the heat passes.';
  if (/blueberry/.test(crop) && (Number(soilPhObserved) > 5.3 || /yellow|chlorosis|iron|high ph/.test(issue))) {
    return 'Possible iron chlorosis · Check young leaves for green veins. Retest the blueberry berm for high pH (>5.3) before amending.';
  }
  if (/apple|pear/.test(crop) && /fire|blight|black|shoot|crook/.test(issue)) return 'Possible Fire Blight · Look for hooked shoot tips and blackened blossoms.';
  if (/apple/.test(crop) && /rust|orange|spot/.test(issue)) return 'Possible Cedar-Apple Rust · Check leaf undersides and nearby cedars for galls.';
  if (/grape/.test(crop) && /black|rot|spot|mumm/.test(issue)) return 'Possible Grape Black Rot · Check for black shriveled berries and tan leaf spots.';
  if (/peach|plum|nectarine/.test(crop) && /brown|rot|fruit/.test(issue)) return 'Possible Peach Brown Rot · Look for soft spots with tan spores and mummified fruit.';
  if (/blackberry/.test(crop) && /cane|blight|dieback/.test(issue)) return 'Possible Blackberry Cane Blight · Check cane wounds for sunken lesions and dieback.';
  return 'Inspect leaf undersides, stems and roots. Photograph the damage and confirm with local Extension before treatment.';
}

function readList(snapshot, key) {
  const records = readFarmSetting(snapshot, key, []);
  if (!Array.isArray(records) || records.some(r => !r?.itemCode || !r.id)) throw Error('Invalid plant log. Check App Settings.');
  return records;
}

function setting(key, records) {
  const value = JSON.stringify(records);
  if (value.length > 49000) throw Error('Plant log is full. Archive older records before adding more.');
  return { key, value };
}

function editable(ctx) {
  ctx.signal.throwIfAborted();
  const { username, preview } = ctx.state;
  const row = resolveCanonicalFarmRow(ctx.row, client.getSnapshot());
  if (preview || username !== ctx.actor || !row || row.completedLock.locked || !canEditRow(row, username)) {
    throw Error('Sign in with edit access and unlock this row first.');
  }
  return row;
}

export function healthAlerts(snapshot) {
  const counts = new Map();
  for (const item of readList(snapshot, scoutKey)) {
    if (!item.closed && item.severity === 'ACTION') counts.set(item.itemCode, (counts.get(item.itemCode) ?? 0) + 1);
  }
  return counts;
}

export function plantHistory(row, snapshot = client.getSnapshot()) {
  const code = row.itemCode;
  const progress = readPlantProgress(snapshot)[code];
  const pickups = (progress?.pickupLogs ?? []).map(entry => ({ ...entry, verb: 'picked up' }));
  const planted = (progress?.plantLogs ?? []).map(entry => ({ ...entry, verb: 'planted' }));
  const recent = [...pickups, ...planted].reverse().sort((a, b) => b.date.localeCompare(a.date)).slice(0, 6);
  return {
    recent,
    tags: readPlantTags(snapshot).filter(t => t.itemCode === code && t.blockCode === row.blockCode),
    growth: readList(snapshot, growthKey).filter(item => item.itemCode === code),
    scouts: readList(snapshot, scoutKey).filter(item => item.itemCode === code)
  };
}

export function logCounter(ctx, action, { delta, source, notes, date }) {
  const row = editable(ctx);
  const options = { date, notes };
  if (action === 'pickup') return logPlantPickup(row.itemCode, Number(delta), { ...options, source }, client);
  if (action === 'plant') return logPlantsPlanted(row.itemCode, Number(delta), options, client);
  throw Error('Choose pickup or planting.');
}

function cropLog(ctx, row, values) {
  return saveCropLog({ scope: 'CULTIVAR', targetKey: row.itemCode, date: fieldDate(), ...values }, ctx.state);
}

export function logWork(ctx, { type, minutes, notes, rate, cost }) {
  const row = editable(ctx);
  if (type === 'FERTILIZER') {
    return cropLog(ctx, row, { type, notes: 'Rate ' + rate.trim(), amountUsd: Number(cost), qtyUsed: 1, unit: 'application' });
  }
  if (!laborTypes.includes(type)) throw Error('Choose the work done.');
  return cropLog(ctx, row, { type, minutes: Number(minutes), worker: ctx.actor, notes });
}

function evidence(row, photoId) {
  if (photoId && !row.photos.some(photo => photo.id === photoId)) throw Error('Choose a confirmed Drive photo.');
  return photoId || '';
}

export function saveScout(ctx, input) {
  const row = editable(ctx);
  const { issueType, severity, notes, soilPhObserved, photoId } = input;
  if (!issues.includes(issueType) || !['LOW', 'WATCH', 'ACTION'].includes(severity)) throw Error('Check issue and severity.');
  const treatmentCost = Number(input.treatmentCost);
  if (!Number.isFinite(treatmentCost) || treatmentCost < 0) throw Error('Check treatment cost.');
  const record = { id: crypto.randomUUID(), itemCode: row.itemCode, date: fieldDate(), user: ctx.actor, issueType, severity,
    notes, soilPhObserved, photoId: evidence(row, photoId), treatmentCost };
  const records = readList(client.getSnapshot(), scoutKey);
  setting(scoutKey, [{ ...record, costId: record.id }, ...records]);
  if (treatmentCost) {
    const cost = cropLog(ctx, row, { type: 'SPRAY_AMENDMENT', notes: issueType, amountUsd: treatmentCost, qtyUsed: 1, unit: 'application' });
    record.costId = cost.id;
  }
  client.upsertRow('App_Settings', setting(scoutKey, [record, ...records]));
}

export function updateScout(ctx, id, action) {
  const row = editable(ctx);
  const records = readList(client.getSnapshot(), scoutKey);
  const index = records.findIndex(item => item.id === id && item.itemCode === row.itemCode && !item.closed);
  if (index < 0) throw Error('Open scout record unavailable.');
  const item = { ...records[index] };
  const next = records.with(index, item);
  if (action === 'close') item.closed = fieldDate();
  else if (action === 'hold' && !item.holdId) {
    setting(scoutKey, next.with(index, { ...item, holdId: item.id }));
    const hold = createQueItem({ source: farmKey(row), kind: 'HOLD', request_qty: 1,
      reason: item.issueType, notes: [item.severity, item.notes].filter(Boolean).join(' · ') }, ctx.state);
    item.holdId = hold.id;
  } else throw Error('This hold has already been sent.');
  client.upsertRow('App_Settings', setting(scoutKey, next));
}

// The guard covers seven completed days. Request only the intervening Westville dates for longer intervals.
async function historicalDays(start, end, signal) {
  const query = new URLSearchParams({
    latitude: '36.0225', longitude: '-94.6088', start_date: start, end_date: end,
    daily: 'temperature_2m_max,temperature_2m_min', temperature_unit: 'fahrenheit', timezone: 'America/Chicago'
  });
  const response = await fetch('https://archive-api.open-meteo.com/v1/archive?' + query, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(9000)])
  });
  if (!response.ok) throw Error('Weather history unavailable.');
  const { daily } = await response.json();
  return daily.time.map((date, i) => ({
    date, gdd: dailyGdd(daily.temperature_2m_max[i], daily.temperature_2m_min[i])
  }));
}

async function degreeDays(start, end, signal) {
  const { recent } = await westvilleWeather();
  signal.throwIfAborted();
  if (!recent.length || recent.at(-1).date < end) throw Error('Waiting for current Westville weather.');
  const past = start < recent[0].date ? await historicalDays(start, dayOffset(recent[0].date, -1), signal) : [];
  return new Map([...past, ...recent].map(day => [day.date, day.gdd]));
}

export function timeline(records, tagId) {
  return records.filter(r => r.tagId === tagId).sort((a, b) => a.date.localeCompare(b.date));
}

// Anchor once to the guard's seven days before the first observation, then accumulate across year boundaries.
async function hydrateGdd(records, signal) {
  const last = records.findLast(record => Number.isFinite(record.cumulativeGdd));
  let date = last?.date ?? dayOffset(records[0].date, -7);
  let total = last?.cumulativeGdd ?? 0;
  const end = dayOffset(records.at(-1).date, -1);
  const days = await degreeDays(date, end, signal);
  for (const record of records) {
    if (record.date <= date && Number.isFinite(record.cumulativeGdd)) continue;
    while (date < record.date) {
      if (!Number.isFinite(days.get(date))) throw Error('Missing Westville weather for ' + date);
      total += days.get(date);
      date = dayOffset(date, 1);
    }
    record.cumulativeGdd = total;
  }
}

function measurement(ctx, row, input, previous) {
  const { date, stage, tagId, photoId } = input;
  const heightIn = Number(input.heightIn);
  const widthIn = Number(input.widthIn);
  if (!stages.includes(stage) || ![heightIn, widthIn].every(n => Number.isFinite(n) && n >= 0)) throw Error('Check dimensions and stage.');
  if (dayOffset(date, 0) !== date || date > fieldDate() || (previous && date <= previous.date)) {
    throw Error('Use a later observation date through today.');
  }
  if (previous && stage === 'Planted') throw Error('Use a quarterly stage after the initial reading.');
  return { id: crypto.randomUUID(), itemCode: row.itemCode, user: ctx.actor, date, stage, heightIn, widthIn,
    tagId, photoId: evidence(row, photoId), cumulativeGdd: null };
}

export async function saveGrowth(ctx, input, retry = false) {
  const row = editable(ctx);
  const snapshot = client.getSnapshot();
  const { tagId } = input;
  if (tagId && !readPlantTags(snapshot).some(tag => tag.tagId === tagId && tag.itemCode === row.itemCode)) {
    throw Error('Choose a current plant tag.');
  }
  const original = readList(snapshot, growthKey);
  const records = structuredClone(original);
  const series = timeline(records.filter(item => item.itemCode === row.itemCode), tagId);
  if (!retry) {
    const record = measurement(ctx, row, input, series.at(-1));
    series.push(record);
    records.push(record);
  }
  if (!series.length) throw Error('Save a measurement first.');
  let warning = '';
  try {
    await hydrateGdd(series, ctx.signal);
  } catch (error) {
    warning = 'GDD pending · ' + error.message;
  }
  editable(ctx);
  if (JSON.stringify(original) !== JSON.stringify(readList(client.getSnapshot(), growthKey))) {
    throw Error('Growth history changed during weather lookup. Review and retry.');
  }
  client.upsertRow('App_Settings', setting(growthKey, records));
  return warning;
}
