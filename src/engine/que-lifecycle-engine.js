import * as cfoDataClient from '../core/cfo-data-client.js';
import { accounts, requireCapability } from '../core/family-auth.js';
import { blockCodeOf, ownerResolver, readFarmSetting } from '../core/block-owner-resolver.js';
import { evaluations, farmKey, listCanonicalFarmRows, resolveCanonicalFarmRow } from './canonical-farm-row.js';
import { parReport, today } from './inventory-par-engine.js';

const setting = 'cfo_que_items_json';
const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const colors = ['#D97706', '#7C3AED', '#DC2626', '#16A34A', '#2563EB', '#64748B', '#D97706'];
const open = item => !item.completedAt;

export function planPill(date) {
  const time = new Date(date + 'T00:00:00Z');
  if (!Number.isFinite(+time) || time.toISOString().slice(0, 10) !== date) throw Error('Choose a valid Plan Start.');
  const index = time.getUTCDay();
  return { color: colors[index], label: days[index] + ' · ' + date.slice(5).replace('-', '/') };
}

function records(tables) {
  const items = readFarmSetting(tables, setting, []);
  if (!Array.isArray(items) || items.some(item => !item?.id || !['REQUEST', 'HOLD'].includes(item.kind))) {
    throw Error('Invalid Que records. Review App Settings.');
  }
  return items;
}

function save(items, state) {
  if (state.preview || !accounts.some(a => a.username === state.username)) throw Error('Sign in to manage Que.');
  const value = JSON.stringify(items);
  if (value.length > 49000) throw Error('Que is full. Archive completed history in Sheets first.');
  cfoDataClient.upsertRow('App_Settings', { key: setting, value });
}

function indexRows(tables) {
  const rows = listCanonicalFarmRows(tables);
  const byBlock = new Map();
  const candidates = new Map();
  for (const row of rows) {
    if (!byBlock.has(row.blockCode)) byBlock.set(row.blockCode, new Map());
    byBlock.get(row.blockCode).set(farmKey(row), row);
    const group = product(row);
    if (!candidates.has(group)) candidates.set(group, new Map());
    const blocks = candidates.get(group);
    const previous = blocks.get(row.blockCode);
    if (!previous || previous.readyMatchQty < row.readyMatchQty) blocks.set(row.blockCode, row);
  }
  // At most one of the two best distinct blocks can be the current source.
  const leaders = new Map();
  for (const [group, blocks] of candidates) {
    const ranked = [...blocks.values()].sort((a, b) => b.readyMatchQty - a.readyMatchQty);
    leaders.set(group, ranked.slice(0, 2));
  }
  return { rows, byBlock, leaders };
}

function findRow(index, source) {
  const block = source?.split('|')[1];
  return index.byBlock.get(block)?.get(source);
}

function product(row) {
  return row.category + ':' + (/^\d\d\.CT-/.test(row.blockCode) ? row.name : row.itemCode);
}

function equivalent(a, b) {
  return a.blockCode !== b.blockCode && product(a) === product(b) && b.readyMatchQty > a.readyMatchQty;
}

function conflict(task, forecasts) {
  const text = [task.title, task.status, task.notes].join(' ');
  const weather = /\b(freeze|frost|heat)\b/i.test(text);
  if (/shear/i.test(text) && (weather || forecasts.has(task.due_on))) return 'Freeze / shear conflict';
  if (weather && /hold|alert|warning/i.test(text)) return 'Weather hold';
  if (/urgent/i.test(text) && /stand/i.test(text) && /pull/i.test(text)) return 'Urgent stand pull';
}

function scheduleAlerts(tasks, index) {
  const active = tasks.filter(t => !/^(done|completed?|cancelled|closed)$/i.test(t.status));
  const forecasts = new Set(active.filter(t => t.due_on && /\b(freeze|frost)\b/i.test(t.title)).map(t => t.due_on));
  const alerts = [];
  for (const task of active) {
    const reason = conflict(task, forecasts);
    if (!reason) continue;
    const suffix = task.id.match(/_SHEAR_([A-Z]+\d+)$/)?.[1];
    const code = blockCodeOf(suffix ? 'CT-' + suffix : task.blockCode ?? task.zone_id);
    const group = index.byBlock.get(code);
    const source = group?.size === 1 ? group.keys().next().value : undefined;
    const planStart = /^\d{4}-\d\d-\d\d$/.test(task.due_on) ? task.due_on : today();
    const assigned = accounts.find(user => user.username === task.assigned_to)?.username;
    alerts.push({ trigger: 'task:' + task.id, reason, source, planStart, notes: task.title, assigned });
  }
  return alerts;
}

function alerts(tables, index, supplies) {
  const list = scheduleAlerts(tables.Schedule_Tasks ?? [], index);
  for (const row of index.rows) {
    if (!['HIGH_ADD_SULFUR', 'LOW_ADD_LIME'].includes(row.phStatus)) continue;
    const source = farmKey(row);
    list.push({ trigger: 'soil:' + source, source, reason: 'Soil pH out of range', notes: 'Reading ' + row.soilPh });
  }
  for (const supply of supplies.values()) {
    if (supply.status !== 'REORDER') continue;
    list.push({ trigger: 'stock:' + supply.id, reason: '🔴 REORDER NOW', supply: supply.id, notes: supply.name });
  }
  return list;
}

// A resolved condition stays acknowledged until we observe it clearing.
// An open tag survives a corrected reading, stock count or field evaluation.
function reconcile(items, signals) {
  const current = new Map(signals.map(signal => [signal.trigger, signal]));
  const result = items.map(item => {
    if (!item.trigger) return item;
    if (current.delete(item.trigger) || open(item)) return item;
    const copy = { ...item };
    delete copy.trigger;
    return copy;
  });
  for (const signal of current.values()) {
    result.push({ id: crypto.randomUUID(), kind: 'HOLD', planStart: today(), ...signal });
  }
  return result;
}

function decorate(item, context) {
  const { index, supplies, owner } = context;
  const row = findRow(index, item.source);
  const supply = supplies.get(item.supply);
  const fallback = owner(item.supply ?? '', item.supply ? '27.PROP' : '');
  const assigned = item.assigned || row?.ownerUsername || fallback.ownerUsername;
  const choices = row && open(item) && !item.receipt ? index.leaders.get(product(row)) : [];
  const replacement = choices.find(other => equivalent(row, other));
  return { ...item, row, supply, assigned, replacement };
}

function snapshot(tables) {
  const index = indexRows(tables);
  const supplies = new Map(parReport(tables).items.map(item => [item.id, item]));
  const saved = records(tables);
  const items = reconcile(saved, alerts(tables, index, supplies));
  return { index, supplies, owner: ownerResolver(tables), items, saved };
}

export function openQueCount(tables) {
  return snapshot(tables).items.filter(open).length;
}

function applyConfirmedRequestCompletionReceipt(item, locks) {
  if (item.kind !== 'REQUEST' || !item.receipt || !open(item)) return item;
  const lock = locks.get(item.source)?.completedLock;
  if (!lock || lock.lockedAt !== item.receipt.time || lock.lockedBy !== item.receipt.user) {
    const copy = { ...item };
    delete copy.receipt;
    return copy;
  }
  const { receipt, ...rest } = item;
  return { ...rest, completedAt: receipt.time, completedBy: receipt.user };
}

export function refreshQue(state) {
  const tables = cfoDataClient.getSnapshot();
  if (!tables) throw Error('Sign in to open Que.');
  const context = snapshot(tables);
  const confirmed = state.online && !state.syncing && !state.pending && !state.syncError;
  const locks = confirmed ? evaluations(tables) : null;
  const items = locks ? context.items.map(item => applyConfirmedRequestCompletionReceipt(item, locks)) : context.items;
  if (!state.preview && !state.syncing && JSON.stringify(items) !== JSON.stringify(context.saved)) save(items, state);
  const visible = state.syncing ? context.saved : items;
  const cards = visible.map(item => decorate(item, context));
  const users = tables.Family_Users?.length ? tables.Family_Users : accounts;
  return { cards, users, rows: context.index.rows };
}

export function createQueItem(input, state) {
  requireCapability(state.username, 'create_request');
  const tables = cfoDataClient.getSnapshot();
  const { kind, source, reason, requester = state.username, planStart = today(), assigned } = input;
  planPill(planStart);
  const row = resolveCanonicalFarmRow(source, tables);
  if (!row || farmKey(row) !== source || !['REQUEST', 'HOLD'].includes(kind)) throw Error('Select a valid item.');
  const members = new Set(accounts.map(a => a.username));
  if (!members.has(requester) || (assigned && !members.has(assigned))) throw Error('Choose a family member.');
  const qty = Number(input.request_qty ?? 1);
  if (!Number.isSafeInteger(qty) || qty < 1) throw Error('Enter a positive whole quantity.');
  const item = { id: crypto.randomUUID(), kind, source, reason, planStart, requester, assigned, request_qty: qty,
    desiredSpec: input.desiredSpec?.trim() || 'N/A', order: input.order?.trim() || 'N/A', notes: input.notes?.trim() };
  save([...records(tables), item], state);
  return item;
}

function revise(id, state, change) {
  const tables = cfoDataClient.getSnapshot();
  const items = records(tables);
  const item = items.find(entry => entry.id === id && open(entry));
  if (!item) throw Error('This item is no longer open.');
  const changes = change(item, tables);
  if (!changes) return;
  save(items.map(entry => entry === item ? { ...entry, ...changes } : entry), state);
}

export function completeTag(id, state) {
  requireCapability(state.username, 'mark_done');
  revise(id, state, item => {
    if (item.kind !== 'HOLD') throw Error('Requests require MARK DONE in Item Detail.');
    return { completedAt: new Date().toISOString(), completedBy: state.username };
  });
}

export function replaceSource(id, source, state) {
  requireCapability(state.username, 'create_request');
  revise(id, state, (item, tables) => {
    const from = resolveCanonicalFarmRow(item.source, tables);
    const to = resolveCanonicalFarmRow(source, tables);
    if (item.receipt || !from || !to || !equivalent(from, to)) throw Error('Alternate is no longer available.');
    return { source: farmKey(to), original: item.original ?? item.source };
  });
}

// Called only by the explicit MARK DONE command. Its write follows the
// evaluation and crop writes in the authenticated client's durable FIFO.
export function recordQueDone(id, row, state) {
  requireCapability(state.username, 'mark_done');
  revise(id, state, (item, tables) => {
    if (item.kind === 'HOLD') return;
    const lock = evaluations(tables).get(item.source)?.completedLock;
    if (farmKey(row) !== item.source || !lock?.locked || lock.lockedBy !== state.username || lock.lockedAt !== row.completedLock.lockedAt) {
      throw Error('Evaluation does not match this request.');
    }
    return { receipt: { time: lock.lockedAt, user: lock.lockedBy } };
  });
}
