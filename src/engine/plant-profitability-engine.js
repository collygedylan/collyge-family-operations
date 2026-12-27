import { getSnapshot, upsertRow } from '../core/cfo-data-client.js';
import { requireCapability } from '../core/family-auth.js';
import { readPlantTags } from '../core/plant-tag-registry.js';
import { mulchProfile, calculateMulch, mulchEstimate } from '../core/mulch-calculator-engine.js';
import { listCanonicalFarmRows } from './canonical-farm-row.js';
import { today } from './agronomy-lifecycle-engine.js';

export const cropLogKey = 'cfo_crop_cost_time_logs_json';
export const laborTypes = ['MOWING', 'WEEDING', 'PLANTING', 'FERTILIZING', 'MULCHING', 'PRUNING_SHEARING', 'HARVESTING'];
export const inputTypes = ['PLANT_PURCHASE', 'FERTILIZER', 'MULCH', 'WEATHERPROOF_TAGS', 'SPRAY_AMENDMENT', 'IRRIGATION_TRELLIS'];
export const channels = ['UPICK', 'STAND', 'WHOLESALE'];
const initialCosts = new Set(['PLANT_PURCHASE', 'WEATHERPROOF_TAGS', 'IRRIGATION_TRELLIS', 'PLANTING']);

function numeric(value, label, allowZero = false) {
  const n = Number(value);
  if (!String(value ?? '').trim() || !Number.isFinite(n) || n > 1e8 || n < 0 || (!allowZero && n === 0)) {
    throw Error('Check ' + label + '.');
  }
  return n;
}

function text(value, label, optional = false) {
  const result = String(value ?? '').trim();
  if ((!optional && !result) || result.length > 160) throw Error('Check ' + label + ' (up to 160 characters).');
  return result;
}

function logDetails(input) {
  if (laborTypes.includes(input.type)) {
    return { minutes: numeric(input.minutes, 'minutes'), hourlyRate: numeric(input.hourlyRate ?? 18, 'hourly rate', true),
      worker: text(input.worker, 'worker') };
  }
  if (inputTypes.includes(input.type)) {
    return { amountUsd: numeric(input.amountUsd, 'amount'), qtyUsed: numeric(input.qtyUsed, 'quantity'),
      unit: text(input.unit, 'unit'), vendor: text(input.vendor, 'vendor', true) };
  }
  if (input.type !== 'HARVEST_SALE' || !channels.includes(input.channel)) throw Error('Choose a sale channel.');
  return { channel: input.channel, lbsOrUnits: numeric(input.lbsOrUnits, 'weight or units'),
    grossRevenueUsd: numeric(input.grossRevenueUsd, 'gross revenue', true) };
}

function logPages(state) {
  const settings = state?.App_Settings ?? [];
  const pages = settings.filter(s => s.key === cropLogKey || s.key?.startsWith(cropLogKey + '_'));
  const indexed = new Map(pages.map(page => [page.key, page.value]));
  return pages.map((_, i) => {
    const value = indexed.get(i ? cropLogKey + '_' + (i + 1) : cropLogKey);
    const records = JSON.parse(value || 'null');
    if (!Array.isArray(records)) throw Error('Incomplete crop log. Sync before editing.');
    return records;
  });
}

function appendLog(pages, entry) {
  const value = JSON.stringify([...(pages.at(-1) ?? []), entry]);
  const index = Math.max(1, pages.length);
  if (value.length <= 49000) {
    upsertRow('App_Settings', { key: index === 1 ? cropLogKey : cropLogKey + '_' + index, value });
  } else {
    const next = JSON.stringify([entry]);
    if (next.length > 49000) throw Error('Allocation is too large for a single entry.');
    upsertRow('App_Settings', { key: cropLogKey + '_' + (index + 1), value: next });
  }
}

function totals() {
  return { totalMaterialCost: 0, mowingMin: 0, weedingMin: 0, otherLaborMin: 0, totalLaborCost: 0,
    grossRevenue: 0, initialCost: 0, annualNet: new Map(), saleYears: new Set() };
}

function cultivar(row) {
  const { itemCode, blockCode, name, plantingType, plantingMonth, phaseStage } = row;
  return { itemCode, blockCode, name, plantingType, plantingMonth, phaseStage, targetQty: 0, plantedQty: 0,
    tagged: [], ...totals() };
}

function accumulateYear(account, year, delta) {
  account.annualNet.set(year, (account.annualNet.get(year) ?? 0) + delta);
  if (delta > 0) account.saleYears.add(year);
}

function tagAccount(tag, year) {
  const investment = Number(tag.plantUnitCost ?? 0) + Number(tag.tagCost ?? 0);
  const result = { ...tag, ...totals(), initialCost: investment, totalMaterialCost: investment, grossRevenue: Number(tag.harvestRevenue ?? 0) };
  accumulateYear(result, year, result.grossRevenue);
  return result;
}

// Lot rows contribute their own quantities. Each physical tag is counted once.
function accounts(rows, tags, year) {
  const groups = new Map();
  for (const row of rows) {
    if (!['PRODUCTION', 'LANDSCAPE'].includes(row.plantingType)) continue;
    if (!groups.has(row.itemCode)) groups.set(row.itemCode, cultivar(row));
    const group = groups.get(row.itemCode);
    group.targetQty += row.targetQty;
    group.plantedQty += row.plantedQty ?? 0;
  }
  for (const tag of tags) {
    const group = groups.get(tag.itemCode);
    if (group?.blockCode !== tag.blockCode) throw Error('Unknown cultivar for ' + tag.tagId);
    const account = tagAccount(tag, year);
    group.tagged.push(account);
    group.totalMaterialCost += account.totalMaterialCost;
    group.initialCost += account.initialCost;
    group.grossRevenue += account.grossRevenue;
    accumulateYear(group, year, account.grossRevenue);
  }
  for (const group of groups.values()) {
    group.retired = group.tagged.filter(tag => tag.status === 'HARVESTED').map(tag => tag.tagId);
    group.plantCount = Math.max(group.plantedQty, group.tagged.length);
    group.active = group.plantCount - group.retired.length;
  }
  return [...groups.values()];
}

function targets(groups, { scope, targetKey }) {
  if (scope === 'BLOCK') return groups.filter(group => group.blockCode === targetKey);
  if (scope === 'CULTIVAR') return groups.filter(group => group.itemCode === targetKey);
  if (scope === 'TAG_ID') return groups.filter(group => group.tagged.some(tag => tag.tagId === targetKey));
  throw Error('Select a block, cultivar or tag.');
}

// Keep the original denominator when more plants or tags are added later.
function allocation(groups, log) {
  const selected = targets(groups, log);
  if (!selected.length) throw Error('Select an available target.');
  if (log.scope === 'TAG_ID') return [{ itemCode: selected[0].itemCode, count: 1, tagId: log.targetKey }];
  const planned = selected.every(group => !group.plantCount);
  const shares = selected.map(group => ({
    itemCode: group.itemCode, count: planned ? group.targetQty : group.active, excluded: group.retired, planned
  }));
  if (!shares.some(share => share.count > 0)) throw Error('No active plants. Choose a specific tag.');
  return shares.filter(share => share.count > 0);
}

export function saveCropLog(input, actor) {
  const state = getSnapshot();
  if (!state) throw Error('Sign in or open an offline preview first.');
  if (!actor.preview) requireCapability(actor.username, 'view_tax_vault', state);
  const { type, date, scope, targetKey } = input;
  const time = Date.parse(date + 'T00:00:00Z');
  if (!Number.isFinite(time) || new Date(time).toISOString().slice(0, 10) !== date || date < '1900-01-01' || date > today()) {
    throw Error('Choose a valid date through today.');
  }
  const log = { id: crypto.randomUUID(), type, date, scope, targetKey, notes: text(input.notes, 'notes', true), ...logDetails(input) };
  const pages = logPages(state);
  const groups = accounts(listCanonicalFarmRows(state), readPlantTags(state), Number(today().slice(0, 4)));
  log.shares = allocation(groups, log);
  appendLog(pages, log);
  return log;
}

function applyShare(account, log, weight) {
  if (log.type === 'HARVEST_SALE') {
    account.grossRevenue += log.grossRevenueUsd * weight;
    accumulateYear(account, Number(log.date.slice(0, 4)), log.grossRevenueUsd * weight);
    return;
  }
  const labor = laborTypes.includes(log.type);
  const cost = weight * (labor ? log.minutes * (log.hourlyRate ?? 18) / 60 : log.amountUsd);
  if (initialCosts.has(log.type)) account.initialCost += cost;
  else accumulateYear(account, Number(log.date?.slice(0, 4) ?? today().slice(0, 4)), -cost);
  if (!labor) {
    account.totalMaterialCost += cost;
    return;
  }
  account.totalLaborCost += cost;
  const field = { MOWING: 'mowingMin', WEEDING: 'weedingMin' }[log.type] ?? 'otherLaborMin';
  account[field] += log.minutes * weight;
}

function distribute(group, log, share, total) {
  if (!group) throw Error('Missing cultivar for ' + log.targetKey);
  applyShare(group, log, share.count / total);
  const included = share.tagId ? group.tagged.filter(tag => tag.tagId === share.tagId)
    : group.tagged.filter(tag => !share.excluded.includes(tag.tagId)).slice(0, share.count);
  if (share.tagId && !included.length) throw Error('Missing plant tag ' + share.tagId);
  for (const tag of included) applyShare(tag, log, 1 / total);
}

function breakEven(account, net, year) {
  if (!account.grossRevenue) return null;
  let balance = -account.initialCost;
  for (const [season, delta] of [...account.annualNet].sort(([a], [b]) => a - b)) {
    balance += delta;
    if (balance >= 0 && account.saleYears.has(season)) return season;
  }
  const annualMargin = (net + account.initialCost) / account.saleYears.size;
  return annualMargin > 0 ? year + Math.ceil(-net / annualMargin) : null;
}

function finish(account, count, year) {
  const totalCost = account.totalMaterialCost + account.totalLaborCost;
  const netProfit = account.grossRevenue - totalCost;
  const minutes = account.mowingMin + account.weedingMin + account.otherLaborMin;
  return { ...account, totalCost, netProfit, costPerPlant: count ? totalCost / count : null,
    netProfitPerPlant: count ? netProfit / count : null, profitPerLaborHour: minutes ? netProfit * 60 / minutes : null,
    roiPct: totalCost ? netProfit * 100 / totalCost : null, projectedBreakEvenYear: breakEven(account, netProfit, year) };
}

export function profitability(rows, tags, logs, year = Number(today().slice(0, 4))) {
  const groups = accounts(rows, tags, year);
  const byItem = new Map(groups.map(group => [group.itemCode, group]));
  for (const log of logs) {
    const shares = log.shares ?? allocation(groups, log);
    const total = shares.reduce((sum, share) => sum + share.count, 0);
    for (const share of shares) distribute(byItem.get(share.itemCode), log, share, total);
  }
  return groups.map(group => {
    const tagged = group.tagged.map(tag => finish(tag, 1, year));
    const height = tagged.reduce((sum, tag) => sum + Number(tag.plantedHeightIn ?? 0), 0);
    return { ...finish(group, group.plantCount || group.targetQty, year), tagged,
      untagged: Math.max(0, group.targetQty - tagged.length), averageHeight: tagged.length ? height / tagged.length : null };
  });
}

export function profitSnapshot(state = getSnapshot()) {
  const logs = logPages(state).flat();
  return { groups: profitability(listCanonicalFarmRows(state), readPlantTags(state), logs), logs };
}

export function createStopwatch(clock = Date.now) {
  let began = null;
  let savedMs = 0;
  const elapsed = () => savedMs + (began == null ? 0 : Math.max(0, clock() - began));
  function start() {
    if (began == null) began = clock();
  }
  function pause() {
    savedMs = elapsed();
    began = null;
  }
  function reset() {
    began = null;
    savedMs = 0;
  }
  return { start, pause, reset, elapsed, running: () => began != null };
}

function applicationWood(group, profile) {
  if (group.plantingType === 'LANDSCAPE') return 'Dark Pine Bark';
  if (group.blockCode.endsWith('.BR-BLU')) return 'Pine Bark Fines';
  if (/\.(BR|OR|CH)-/.test(group.blockCode)) return 'Arborist Hardwood Chips';
  return profile.wood;
}

export function mulchPlan(groups, { phase, conifers = 'strip', pricePerYard = 0, depthIn = '' }) {
  const beds = new Map();
  for (const group of groups) {
    if (phase !== '' && phase != null && group.phaseStage !== Number(phase)) continue;
    const { blockCode, phaseStage, targetQty } = group;
    const profile = mulchProfile(blockCode);
    if (!profile) continue;
    if (!beds.has(blockCode)) beds.set(blockCode, { blockCode, phaseStage, profile, wood: applicationWood(group, profile), count: 0 });
    beds.get(blockCode).count += targetQty;
  }
  const blocks = [...beds.values()].sort((a, b) => a.phaseStage - b.phaseStage);
  let area = 0;
  let volume = 0;
  for (const bed of blocks) {
    const spec = bed.profile;
    if (!spec.depthIn) continue;
    bed.mode = bed.blockCode.includes('.CT-') ? conifers : spec.mode;
    bed.depthIn = depthIn === '' ? spec.depthIn : numeric(depthIn, 'depth');
    bed.estimate = calculateMulch({ ...spec, count: bed.count, mode: bed.mode, depthIn: bed.depthIn, pricePerYard });
    area += bed.estimate.areaSqFt;
    volume += bed.estimate.areaSqFt * bed.depthIn;
  }
  const totals = area ? mulchEstimate(area, volume / area, pricePerYard) : null;
  return { blocks, totals };
}
