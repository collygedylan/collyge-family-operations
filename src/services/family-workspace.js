import { blueprint } from '../core/seed-blueprint-data.js';
import { familySession, watchFamily } from './family-session.js';

const progressKey = 'cfo_pickup_plant_progress_json_';
const queKey = 'cfo_que_items_json';
const sources = ['cfo_drive_rows', 'cfo_drive_varieties', 'cfo_workspace_rows', 'cfo_que_items'];

function task(row) {
  const details = row.details ?? {};
  const kind = details.kind === 'HOLD' ? 'HOLD' : 'REQUEST';
  const item = { ...details, id: row.id, kind, reason: details.reason ?? row.title };
  if (row.status === 'completed') item.completedAt ??= row.created_at;
  return item;
}

function settings(tables) {
  const rows = [];
  for (const { id, progress } of tables.cfo_drive_varieties ?? []) {
    if (!progress || !Object.keys(progress).length) continue;
    rows.push({ key: progressKey + id, value: JSON.stringify(progress) });
  }
  const items = (tables.cfo_que_items ?? []).map(task);
  rows.push({ key: queKey, value: JSON.stringify(items) });
  return rows;
}

function applyPatches(tables, patches, validate) {
  const indexes = new Map();
  for (const { tab, payload } of patches) {
    validate(tab, [payload]);
    const key = tab === 'App_Settings' ? 'key' : 'id';
    if (!indexes.has(tab)) indexes.set(tab, new Map(tables[tab].map(row => [row[key], row])));
    const index = indexes.get(tab);
    index.set(payload[key], { ...index.get(payload[key]), ...payload });
  }
  for (const [tab, rows] of indexes) tables[tab] = [...rows.values()];
}

export function workspaceTables(source, validate) {
  const tables = blueprint();
  applyPatches(tables, source.cfo_workspace_rows ?? [], validate);
  tables.App_Settings = [...tables.App_Settings, ...settings(source)];
  tables.Drive_Rows = source.cfo_drive_rows ?? [];
  return tables;
}

export function bindWorkspace(state, prepare, validate, notify) {
  let session, revision;
  watchFamily(undefined, () => {
    const next = familySession();
    if (!next) {
      if (session) globalThis.dispatchEvent(new Event('cfo-sign-out'));
      session = revision = undefined;
      return;
    }
    const { tables, identity, username, failure, lastSync } = next;
    const ready = sources.every(table => Array.isArray(tables[table]));
    const signature = JSON.stringify(sources.map(table => tables[table]));
    if (session !== next || signature !== revision) {
      state.tables = prepare(workspaceTables(tables, validate));
      revision = signature;
    }
    session = next;
    Object.assign(state, {
      username, permissions: identity.permissions, preview: false, syncing: !ready && !failure,
      online: Boolean(navigator.onLine && lastSync && !failure), lastSync, syncError: failure
    });
    notify();
  });
}

function queChanges(scope, row) {
  const saved = new Map(scope.tables.cfo_que_items.map(item => [item.id, task(item)]));
  const items = JSON.parse(row.value);
  const changed = items.filter(item => JSON.stringify(item) !== JSON.stringify(saved.get(item.id)));
  return changed.map(item => ({
    id: item.id, title: item.reason || item.notes || item.kind,
    status: item.completedAt ? 'completed' : 'pending', details: item
  }));
}

function varietyWrite(scope, row) {
  const id = row.key.slice(progressKey.length);
  if (!scope.tables.cfo_drive_varieties.some(item => item.id === id)) throw Error('Unknown variety.');
  return ['cfo_drive_varieties', [{ id, progress: JSON.parse(row.value) }], 'update'];
}

function patch(scope, tab, row) {
  const id = tab + ':' + (row.key ?? row.id);
  const previous = scope.tables.cfo_workspace_rows.find(item => item.id === id);
  return { id, tab, payload: { ...previous?.payload, ...row } };
}

function changes(scope, tab, rows) {
  const result = [];
  const patches = [];
  for (const row of rows) {
    if (tab === 'App_Settings' && row.key === queKey) {
      const items = queChanges(scope, row);
      if (items.length) result.push(['cfo_que_items', items]);
      continue;
    }
    if (tab === 'App_Settings' && row.key.startsWith(progressKey)) result.push(varietyWrite(scope, row));
    else patches.push(patch(scope, tab, row));
  }
  if (patches.length) result.push(['cfo_workspace_rows', patches]);
  return result;
}

export function saveWorkspace(scope, tab, rows, state) {
  if (state.syncing || !sources.every(name => scope.tables[name])) throw Error('Wait for the family records to load.');
  if (tab === 'Finance_Ledger') throw Error('Financial records require the encrypted vault.');
  for (const args of changes(scope, tab, rows)) {
    scope.sync.change(...args).catch(scope.reportFailure);
  }
  return state.tables[tab];
}
