import * as client from '../core/cfo-data-client.js';
import { readFarmSetting } from '../core/block-owner-resolver.js';
import { plantById, today } from './agronomy-lifecycle-engine.js';
import { listCanonicalFarmRows } from './canonical-farm-row.js';

const progressKey = 'cfo_pickup_plant_progress_json';
const percent = (part, total) => total > 0 ? Number((part / total * 100).toFixed(1)) : 0;
const buffered = (qty, factor) => Math.ceil(Number((qty * factor).toFixed(4)));

export function waitingToPlant({ pickedUpQty = 0, plantedQty = 0 }) {
  return Math.max(0, pickedUpQty - plantedQty);
}

function goalAction(status, toReachGoalShort, toReachGoalLabel = toReachGoalShort) {
  return { status, toReachGoalShort, toReachGoalLabel };
}

function productionStatus({ isComplete100, remainingForMax, canPropagate, onSiteQty, cuttingsToHarvest, buyBalance }) {
  if (isComplete100) return goalAction('COMPLETE_100_MAX_PRODUCTION', '✓ 100% Planted', '✓ Goal Met');
  if (!remainingForMax) return goalAction('ALL_ON_SITE_FINISH_PLANTING', '0 · All On-Site', 'Finish planting');
  if (!canPropagate) return goalAction('BUY_REMAINING_FOR_MAX', 'Buy ' + buyBalance);
  const status = 'PROPAGATE_OR_PICKUP_MORE';
  if (onSiteQty) return goalAction(status, 'Cut ' + cuttingsToHarvest);
  return goalAction(status, 'Buy Mothers / Cut ' + cuttingsToHarvest, 'Need ' + remainingForMax + ' (Prop OK)');
}

export function computePlantProgressAndCuttings({ maxGoalQty = 0, pickedUpQty = 0, plantedQty = 0, canPropagate }) {
  const waitingQty = waitingToPlant({ pickedUpQty, plantedQty });
  const remainingForMax = Math.max(0, maxGoalQty - Math.max(pickedUpQty, plantedQty));
  const isComplete100 = maxGoalQty > 0 && plantedQty >= maxGoalQty;
  const cuttingsToHarvest = canPropagate ? buffered(remainingForMax, 1.10) : 0;
  const buyBalance = canPropagate ? 0 : remainingForMax;
  return {
    fullProdGoalQty: maxGoalQty, onSiteQty: pickedUpQty, onSiteMotherQty: pickedUpQty, plantedQty,
    waitingQty, waitingInPotsQty: waitingQty, waitingToPlant: waitingQty, remainingForMax, isComplete100,
    ...productionStatus({ isComplete100, remainingForMax, canPropagate, onSiteQty: pickedUpQty, cuttingsToHarvest, buyBalance }),
    stagedRatio: `${plantedQty}/${pickedUpQty}`, stagedPct: percent(plantedQty, pickedUpQty),
    goalRatio: `${plantedQty}/${maxGoalQty}`, goalPlantedPct: Math.min(100, percent(plantedQty, maxGoalQty)),
    cuttingsToHarvest, linersToStick: canPropagate ? buffered(remainingForMax, 1.05) : 0,
    cuttingsPerMother: pickedUpQty > 0 ? Number((cuttingsToHarvest / pickedUpQty).toFixed(1)) : 0,
    buyBalance
  };
}

function validCount(value) {
  return Number.isSafeInteger(value) && value >= 0;
}

function validDate(date) {
  if (typeof date !== 'string') return false;
  const time = Date.parse(date);
  return /^\d{4}-\d\d-\d\d$/.test(date) && Number.isFinite(time) && new Date(time).toISOString().startsWith(date);
}

function validLog(log, pickup) {
  return log && validDate(log.date) && validCount(log.delta) && log.delta > 0 && typeof log.notes === 'string'
    && (log.lotCode == null || (typeof log.lotCode === 'string' && validCount(log.lotQty)))
    && (!pickup || ['NURSERY', 'PROPAGATED'].includes(log.source));
}

function validateProgress(record) {
  if (!record || !validCount(record.pickedUpQty) || !validCount(record.plantedQty) || record.plantedQty > record.pickedUpQty
    || !Array.isArray(record.pickupLogs) || !Array.isArray(record.plantLogs)
    || !record.pickupLogs.every(log => validLog(log, true)) || !record.plantLogs.every(log => validLog(log, false))) {
    throw Error('Invalid pickup or planting history. Check the saved counts and logs.');
  }
}

export function readPlantProgress(tables) {
  const records = readFarmSetting(tables, progressKey, {});
  if (!records || typeof records !== 'object' || Array.isArray(records)) throw Error('Invalid plant progress setting.');
  for (const record of Object.values(records)) validateProgress(record);
  return records;
}

function makeLog(deltaQty, { date = today(), notes = '', source = 'NURSERY' }, pickup) {
  const delta = typeof deltaQty === 'string' ? Number(deltaQty) : deltaQty;
  if (!validCount(delta) || !delta) throw Error('Enter a positive whole number of plants.');
  if (!validDate(date)) throw Error('Enter a valid date.');
  if (typeof notes !== 'string') throw Error('Enter text for notes.');
  const entry = { date, delta, notes: notes.trim() };
  if (pickup && !['NURSERY', 'PROPAGATED'].includes(source)) throw Error('Choose nursery or propagated plants.');
  return pickup ? { ...entry, source } : entry;
}

// A counted lot carries its own cumulative receipt. Never copy a cultivar total into each split.
export function lotProgress(saved, lotCode) {
  const pickups = saved.pickupLogs.filter(log => log.lotCode === lotCode);
  const plantLogs = saved.plantLogs.filter(log => log.lotCode === lotCode);
  return { pickedUpQty: pickups.at(-1)?.lotQty ?? 0, plantedQty: plantLogs.at(-1)?.lotQty ?? 0, plantLogs };
}

function increment({ rows, row }, saved, log, pickup) {
  const lotPlanted = row.plantedQty + (pickup ? 0 : log.delta);
  const lotPicked = Math.max(lotPlanted, row.pickedUpQty + (pickup ? log.delta : 0));
  const total = key => Math.max(saved?.[key] ?? 0, rows.reduce((sum, item) => sum + item[key], 0));
  const plantedQty = total('plantedQty') + (lotPlanted - row.plantedQty);
  const pickedUpQty = total('pickedUpQty') + (lotPicked - row.pickedUpQty);
  if (row.lotCode) log = { ...log, lotCode: row.lotCode, lotQty: pickup ? lotPicked : lotPlanted };
  const pickupLogs = saved?.pickupLogs ?? [];
  const plantLogs = saved?.plantLogs ?? [];
  const next = {
    plantedQty, pickedUpQty,
    pickupLogs: pickup ? [...pickupLogs, log] : pickupLogs,
    plantLogs: pickup ? plantLogs : [...plantLogs, log]
  };
  validateProgress(next);
  return next;
}

function currentPlant(itemCode, lotCode, tables) {
  const plant = plantById(itemCode);
  if (!plant) throw Error('Select a catalog plant.');
  const rows = listCanonicalFarmRows(tables, plant);
  const row = rows.length === 1 && lotCode == null ? rows[0] : rows.find(item => item.lotCode === lotCode);
  if (!row) throw Error('Select the planting lot and reopen the card.');
  if (row.completedLock.locked) throw Error('Unlock the completed row before editing.');
  return { rows, row };
}

function logProgress(code, deltaQty, meta, state, pickup) {
  const itemCode = String(code).trim().toUpperCase();
  const log = makeLog(deltaQty, meta, pickup);
  const tables = state.getSnapshot();
  if (!tables) throw Error('Open a family session first.');
  const selection = currentPlant(itemCode, meta.lotCode, tables);
  const records = readPlantProgress(tables);
  const next = increment(selection, records[itemCode], log, pickup);
  const value = JSON.stringify({ ...records, [itemCode]: next });
  if (value.length > 49000) throw Error('Plant progress nearly fills the Sheets cell. Archive older logs first.');
  state.upsertRow('App_Settings', { key: progressKey, value });
  return currentPlant(itemCode, meta.lotCode, state.getSnapshot()).row;
}

export function logPlantPickup(itemCode, deltaQty, meta = {}, state = client) {
  return logProgress(itemCode, deltaQty, meta, state, true);
}

export function logPlantsPlanted(itemCode, deltaQty, meta = {}, state = client) {
  return logProgress(itemCode, deltaQty, meta, state, false);
}
