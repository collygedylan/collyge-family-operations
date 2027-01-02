import { hydrateParts, rollup } from './plant-funnel.js';
import { computePlantProgressAndCuttings, lotProgress, readPlantProgress } from './dynamic-cutting-engine.js';
import { computeCardMulchVolume } from '../core/mulch-calculator-engine.js';
import { accounts, requireCapability, requireManager } from '../core/family-auth.js';
import { areas, plantTotals } from '../core/zone-code-registry.js';
import { blockCodeOf, ownerResolver, readFarmSetting } from '../core/block-owner-resolver.js';
import { shop } from '../core/seed-schedule-and-shop.js';
import { plantById, plantGuide, plants, retiredPlantId } from './agronomy-lifecycle-engine.js';
import { harvestCounts } from './inventory-par-engine.js';
import { openOrders } from './store-shipping-engine.js';
import { designs, shopData } from './woodshop-bom-engine.js';
import { counts } from '../views/property-plan-svg.js';

export const evaluationKey = 'canonical_evals_json';
const upper = value => String(value ?? '').trim().toUpperCase();
const plantBlocks = new Set(plants.map(plant => plant.blockCode));
const skuIds = new Set(shop.map(row => row.id));
const day = 86400000;

function identity(input) {
  const [item, block, lot] = typeof input === 'string' ? input.split(/[:|/]+/) : [];
  const itemCode = upper(item ?? input.itemCode ?? input.item_code ?? input.id);
  let blockCode = blockCodeOf(block ?? input.blockCode ?? input.block_code);
  const lotCode = blockCodeOf(lot ?? input.lotCode ?? input.lot_code);
  const plant = plantById(itemCode);
  if (!blockCode && !plant && plantBlocks.has(blockCodeOf(itemCode))) blockCode = blockCodeOf(itemCode);
  if (plant && (!blockCode || blockCode === plant.zoneId || blockCode === plant.area.code)) blockCode = plant.blockCode;
  if (!blockCode && skuIds.has(itemCode)) blockCode = 'BLD-SHP';
  return { itemCode, blockCode, lotCode };
}

const pairKey = key => key.itemCode + '|' + key.blockCode;
export const farmKey = key => pairKey(key) + '|' + key.lotCode;

function evaluationRows(tables) {
  const records = readFarmSetting(tables, evaluationKey, {});
  if (Array.isArray(records)) return records;
  return Object.entries(records).map(([id, row]) => {
    if (!row || typeof row !== 'object' || Array.isArray(row)) throw Error('Invalid evaluation.');
    return { ...identity(id), ...row };
  });
}

function hydrateEvidence(record, tables) {
  if (!record.photoPages) return record;
  const photos = record.photoPages.flatMap(key => {
    if (!/^farm_evidence_[\w-]+$/.test(key)) throw Error('Invalid photo page.');
    const page = readFarmSetting(tables, key, null);
    if (!Array.isArray(page)) throw Error('Missing photo metadata. Run sync before editing.');
    return page;
  });
  return { ...record, photos };
}

export function evaluations(tables) {
  const result = new Map();
  for (const record of evaluationRows(tables)) {
    const key = identity(record);
    if (!key.blockCode && retiredPlantId(key.itemCode)) {
      const codes = new Set(plantGuide(key.itemCode).map(card => card.blockCode));
      if (codes.size === 1) key.blockCode = [...codes][0];
    }
    if (!key.itemCode || !key.blockCode) throw Error('Invalid evaluation key.');
    const id = farmKey(key);
    const previous = result.get(id);
    if (!previous || (previous.updatedAt ?? '') <= (record.updatedAt ?? '')) {
      result.set(id, { ...previous, ...hydrateEvidence(record, tables), ...key });
    }
  }
  return result;
}

function ensure(groups, key) {
  const id = pairKey(key);
  if (!groups.has(id)) groups.set(id, { ...key, lots: new Set(), crops: [], logs: [], evals: new Map() });
  const group = groups.get(id);
  if (key.lotCode) group.lots.add(key.lotCode);
  return group;
}

// Shared counters and historical evaluations must never become extra cultivar rows.
function individual(key) {
  if (!key.itemCode || !key.blockCode || retiredPlantId(key.itemCode)) return false;
  const plant = plantById(key.itemCode);
  if (plant) return key.blockCode === plant.blockCode;
  return !/^\d\d\.(CT|OR|LS|BR|CH|CIT)-/.test(key.blockCode) && !plantBlocks.has(blockCodeOf(key.itemCode));
}

function collect(tables) {
  const groups = new Map();
  for (const plant of plants) ensure(groups, identity(plant)).plant = plant;
  for (const sku of [...shop, ...(tables.Woodshop_SKUs ?? [])]) {
    const key = identity({ ...sku, blockCode: 'BLD-SHP' });
    ensure(groups, key).sku = sku;
  }
  for (const crop of tables.Crop_Blocks ?? []) {
    const key = identity(crop);
    if (!individual(key) || crop.zone_id === 'DAD_EXCLUSION') continue;
    ensure(groups, key).crops.push(crop);
  }
  for (const row of evaluations(tables).values()) {
    if (individual(row)) ensure(groups, row).evals.set(row.lotCode, row);
  }
  const logs = readFarmSetting(tables, 'agronomy_logs_json', []);
  if (!Array.isArray(logs)) throw Error('Invalid agronomy logs.');
  for (const log of logs) {
    const key = identity(log);
    if (individual(key)) ensure(groups, key).logs.push(log);
  }
  return [...groups.values()];
}

function lotEvaluation(evals, lotCode, count) {
  const lot = evals.get(lotCode);
  const evaluation = { ...evals.get(''), ...lot };
  if (count === 1) return evaluation;
  for (const field of ['plantedQty', 'pickedUpQty']) {
    if (lot?.[field] == null) delete evaluation[field];
  }
  return evaluation;
}

function fieldPlan(plant, fields) {
  if (!plant || !fields?.length) return plant;
  const byId = new Map(fields.filter(row => row.variety_id === plant.id).map(row => [row.id, row]));
  const allocations = plant.allocations.map(part => {
    if (!part.rows) return part;
    const rows = part.rows.map(row => {
      const live = byId.get(row.id);
      if (!live || live.zone !== part.zone) return row;
      return { ...row, qty: live.plant_count, length: Number(live.length_ft), spacing: Number(live.spacing_ft) };
    });
    return { ...part, rows };
  });
  return { ...plant, allocations };
}
function groupRows(group, tables, progress) {
  const { crops, sku, lots } = group;
  const plant = fieldPlan(group.plant, tables.Drive_Rows);
  const sharedId = plant?.area.blockId ?? (plant?.counterId !== plant?.id ? plant.counterId : null);
  const counter = sharedId && tables.Crop_Blocks?.find(row => row.id === sharedId && !individual(identity(row)));
  const keys = lots.size ? [...lots] : [''];
  const shared = counter ?? (keys.length > 1 ? crops.find(crop => crop.id && !identity(crop).lotCode) : undefined);
  const rows = keys.map(lotCode => {
    const belongs = row => identity(row).lotCode === lotCode || (keys.length === 1 && !identity(row).lotCode);
    const sources = crops.filter(belongs);
    const logs = group.logs.filter(belongs).sort((a, b) => String(b.date).localeCompare(String(a.date)));
    const evaluation = lotEvaluation(group.evals, lotCode, keys.length);
    const live = Object.assign({}, sku, ...sources);
    const key = { itemCode: group.itemCode, blockCode: group.blockCode, lotCode };
    return { key, plant, sku, logs, sources, shared, live, evaluation };
  });
  // A catalog plan belongs to the pair once. Explicit lot targets take their share first.
  const planned = plant?.maxGoalQty ?? sku?.maxGoalQty ?? sku?.targetQty ?? sku?.target_qty;
  let remaining = planned;
  for (const row of rows) {
    const qty = row.live.maxGoalQty ?? row.live.targetQty ?? row.live.target_qty ?? row.evaluation.targetQty ?? row.live.quantity;
    row.targetQty = qty == null ? null : Math.min(Number(qty), remaining ?? Infinity);
    if (remaining != null) remaining -= row.targetQty ?? 0;
  }
  for (const row of rows) {
    if (rows.length === 1 && planned != null) row.targetQty = Number(planned);
    if (row.targetQty != null) continue;
    row.targetQty = Math.max(0, remaining ?? 0);
    remaining = 0;
  }
  const saved = plant?.blockCode === group.blockCode && progress[group.itemCode];
  if (saved) {
    for (const row of rows) row.progress = rows.length === 1 ? saved : lotProgress(saved, row.key.lotCode);
  }
  return rows;
}

function quantities(row, orders) {
  const { key, live, sku, evaluation, logs } = row;
  const recorded = logs.find(log => log.type === 'plant');
  const onHand = sku && Object.hasOwn(designs, sku.id) ? shopData(sku).on_hand_finished_qty : 0;
  const field = live.status?.includes('[Field:') ? counts(live).at(-1) : undefined;
  const planted = sku ? live.on_hand_finished_qty ?? live.plantedQty ?? onHand
    : field ?? evaluation.plantedQty ?? live.plantedQty ?? live.planted_qty ?? recorded?.plantedQty ?? recorded?.qty ?? 0;
  const plantedQty = row.progress?.zones ? row.progress.plantedQty : Math.max(Number(planted), row.progress?.plantedQty ?? 0);
  const pickup = logs.find(log => log.type === 'pickup');
  const priorPickup = Number(evaluation.pickedUpQty ?? live.pickedUpQty ?? live.picked_up_qty ?? pickup?.pickedUpQty ?? pickup?.qty ?? 0);
  const pickedUpQty = row.progress?.zones ? row.progress.pickedUpQty : sku ? priorPickup : Math.max(priorPickup, row.progress?.pickedUpQty ?? 0, plantedQty);
  const stand = evaluation.standQty ?? live.standQty ?? live.standReservedQty ?? harvestCounts(live)[2];
  const standReservedQty = Number(stand) + orders;
  const reservedQty = Number(evaluation.reservedQty ?? live.reservedQty ?? live.reserved_qty ?? standReservedQty);
  const matchPct = Number(evaluation.matchPct ?? live.matchPct ?? live.match_pct ?? 0);
  const estimated = Math.round((matchPct / 100) * plantedQty);
  const packed = evaluation.plantedQty === plantedQty ? evaluation.readyAfterPacking : null;
  const readyMatchQty = packed ?? estimated;
  return { ...key, pickedUpQty, plantedQty, standReservedQty, reservedQty, availableQty: plantedQty - reservedQty, matchPct, readyMatchQty };
}

function soil(row) {
  const { plant, evaluation, logs, live } = row;
  const log = logs.find(entry => entry.type === 'ph');
  const revised = Object.hasOwn(evaluation, 'soilPh') && (!log || (evaluation.soilTestedAt ?? evaluation.updatedAt) >= log.date);
  const reading = revised ? evaluation.soilPh : log?.ph ?? live.soilPh ?? live.soil_ph;
  const soilPh = String(reading ?? '').trim() && Number.isFinite(Number(reading)) ? Number(reading) : null;
  const { phMin, phMax } = plant ?? live;
  if (soilPh == null || phMin == null || phMax == null) return { soilPh, phStatus: 'UNSET' };
  const phStatus = soilPh < phMin ? 'LOW_ADD_LIME' : soilPh > phMax ? 'HIGH_ADD_SULFUR' : 'IN_RANGE';
  return { soilPh, phStatus };
}

function evidence(row, ready, now) {
  const photos = new Map();
  for (const source of [row.sku, ...row.sources, ...row.logs, row.evaluation].filter(Boolean)) {
    const single = source.photo_url ? [{ url: source.photo_url, uploadedAt: source.uploadedAt ?? source.date }] : [];
    for (const photo of [...single, ...(source.photos ?? [])]) {
      const entry = typeof photo === 'string' ? { url: photo } : photo;
      const url = entry.url ?? entry.driveUrl;
      if (!url) continue;
      const uploadedAt = entry.uploadedAt ?? null;
      const time = Date.parse(uploadedAt);
      const freshnessExpired = ready <= 0 || !Number.isFinite(time) || now - time > 14 * day;
      photos.set(url, { ...entry, url, uploadedAt, freshnessExpired });
    }
  }
  return [...photos.values()];
}

function effectiveLock(lock, ready, photos) {
  if (!lock?.locked) return lock ?? { locked: false, lockedBy: null, lockedAt: null };
  if (ready > 0 && (!photos.length || photos.some(photo => !photo.freshnessExpired))) return lock;
  // Retain the receipt for Que even when stock or photo age reopens the row.
  return { ...lock, locked: false };
}

function fieldSpecs(source) {
  return {
    wholesaleContSize: source.wholesaleContSize ?? '', wholesaleItemSpec: source.wholesaleItemSpec ?? '',
    isPottedContainerCrop: source.isPottedContainerCrop ?? false, finalContainerLabel: source.finalContainerLabel ?? '',
    finalPotGallons: source.finalPotGallons ?? 0, pottingMediaPerPotCuFt: source.pottingMediaPerPotCuFt ?? 0,
    pottingMediaType: source.pottingMediaType ?? '',
    spacing: source.spacing ?? '', rowWidthFt: source.rowWidthFt ?? 0, inRowSpacingFt: source.inRowSpacingFt ?? 0,
    bedLengthFt: source.bedLengthFt ?? 0, bedWidthFt: source.bedWidthFt ?? 0, tierPlacement: source.tierPlacement ?? '',
    mulchWoodType: source.mulchWoodType ?? '', mulchDepthIn: source.mulchDepthIn ?? 0, mulchMode: source.mulchMode ?? '',
    mulchStripWidthFt: source.mulchStripWidthFt ?? 0, mulchRingDiamFt: source.mulchRingDiamFt ?? 0,
    trunkGapIn: source.trunkGapIn ?? 0, mulchMachineMethod: source.mulchMachineMethod ?? '',
    polyLateralSize: source.polyLateralSize ?? '', emitterSpec: source.emitterSpec ?? '',
    trellisRequired: source.trellisRequired ?? false, trellisSpec: source.trellisSpec ?? '',
    hedgeSpec: source.hedgeSpec ?? '', canPropagate: source.canPropagate ?? false
  };
}

function planning({ plant, sku, live }) {
  const plantingType = plant?.plantingType ?? (sku ? 'WOODSHOP' : 'PRODUCTION');
  const source = plant ?? live;
  return {
    ...fieldSpecs(source), bedGoalQty: plant?.mulchMode === 'bed' ? plantTotals.landscape : 0,
    plantingType, category: plantingType, cropGroup: source.cropGroup ?? (sku ? 'Wood Shop' : live.crop),
    phaseStage: source.phaseStage ?? 0, phaseLabel: source.phaseLabel ?? (sku ? 'Wood Shop' : ''),
    plantingMonth: source.plantingMonth ?? 'N/A', harvestWindow: source.harvestWindow ?? 'N/A',
    harvestMonths: source.harvestMonths ?? [], staggerWave: source.staggerWave ?? null,
    coldStorageWeeks: source.coldStorageWeeks === undefined ? 0 : source.coldStorageWeeks,
    laborMode: source.laborMode ?? (sku ? 'ASSEMBLY' : null)
  };
}

function hydrate(row, context) {
  const { key, plant, live, evaluation, shared, sources, targetQty } = row;
  const metrics = quantities(row, context.orders.get(farmKey(key)) ?? 0);
  const plan = { ...planning(row), ...metrics, maxGoalQty: targetQty };
  const allocations = hydrateParts(plant, row.progress, metrics);
  const progressPlan = computePlantProgressAndCuttings(plan);
  const { fullProdGoalQty, onSiteQty, waitingQty, waitingInPotsQty, toReachGoalShort, toReachGoalLabel } = progressPlan;
  const photos = evidence(row, metrics.readyMatchQty, context.now);
  const evalOwner = context.owner(key.itemCode, key.blockCode);
  const completedLock = effectiveLock(evaluation.completedLock ?? live.completedLock, metrics.readyMatchQty, photos);
  return {
    ...plan, allocations, funnel: rollup(allocations), ...soil(row), targetQty, name: plant?.name ?? live.name ?? live.crop ?? key.itemCode,
    progressPlan, fullProdGoalQty, onSiteQty, waitingQty, waitingInPotsQty, toReachGoalShort, toReachGoalLabel,
    mulchVol: computeCardMulchVolume(plan),
    spec: evaluation.spec ?? live.spec ?? '', avNote: evaluation.avNote ?? live.avNote ?? '',
    photos, freshnessExpired: !photos.some(p => !p.freshnessExpired), evalOwner, ownerUsername: evalOwner.ownerUsername,
    completedLock, status: completedLock.locked ? '✅ COMPLETED' : 'OPEN',
    cropIds: [...new Set(sources.map(crop => crop.id).filter(Boolean))],
    sharedId: shared?.id,
    plantedOn: row.logs.find(log => log.type === 'plant')?.date ?? live.planted_on ?? row.progress?.plantLogs[0]?.date ?? null
  };
}

function orderCounts(tables, rows) {
  const totals = new Map();
  if (!tables.Store_Orders?.length) return totals;
  for (const { row, info } of openOrders(tables)) {
    const key = identity({ ...info, ...row, itemCode: info.itemCode ?? row.itemCode ?? row.sku_id });
    const match = select(rows, key);
    if (!match) continue;
    const id = farmKey(match);
    totals.set(id, (totals.get(id) ?? 0) + Number(row.quantity));
  }
  return totals;
}

function select(rows, key) {
  const matches = rows.filter(row => row.itemCode === key.itemCode && (!key.blockCode || key.blockCode === row.blockCode));
  if (matches.length > 1 && !key.blockCode) return null;
  return matches.find(row => row.lotCode === key.lotCode) ?? matches.find(row => !row.lotCode)
    ?? (matches.length === 1 && !key.lotCode ? matches[0] : null);
}

// Shared field counters predate lot-level counts. Never claim the same plants for several lots.
function reconcileCounters(rows, tables) {
  const assigned = new Map();
  for (const row of rows) {
    if (row.sharedId) assigned.set(row.sharedId, (assigned.get(row.sharedId) ?? 0) + row.plantedQty);
  }
  for (const row of rows) {
    if (!row.sharedId) continue;
    const total = tables.Crop_Blocks.find(crop => crop.id === row.sharedId);
    row.sharedPlantedQty = counts(total).at(-1);
    row.sharedUnallocatedQty = Math.max(0, row.sharedPlantedQty - assigned.get(row.sharedId));
  }
}

export function listCanonicalFarmRows(state, filter = {}) {
  const tables = state?.tables ?? state ?? {};
  const progress = readPlantProgress(tables);
  const rows = collect(tables).flatMap(group => groupRows(group, tables, progress));
  const orders = orderCounts(tables, rows.map(row => row.key));
  const context = { owner: ownerResolver(tables), now: Date.now(), orders };
  const all = rows.map(row => hydrate(row, context));
  reconcileCounters(all, tables);
  if (typeof filter === 'function') return all.filter(filter);
  const key = typeof filter === 'string' ? { blockCode: blockCodeOf(filter) } : identity(filter);
  if (!filter.itemCode && !filter.item_code && !filter.id) key.itemCode = '';
  return all.filter(row => (!key.itemCode || key.itemCode === row.itemCode) && (!key.blockCode || key.blockCode === row.blockCode)
    && (!key.lotCode || !row.lotCode || key.lotCode === row.lotCode) && (!filter.category || filter.category === row.category));
}

export function resolveCanonicalFarmRow(key, state) {
  return select(listCanonicalFarmRows(state), identity(key));
}

export function assignmentRows(tables) {
  const rows = new Map();
  const blocks = new Set();
  for (const { itemCode, blockCode, name, category } of listCanonicalFarmRows(tables)) {
    const id = itemCode + '|' + blockCode;
    blocks.add(blockCode);
    rows.set(id, { id, itemCode, blockCode, name, category });
  }
  for (const area of areas) {
    if (blocks.has(area.code) || area.code === 'EX-DAD') continue;
    const id = '|' + area.code;
    rows.set(id, { id, itemCode: '', blockCode: area.code, name: area.name, category: 'BLOCK' });
  }
  return [...rows.values()].sort((a, b) => a.blockCode.localeCompare(b.blockCode) || a.name.localeCompare(b.name));
}

function assignmentId(entry) {
  const item = String(entry.itemCode ?? entry.item_code ?? '').trim().toUpperCase();
  return item + '|' + blockCodeOf(entry.blockCode ?? entry.block_code);
}

function mergeAssignments(previous, changes) {
  const ids = new Set(changes.map(assignmentId));
  if (Array.isArray(previous)) return [...previous.filter(row => !ids.has(assignmentId(row))), ...changes];
  const next = { ...previous };
  for (const [id, value] of Object.entries(previous)) {
    const parts = id.split(/[:|/]+/);
    const blockCode = parts.pop();
    const row = { itemCode: parts[0], blockCode, ...(typeof value === 'object' ? value : {}) };
    if (ids.has(assignmentId(row))) delete next[id];
  }
  for (const change of changes) next[assignmentId(change)] = change.ownerUsername;
  return next;
}

function saveOwners(client, ids, ownerUsername) {
  const setting = 'table_assignments_json';
  if (!accounts.some(account => account.username === ownerUsername)) throw Error('Select a family member.');
  const tables = client.getSnapshot();
  const selected = new Set(ids);
  const rows = assignmentRows(tables).filter(item => selected.has(item.id));
  if (!rows.length || rows.length !== selected.size) throw Error('Check the selected rows and try again.');
  const changes = rows.map(({ itemCode, blockCode }) => ({ itemCode, blockCode, ownerUsername }));
  const value = JSON.stringify(mergeAssignments(readFarmSetting(tables, setting, {}), changes));
  if (value.length > 49000) throw Error('Assignments exceed the Sheets cell limit.');
  client.upsertRow('App_Settings', { key: setting, value });
}

export function assignOwners(actor, client, ids, ownerUsername) {
  requireManager(actor);
  saveOwners(client, ids, ownerUsername);
}

export function assignFarmBlock(row, ownerUsername, actor, client) {
  if (actor.preview) throw Error('Sign in to assign a block.');
  const tables = client.getSnapshot();
  requireCapability(actor.username, 'edit_any_row', tables);
  const current = resolveCanonicalFarmRow(row, tables);
  if (!current || current.completedLock.locked || current.ownerUsername !== row.ownerUsername) throw Error('Review the latest row first.');
  saveOwners(client, [assignmentId(current)], ownerUsername);
}
