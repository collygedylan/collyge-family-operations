import { accounts } from '../core/family-auth.js';
import { counts, stages } from '../views/property-plan-svg.js';
import { evaluationKey, evaluations, farmKey, resolveCanonicalFarmRow } from './canonical-farm-row.js';

function completion(row, change, username, stamp) {
  const unlock = change.unlock === true || change.markDone === false;
  if (unlock && change.markDone === true) throw Error('Conflicting completion actions.');
  if (row.completedLock.locked) {
    if (!unlock) throw Error('Unlock the completed row first.');
    const allowed = [row.ownerUsername, 'dylan_collyge', 'clarissa_collyge'];
    if (!allowed.includes(username)) throw Error('Only the evaluator, Dylan or Clarissa can unlock this row.');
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

function photoEvidence(photos, stamp) {
  if (!Array.isArray(photos)) throw Error('Expected photo evidence.');
  return photos.map(photo => {
    const url = typeof photo === 'string' ? photo : photo.url ?? photo.driveUrl;
    const uploadedAt = photo.uploadedAt ?? stamp;
    if (typeof url !== 'string' || !/^https:\/\/\S+$/i.test(url) || !Number.isFinite(Date.parse(uploadedAt))) {
      throw Error('Invalid photo URL or date.');
    }
    return { url, uploadedAt };
  });
}

function revised(row, change, previous, username, stamp) {
  const { itemCode, blockCode, lotCode } = row;
  const completedLock = completion(row, change, username, stamp);
  const next = { ...previous, itemCode, blockCode, lotCode, completedLock, updatedAt: stamp, updatedBy: username };
  for (const name of ['spec', 'avNote']) {
    if (change[name] !== undefined) next[name] = String(change[name] ?? '');
  }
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
  if (change.photos !== undefined) next.photos = photoEvidence(change.photos, stamp);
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
  const next = revised(row, payload, records.get(id), username, new Date().toISOString());
  records.set(id, next);
  const value = JSON.stringify(Object.fromEntries(records));
  if (value.length > 49000) throw Error('Farm evaluations exceed the Sheets cell limit.');
  const changes = payload.plantedQty === undefined ? [] : cropChanges(tables, row, next);
  if (changes.length > 200 || changes.some(crop => !/^[\w-]{1,128}$/.test(crop.id) || crop.status.length > 49000)) {
    throw Error('Invalid Sheets crop group.');
  }
  dataClient.upsertRow('App_Settings', { key: evaluationKey, value });
  if (changes.length === 1) dataClient.upsertRow('Crop_Blocks', changes[0]);
  if (changes.length > 1) dataClient.batchUpsert('Crop_Blocks', changes);
  const patched = resolveCanonicalFarmRow(row, dataClient.getSnapshot?.() ?? state);
  notify(patched);
  return patched;
}
