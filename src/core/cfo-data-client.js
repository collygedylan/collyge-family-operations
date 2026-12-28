import { newId } from './uuid.js';
import { state } from './state.js';
import { sharedRead, invalidateReads, sessionDenied } from '../services/sheets-auth-client.js';
import { checkPermissions, expireLogin, requireWrite, credentials, forgetLogin, rememberLogin, savedLogin, validateEndpoint } from './family-auth.js';
import { blueprint, hydratePlan, sheetRow } from './seed-blueprint-data.js';

const namespace = 'collyge.data.v1.';
const subscribers = new Set();
const columns = {
  Zones: 'id name description photo_url',
  Crop_Blocks: 'id zone_id crop variety planted_on status photo_url',
  Irrigation_Zones: 'id zone_id name schedule notes photo_url',
  Schedule_Tasks: 'id title zone_id assigned_to due_on status notes photo_url',
  Containers_Supplies: 'id name quantity unit location photo_url',
  Woodshop_SKUs: 'id name description price published cost notes photo_url',
  Labor_Logs: 'id username task_id date hours notes photo_url',
  Finance_Ledger: 'id date category amount description photo_url',
  App_Settings: 'key value',
  Store_Orders: 'id sku_id customer quantity total status notes photo_url'
};
const photoFolders = {
  tax: 'Finance_Ledger', product: 'Woodshop_SKUs', field: 'Crop_Blocks',
  '01_Zone_Photos': 'Zones', '02_Crop_Block_Photos': 'Crop_Blocks', '03_Irrigation_Photos': 'Irrigation_Zones',
  '01_Task_Photos': 'Schedule_Tasks', '02_Container_Supply_Photos': 'Containers_Supplies',
  '03_Labor_Photos': 'Labor_Logs', '01_SKU_Photos': 'Woodshop_SKUs',
  '01_Receipts': 'Finance_Ledger', '01_Order_Photos': 'Store_Orders'
};

let scope;
let pending = [];
let flight;
let switching = false;
function requireValid(valid, code) {
  if (!valid) throw new Error(code);
}

export function subscribe(listener, includeStatus = false) {
  let tables = state.tables;
  let permissions = state.permissions;
  const update = () => {
    if (!includeStatus && tables === state.tables && permissions === state.permissions) return;
    tables = state.tables;
    permissions = state.permissions;
    listener();
  };
  subscribers.add(update);
  return () => subscribers.delete(update);
}
function notify() {
  state.pending = pending.length;
  for (const listener of subscribers) listener();
}

export function getSnapshot() {
  return state.tables;
}
function storageScope(login) {
  return namespace + (login.preview ? 'preview' : login.url + ':' + login.username);
}
function session() {
  const login = state.preview ? { preview: true } : savedLogin();
  requireValid(login && storageScope(login) === scope, 'sign_in');
  return login;
}
function remoteSession() {
  const login = session();
  requireValid(!login.preview, 'preview_only');
  return login;
}

async function decode(response) {
  if (!response.ok) throw Object.assign(Error('http_' + response.status), { code: response.status });
  const body = await response.json();
  if (body.ok !== true) throw Object.assign(Error(body.error || 'request_failed'), { code: Number(body.code) });
  return body;
}

async function post(login, action, payload = {}) {
  const { username, session_token, url } = login;
  const response = await fetch(url, {
    method: 'POST', cache: 'no-store', referrerPolicy: 'no-referrer', credentials: 'omit',
    redirect: 'follow',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ ...payload, action, username, session_token }),
    signal: AbortSignal.timeout(30000)
  });
  try {
    return await decode(response);
  } catch (error) {
    if (sessionDenied(error, action) && savedLogin()?.session_token === session_token) expireLogin();
    throw error;
  }
}

async function pull(login) {
  const { username, tables, permissions } = await post(login, 'bootstrap');
  requireValid(username === login.username && tables, 'invalid_snapshot');
  for (const tab of ['Family_Users', ...Object.keys(columns)]) {
    requireValid(Array.isArray(tables[tab]), 'invalid_snapshot');
  }
  if (!switching) {
    requireValid(savedLogin()?.session_token === login.session_token, 'session_changed');
    await checkPermissions(login, permissions);
    requireValid(savedLogin()?.session_token === login.session_token, 'session_changed');
  }
  return tables;
}
async function populate(login) {
  const tables = await pull(login);
  let changed = !tables.Family_Users.length || !tables.App_Settings.length;
  if (changed) await post(login, 'seed_if_empty');
  for (const [tab, records] of Object.entries(blueprint())) {
    if (tables[tab].length || !records.length || tab === 'Family_Users' || tab === 'App_Settings') continue;
    const rows = records.map(record => sheetRow(tab, record));
    await post(login, 'seed_if_empty', { tab, rows });
    changed = true;
  }
  return changed ? pull(login) : tables;
}
function keyFor(tab) {
  return tab === 'App_Settings' ? 'key' : 'id';
}
function validateRows(tab, rows) {
  requireValid(Object.hasOwn(columns, tab), 'invalid_tab');
  requireValid(Array.isArray(rows) && rows.length > 0 && rows.length <= 200, 'invalid_rows');
  const fields = columns[tab].split(' ');
  const seen = new Set();
  for (const row of rows) {
    requireValid(row && typeof row === 'object' && !Array.isArray(row), 'invalid_row');
    const key = row[keyFor(tab)];
    requireValid(typeof key === 'string' && /^[\w-]{1,128}$/.test(key) && !seen.has(key), 'invalid_key');
    seen.add(key);
    for (const [field, value] of Object.entries(row)) validateCell(fields, field, value);
  }
}

function validateCell(fields, field, value) {
  requireValid(fields.includes(field), 'invalid_field');
  if (Number.isFinite(value) || typeof value === 'boolean') return;
  requireValid(typeof value === 'string' && value.length <= 49000 && !/^\s*=/.test(value), 'invalid_value');
}
function merge(tables, { tab, rows }) {
  const key = keyFor(tab);
  const byKey = new Map(tables[tab].map(row => [row[key], row]));
  for (const row of rows) byKey.set(row[key], Object.freeze({ ...byKey.get(row[key]), ...row }));
  return Object.freeze({ ...tables, [tab]: Object.freeze([...byKey.values()]) });
}
function prepareTables(tables) {
  const result = hydratePlan(tables);
  for (const rows of Object.values(result)) {
    rows.forEach(Object.freeze);
    Object.freeze(rows);
  }
  return Object.freeze(result);
}

function restoreQueue(prefix) {
  const keys = [];
  for (let index = 0; index < localStorage.length; index++) {
    const key = localStorage.key(index);
    if (key?.startsWith(prefix + ':job:')) keys.push(key);
  }
  return keys.sort().map(key => {
    const job = JSON.parse(localStorage.getItem(key));
    requireValid(['upsert_row', 'batch_upsert'].includes(job.action), 'invalid_job');
    validateRows(job.tab, job.rows);
    return { ...job, key };
  });
}

let timer;
const dirty = new Map();
function drain() {
  clearTimeout(timer);
  timer = undefined;
  for (const [key, record] of dirty) {
    localStorage.setItem(key, JSON.stringify(record));
    dirty.delete(key);
  }
}
function persistSoon(key, record) {
  dirty.set(key, record);
  if (timer !== undefined) return;
  if (!globalThis.document) return drain();
  timer = setTimeout(commitLocal, 24);
}

function commitLocal() {
  try {
    drain();
    resumeQueue();
  } catch (error) {
    recordFailure(error);
  }
}

globalThis.addEventListener?.('pagehide', commitLocal);
globalThis.document?.addEventListener('visibilitychange', () => {
  if (document.hidden && dirty.size) commitLocal();
});
function persist(prefix, tables, lastSync) {
  localStorage.setItem(prefix + ':snapshot', JSON.stringify({ tables, lastSync }));
}
function activate(login, tables, lastSync, online) {
  drain();
  const prefix = storageScope(login);
  const jobs = restoreQueue(prefix);
  const snapshot = jobs.reduce(merge, prepareTables(tables));
  if (online) persist(prefix, snapshot, lastSync);
  rememberLogin(login);
  scope = prefix;
  pending = jobs;
  Object.assign(state, {
    username: login.username ?? null, preview: Boolean(login.preview),
    tables: snapshot, lastSync, online, syncError: null
  });
  notify();
}

export function restoreDevice() {
  requireValid(!flight, 'busy');
  drain();
  const login = savedLogin();
  if (!login) return;
  const raw = localStorage.getItem(storageScope(login) + ':snapshot');
  const cached = raw ? JSON.parse(raw) : null;
  requireValid(login.session_token, 'sign_in');
  const lastSync = cached?.lastSync ? new Date(cached.lastSync) : null;
  activate(login, cached?.tables ?? blueprint(), lastSync, false);
}

export function workOffline(url) {
  requireValid(!flight, 'busy');
  drain();
  const login = { preview: true, url: validateEndpoint(url) };
  const raw = localStorage.getItem(storageScope(login) + ':snapshot');
  activate(login, raw ? JSON.parse(raw).tables : blueprint(), null, false);
}

export function signOut() {
  requireValid(!flight, 'busy');
  drain();
  forgetLogin();
  scope = undefined;
  pending = [];
  Object.assign(state, { username: null, preview: false, tables: null, lastSync: null, online: false, syncError: null });
  notify();
}
function enqueue(tab, records, action) {
  requireValid(!switching, 'busy');
  if (state.workspace) requireWrite(state.workspace);
  const login = session();
  requireValid(Array.isArray(records), 'invalid_rows');
  const rows = records.map(record => sheetRow(tab, record));
  validateRows(tab, rows);
  const job = { tab, rows, action };
  const snapshot = merge(state.tables, job);
  if (login.preview) {
    persistSoon(scope + ':snapshot', { tables: snapshot, lastSync: null });
  } else {
    const stamp = Math.max(Date.now(), (pending.at(-1)?.stamp ?? 0) + 1);
    const key = scope + ':job:' + stamp + ':' + newId();
    invalidateReads(login);
    persistSoon(key, { ...job, stamp });
    pending.push({ ...job, key, stamp });
  }
  state.tables = snapshot;
  notify();
  if (!timer && !login.preview && !flight) queueMicrotask(resumeQueue);
  return snapshot[tab];
}

export function upsertRow(table, record) {
  return enqueue(table, [record], 'upsert_row');
}
export function batchUpsert(table, records) {
  return enqueue(table, records, 'batch_upsert');
}
async function sendJob(login, job) {
  const { action, tab, rows } = job;
  const data = action === 'upsert_row' ? { tab, row: rows[0] } : { tab, rows };
  const receipt = await post(login, action, data);
  requireValid(receipt.written === rows.length, 'incomplete_write');
}

async function reconcileInventory(login, remote) {
  if (state.permissions?.stockroom !== 'FULL_EDIT') return remote;
  const { inventorySeedRows, newerInventoryRows } = await import('../services/inventory-sync.js');
  const retained = newerInventoryRows(remote, state.tables);
  if (retained.length) remote = merge(remote, { tab: 'App_Settings', rows: retained });
  const rows = inventorySeedRows(pending.reduce(merge, remote), state.tables);
  if (!rows.length) return remote;
  requireValid(remoteSession().session_token === login.session_token, 'session_changed');
  requireWrite('stockroom');
  validateRows('App_Settings', rows);
  const job = { action: 'batch_upsert', tab: 'App_Settings', rows };
  await sendJob(login, job);
  return merge(remote, job);
}

async function flush(login, mode) {
  drain();
  const batch = pending.slice();
  if (batch.length && !state.online) await pull(login);
  if (batch.length) persist(scope, state.tables, state.lastSync);
  for (const job of batch) {
    await sendJob(login, job);
    localStorage.removeItem(job.key);
    pending.shift();
  }
  const refresh = mode === 'refresh' || (mode === 'connect' && batch.length);
  const tables = refresh ? prepareTables(await pull(login)) : state.tables;
  const next = mode === 'background' ? tables : pending.reduce(merge, await reconcileInventory(login, tables));
  const lastSync = new Date();
  const changed = next !== state.tables && JSON.stringify(next) !== JSON.stringify(state.tables);
  if (changed || !state.lastSync) persist(scope, next, lastSync);
  Object.assign(state, { tables: changed ? next : state.tables, lastSync, online: true });
}

async function run(login, mode) {
  if (mode === 'connect') {
    const tables = await populate(login);
    activate(login, tables, new Date(), true);
  }
  await flush(login, mode);
  return getSnapshot();
}

function recordFailure(error) {
  state.online = false;
  state.syncError = error.message;
  notify();
}

function startSync(login, mode) {
  switching = mode === 'connect';
  state.syncing = true;
  state.syncError = null;
  flight = run(login, mode).catch(error => {
    recordFailure(error);
    if (mode !== 'background') throw error;
    return getSnapshot();
  }).finally(() => {
    switching = false;
    state.syncing = false;
    flight = null;
    notify();
    if (pending.length && state.online) queueMicrotask(resumeQueue);
  });
  notify();
  return flight;
}

export async function signIn(input) {
  requireValid(!flight, 'busy');
  return startSync(credentials(input), 'connect');
}

export function revalidate() {
  if (flight) return flight;
  const login = remoteSession();
  if (pending.length) return syncNow();
  return sharedRead(login, 'bootstrap', () => syncNow().then(() => state.lastSync));
}
export async function syncNow() {
  return flight || startSync(remoteSession(), 'refresh');
}

export function resumeQueue() {
  if (flight || !pending.length || globalThis.navigator?.onLine === false) return;
  try {
    startSync(remoteSession(), 'background');
  } catch (error) {
    recordFailure(error);
  }
}

export async function uploadPhotoToDrive({ folderKey, fileName, base64, mimeType }) {
  const tab = Object.hasOwn(photoFolders, folderKey) ? photoFolders[folderKey] : folderKey;
  requireValid(Object.values(photoFolders).includes(tab), 'invalid_folder');
  requireValid(mimeType === 'image/jpeg' && typeof base64 === 'string', 'invalid_photo');
  if (state.workspace) requireWrite(state.workspace);
  return post(remoteSession(), 'upload_photo', { tab, fileName, base64, mimeType });
}

async function publicGet(action, sku) {
  const url = new URL(validateEndpoint(savedLogin()?.url));
  url.searchParams.set('action', action);
  if (sku) url.searchParams.set('sku', sku);
  return decode(await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(20000) }));
}

export function fetchPublicManual(sku) {
  return publicGet('public_manual', sku);
}
export function fetchPublicCatalog() {
  return publicGet('public_catalog');
}
