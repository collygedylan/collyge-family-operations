import { isPrivateFamilyAccount } from '../core/boston-access.js';
import { sharedRead, invalidateReads } from './sheets-auth-client.js';

const encode = value => new TextEncoder().encode(value);

async function cacheKey(token) {
  const bytes = await crypto.subtle.digest('SHA-256', encode('cfo-vault:' + token));
  return crypto.subtle.importKey('raw', bytes, 'AES-GCM', false, ['encrypt', 'decrypt']);
}

function checkAccount(session) {
  if (session.must_reset_password || !isPrivateFamilyAccount(session.user.username) || session.user.role !== 'SUPER_ADMIN') {
    throw new Error('FORBIDDEN');
  }
}

function cacheId(session, tab) {
  return ['cfo_private_v1', session.user.username, tab].join(':');
}

async function save(cache, active, tab, rows, valid) {
  const id = cacheId(active, tab);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await cacheKey(active.session_token);
  const params = { name: 'AES-GCM', iv, additionalData: encode(id) };
  const data = await crypto.subtle.encrypt(params, key, encode(JSON.stringify(rows)));
  if (!valid()) return;
  cache.setItem(id, JSON.stringify({ iv: [...iv], bytes: [...new Uint8Array(data)], until: active.expires_at }));
}

async function restore(cache, active, tab) {
  const id = cacheId(active, tab);
  const record = JSON.parse(cache.getItem(id) || 'null');
  if (!record || record.until !== active.expires_at || record.until <= Date.now()) throw new Error('offline');
  const key = await cacheKey(active.session_token);
  const params = { name: 'AES-GCM', iv: Uint8Array.from(record.iv), additionalData: encode(id) };
  const data = await crypto.subtle.decrypt(params, key, Uint8Array.from(record.bytes));
  return JSON.parse(new TextDecoder().decode(data));
}

export function privateVaultSync(auth, cache = sessionStorage) {
  function active() {
    const current = auth.session();
    checkAccount(current);
    return current;
  }

  async function read(tab) {
    const before = active();
    return sharedRead(before, 'private_vault_read:' + tab, () => fetchTab(tab, before), 0);
  }

  async function fetchTab(tab, before) {
    const generation = revisions.get(before);
    let result;
    try {
      result = await auth.request('private_vault_read', { tab });
    } catch (error) {
      if (error.code !== 0 || active() !== before) throw error;
      const rows = await restore(cache, before, tab);
      if (active() !== before) throw new Error('session_changed');
      return { rows, offline: true };
    }
    if (active() !== before) throw new Error('session_changed');
    try {
      await save(cache, before, tab, result.rows, () => active() === before && revisions.get(before) === generation);
    } catch (error) {
      if (active() !== before) throw new Error('session_changed');
      return { rows: result.rows, offline: false, cacheError: error.name };
    }
    if (active() !== before) throw new Error('session_changed');
    return { rows: result.rows, offline: false };
  }

  async function write(tab, rows) {
    const before = active();
    invalidate(before, tab, cache);
    try {
      return await auth.request('private_vault_write', { tab, rows });
    } finally {
      invalidate(before, tab, cache);
    }
  }

  function attachment(action, data) {
    active();
    return auth.request(action, data);
  }

  return Object.freeze({
    read, write, active,
    cached: tab => restore(cache, active(), tab),
    upload: (module, mime, base64) => attachment('private_vault_upload_file', { module, mime, base64 }),
    download: (module, id) => attachment('private_vault_get_file', { module, id })
  });
}

const revisions = new WeakMap();
const snapshots = new WeakMap();
const mounted = new WeakSet();

function invalidate(session, tab, cache) {
  revisions.set(session, (revisions.get(session) ?? 0) + 1);
  invalidateReads(session);
  snapshots.delete(session);
  cache.removeItem(cacheId(session, tab));
}

async function readGroup(vault, tabs, check) {
  const data = {};
  let offline = false;
  const entries = Object.entries(tabs);
  for (let i = 0; i < entries.length; i += 2) {
    check();
    const batch = entries.slice(i, i + 2);
    const results = await Promise.all(batch.map(([, tab]) => vault.read(tab)));
    check();
    for (const [index, result] of results.entries()) {
      data[batch[index][0]] = result.rows;
      offline ||= result.offline;
    }
  }
  return { data, offline };
}

async function localGroup(vault, tabs) {
  const pairs = await Promise.all(Object.entries(tabs).map(async ([key, tab]) => [key, await vault.cached(tab)]));
  return { data: Object.fromEntries(pairs), offline: true };
}

function cachedGroup(groups, key, vault, tabs) {
  let entry = groups.get(key);
  if (!entry) {
    entry = { until: 0 };
    entry.local = localGroup(vault, tabs).catch(error => {
      if (error.message !== 'offline' && error.name !== 'OperationError' && !(error instanceof SyntaxError)) throw error;
      return null;
    });
    groups.set(key, entry);
  }
  return entry;
}

async function loadGroup(vault, tabs, check, entry) {
  const snapshot = await readGroup(vault, tabs, check);
  check();
  entry.local = Promise.resolve(snapshot);
  entry.until = snapshot.offline ? 0 : Date.now() + 20000;
  return snapshot;
}

async function openGroup(vault, tabs, signal, session, check) {
  const key = 'private_vault_read:' + JSON.stringify(tabs);
  if (!snapshots.has(session)) snapshots.set(session, new Map());
  const entry = cachedGroup(snapshots.get(session), key, vault, tabs);
  const explicit = mounted.has(signal);
  mounted.add(signal);
  const cached = await entry.local;
  signal.throwIfAborted();
  check();
  if (!explicit && cached && entry.until > Date.now()) return cached;
  const fresh = sharedRead(session, key, () => loadGroup(vault, tabs, check, entry), 0);
  if (explicit || !cached) return fresh;
  fresh.then(snapshot => {
    if (signal.aborted || snapshot.offline) return;
    if (cached.offline || JSON.stringify(snapshot.data) !== JSON.stringify(cached.data)) {
      mounted.delete(signal);
      signal.dispatchEvent(new Event('vault-ready'));
    }
  }).catch(error => {
    if (!signal.aborted) signal.dispatchEvent(new CustomEvent('vault-error', { detail: error.message }));
  });
  return cached;
}

export async function readVaultTables(vault, tabs, signal) {
  signal.throwIfAborted();
  const session = vault.active();
  const generation = revisions.get(session);
  const check = () => {
    if (vault.active() !== session || revisions.get(session) !== generation) throw Error('session_changed');
  };
  const result = await openGroup(vault, tabs, signal, session, check);
  signal.throwIfAborted();
  check();
  return { data: structuredClone(result.data), offline: result.offline };
}

export async function warmPrivateView(id, username) {
  const signal = new AbortController().signal;
  const factory = id === 'boston-tracker'
    ? (await import('../core/boston-storage.js')).trackerStore
    : (await import('../core/personal-finance.js')).financeStore;
  await factory(username, signal);
}

export async function uploadEvidence(vault, module, file) {
  if (!file?.size) return null;
  if (!['image/jpeg', 'image/png', 'application/pdf'].includes(file.type)) throw Error('Choose a PDF, JPG or PNG.');
  if (file.size > 5250000) throw Error('Choose a file under 5 MB.');
  const base64 = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result.split(',')[1]);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
  const result = await vault.upload(module, file.type, base64);
  return result.file.id;
}

export async function retrieveEvidence(vault, module, id) {
  const { file, base64 } = await vault.download(module, id);
  if (file.id !== id || file.module !== module || !['application/pdf', 'image/jpeg', 'image/png'].includes(file.mime)) {
    throw Error('Unsupported attachment.');
  }
  return new Blob([Uint8Array.from(atob(base64), char => char.charCodeAt(0))], { type: file.mime });
}
