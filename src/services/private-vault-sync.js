import { isPrivateFamilyAccount } from '../core/boston-access.js';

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

async function save(cache, active, tab, rows) {
  const id = cacheId(active, tab);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await cacheKey(active.session_token);
  const params = { name: 'AES-GCM', iv, additionalData: encode(id) };
  const data = await crypto.subtle.encrypt(params, key, encode(JSON.stringify(rows)));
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
      await save(cache, before, tab, result.rows);
    } catch (error) {
      if (active() !== before) throw new Error('session_changed');
      return { rows: result.rows, offline: false, cacheError: error.name };
    }
    if (active() !== before) throw new Error('session_changed');
    return { rows: result.rows, offline: false };
  }

  async function write(tab, rows) {
    const before = active();
    cache.removeItem(cacheId(before, tab));
    return auth.request('private_vault_write', { tab, rows });
  }

  function attachment(action, data) {
    active();
    return auth.request(action, data);
  }

  return Object.freeze({
    read, write,
    upload: (module, mime, base64) => attachment('private_vault_upload_file', { module, mime, base64 }),
    download: (module, id) => attachment('private_vault_get_file', { module, id })
  });
}
