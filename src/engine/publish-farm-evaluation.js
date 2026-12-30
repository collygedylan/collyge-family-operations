import { adjustPlants } from './plant-funnel.js';
import { progressWrite, readPlantProgress } from './dynamic-cutting-engine.js';
import { accounts, canEditRow, canUnlock, requireCapability } from '../core/family-auth.js';
import { readFarmSetting } from '../core/block-owner-resolver.js';
import { driveId } from '../core/farm-photos-catalog.js';
import { counts, stages } from '../views/property-plan-svg.js';
import { evaluationKey, evaluations, farmKey, resolveCanonicalFarmRow } from './canonical-farm-row.js';

function completion(row, change, username, stamp, tables) {
  const unlock = change.unlock === true || change.markDone === false;
  if (unlock && change.markDone === true) throw Error('Conflicting completion actions.');
  if (row.completedLock.locked) {
    if (!unlock) throw Error('Unlock the completed row first.');
    if (!canUnlock(row, username, tables)) throw Error('Only the evaluator or an authorized manager can unlock this row.');
  }
  if (change.markDone === true) return { locked: true, lockedBy: username, lockedAt: stamp };
  if (unlock) return { locked: false, lockedBy: null, lockedAt: null };
  return row.completedLock;
}

function metric(name, value, max) {
  const number = Number(value);
  if (typeof value !== 'number' && (typeof value !== 'string' || !value.trim())) throw Error('Missing ' + name);
  if (!Number.isFinite(number) || number < 0 || number > max) throw Error('Invalid ' + name);
  if (name.endsWith('Qty') && !Number.isSafeInteger(number)) throw Error('Invalid quantity.');
  return number;
}

function photoEvidence(photos, stamp, username) {
  if (!Array.isArray(photos)) throw Error('Expected photo evidence.');
  return photos.map(photo => {
    const url = typeof photo === 'string' ? photo : photo.url ?? photo.driveUrl;
    const uploadedAt = photo.uploadedAt ?? stamp;
    if (typeof url !== 'string' || !/^https:\/\/\S{1,1024}$/i.test(url) || !Number.isFinite(Date.parse(uploadedAt))) {
      throw Error('Invalid photo URL or date.');
    }
    const driveFileId = driveId(url) || null;
    const id = /^[\w-]{1,128}$/.test(photo.id ?? '') ? photo.id : driveFileId ?? crypto.randomUUID();
    const uploadedBy = accounts.some(a => a.username === photo.uploadedBy) ? photo.uploadedBy : username;
    return { id, url, driveFileId, uploadedAt: new Date(uploadedAt).toISOString(), uploadedBy };
  });
}

function photoChunks(photos) {
  const chunks = [];
  let chunk = [];
  let length = 2;
  for (const photo of photos) {
    const size = JSON.stringify(photo).length + 1;
    if (length + size > 45000) {
      chunks.push(chunk);
      chunk = [];
      length = 2;
    }
    chunk.push(photo);
    length += size;
  }
  if (chunk.length) chunks.push(chunk);
  return chunks;
}

function pageEvidence(record, tables, writes) {
  const pages = record.photoPages ?? [];
  const chunks = photoChunks(record.photos);
  record.photoPages = chunks.map((chunk, index) => {
    const key = pages[index] ?? 'farm_evidence_' + crypto.randomUUID();
    const value = JSON.stringify(chunk);
    if (value !== JSON.stringify(readFarmSetting(tables, key, null))) writes.push({ key, value });
    return key;
  });
  delete record.photos;
}

function evaluationWrites(records, tables) {
  const writes = [];
  const compact = Object.fromEntries(records);
  for (const record of Object.values(compact)) {
    if (!record.photos) continue;
    record.photos = photoEvidence(record.photos, record.updatedAt, record.updatedBy ?? null);
    if (record.photoPages) pageEvidence(record, tables, writes);
  }
  let value = JSON.stringify(compact);
  // Move large evidence lists out of the shared cell before it fills up.
  const candidates = Object.values(compact).filter(record => record.photos?.length);
  candidates.sort((a, b) => b.photos.length - a.photos.length);
  for (const record of candidates) {
    if (value.length <= 45000) break;
    pageEvidence(record, tables, writes);
    value = JSON.stringify(compact);
  }
  if (value.length > 49000 || writes.length >= 200) throw Error('Farm evaluations exceed the Sheets write limit.');
  return [...writes, { key: evaluationKey, value }];
}

function revised(row, change, previous, username, stamp, tables) {
  if (change.markDone) requireCapability(username, 'mark_done', tables);
  if (change.photos !== undefined) requireCapability(username, 'upload_photos', tables);
  const edits = ['spec', 'avNote', 'matchPct', 'plantedQty', 'soilPh', 'reservedQty'];
  if (edits.some(key => change[key] !== undefined) && !canEditRow(row, username, tables)) throw Error('Row editing is restricted.');
  const { itemCode, blockCode, lotCode } = row;
  const completedLock = completion(row, change, username, stamp, tables);
  const next = { ...previous, itemCode, blockCode, lotCode, completedLock, updatedAt: stamp, updatedBy: username };
  for (const name of ['spec', 'avNote']) {
    if (change[name] !== undefined) next[name] = String(change[name] ?? '');
  }
  if (change.matchPct !== undefined || change.plantedQty !== undefined) delete next.readyAfterPacking;
  if (change.matchPct !== undefined) next.matchPct = metric('matchPct', change.matchPct, 100);
  if (change.reservedQty !== undefined) next.reservedQty = metric('reservedQty', change.reservedQty, Number.MAX_SAFE_INTEGER);
  if (change.plantedQty !== undefined) {
    if (row.category === 'WOODSHOP' && Number(change.plantedQty) !== row.plantedQty) throw Error('Use Wood Shop to change finished stock.');
    next.plantedQty = metric('plantedQty', change.plantedQty, row.targetQty || Number.MAX_SAFE_INTEGER);
  }
  if (change.soilPh !== undefined) {
    next.soilPh = change.soilPh == null || change.soilPh === '' ? null : metric('soilPh', change.soilPh, 14);
    next.soilTestedAt = stamp;
  }
  if (change.photos !== undefined) next.photos = photoEvidence(change.photos, stamp, username);
  return next;
}

// Field and picking counters share status. Only change the final planting count.
function fieldSuffix(values) {
  return ' [Field: ' + stages.map((stage, i) => stage + ' ' + values[i]).join(', ') + ']';
}

function plantedStatus(crop, qty) {
  const values = counts(crop);
  const suffix = fieldSuffix(values);
  const status = crop.status || 'Planned';
  const prefix = status.endsWith(suffix) ? status.slice(0, -suffix.length) : status;
  values[values.length - 1] = qty;
  return prefix + fieldSuffix(values);
}

function cropChanges(tables, row, next) {
  if (next.plantedQty == null || next.plantedQty === row.plantedQty) return [];
  const crops = tables.Crop_Blocks ?? [];
  const selected = crops.filter(crop => row.cropIds.includes(crop.id));
  const unique = new Map(selected.map(crop => [crop.id, crop]));
  const changes = [...unique.values()].map(crop => ({
    id: crop.id, status: plantedStatus(crop, next.plantedQty)
  }));
  if (!row.sharedId) return changes;
  const counter = crops.find(crop => crop.id === row.sharedId);
  // Claim unattributed plants before increasing a shared field counter.
  const delta = next.plantedQty - row.plantedQty;
  const attributed = Math.min(row.sharedUnallocatedQty, Math.max(0, delta));
  const qty = row.sharedPlantedQty + delta - attributed;
  if (qty < 0) throw Error('Reconcile the shared planted count before saving.');
  if (counter.quantity != null && qty > counter.quantity) throw Error('Shared block exceeds its plan.');
  changes.push({ id: counter.id, status: plantedStatus(counter, qty) });
  return changes;
}

function packed(row, previous, shipment, username, tables) {
  requireCapability(username, 'manage_storefront', tables);
  const order = tables.Store_Orders?.find(entry => entry.id === shipment.id);
  if (!order || !/^(paid|open|to_pack)$/i.test(order.status) || row.category === 'WOODSHOP') throw Error('Check the open order.');
  const units = metric('orderQty', order.quantity, row.readyMatchQty);
  if (!units || units !== shipment.units || farmKey(row) !== shipment.source) throw Error('Review the selected lot.');
  if (previous?.lastPackId === order.id) throw Error('Order already deducted. Check the shipment.');
  const { itemCode, blockCode, lotCode, matchPct, completedLock } = row;
  return { ...previous, itemCode, blockCode, lotCode, matchPct, completedLock, lastPackId: order.id,
    plantedQty: row.plantedQty - units, readyAfterPacking: row.readyMatchQty - units };
}

function notify(row) {
  const detail = { key: farmKey(row), row, cropIds: row.cropIds };
  globalThis.document?.dispatchEvent(new CustomEvent('cfo:row-patched', { detail, bubbles: true }));
}

// The data client applies each queued write to its immutable snapshot synchronously.
// Its existing retry queue owns all remote I/O, including offline saves.
export function publishFarmRowEvaluation(payload, state, dataClient) {
  const { username } = state;
  if (!accounts.some(user => user.username === username) || state.preview) throw Error('Sign in as a family member.');
  const tables = dataClient.getSnapshot?.() ?? state.tables ?? state;
  const key = payload.key ?? payload;
  const row = resolveCanonicalFarmRow(key, tables);
  if (!row) throw Error('Choose a unique farm row.');
  const records = evaluations(tables);
  const id = farmKey(row);
  const previous = records.get(id);
  const stamp = new Date().toISOString();
  const next = payload.shipment ? packed(row, previous, payload.shipment, username, tables)
    : revised(row, payload, previous, username, stamp, tables);
  records.set(id, next);
  const writes = evaluationWrites(records, tables);
  const delta = (next.plantedQty ?? row.plantedQty) - row.plantedQty;
  if (delta && (payload.plantedQty !== undefined || payload.shipment) && row.allocations.length
    && readPlantProgress(tables)[row.itemCode]?.zones) {
    writes.push(progressWrite(row, adjustPlants(row.allocations, 'planted', delta), tables));
  }
  const changes = payload.plantedQty === undefined && !payload.shipment ? [] : cropChanges(tables, row, next);
  if (changes.length > 200 || changes.some(crop => !/^[\w-]{1,128}$/.test(crop.id) || crop.status.length > 49000)) {
    throw Error('Invalid Sheets crop group.');
  }
  if (writes.length === 1) dataClient.upsertRow('App_Settings', writes[0]);
  else dataClient.batchUpsert('App_Settings', writes);
  if (changes.length === 1) dataClient.upsertRow('Crop_Blocks', changes[0]);
  if (changes.length > 1) dataClient.batchUpsert('Crop_Blocks', changes);
  const patched = resolveCanonicalFarmRow(row, dataClient.getSnapshot?.() ?? state);
  notify(patched);
  return patched;
}
