import { requireBostonUser } from './family-auth.js';
import { command, initialize } from './boston-commands.js';
import { reconcile } from './boston-events.js';
import { preview } from './boston-verizon.js';

function open() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('cfo-private-tracker', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('vault');
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve(request.result);
  });
}

async function transact(check, packet) {
  check();
  const db = await open();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction('vault', packet ? 'readwrite' : 'readonly');
      const store = tx.objectStore('vault');
      const read = store.get('case');
      tx.onabort = () => reject(tx.error ?? Error('Changed in another tab. Reopen the tracker.'));
      tx.oncomplete = () => resolve(packet ?? read.result);
      if (packet) read.onsuccess = () => write(check, read.result, packet, store, tx);
    });
  } finally {
    db.close();
  }
}

function write(check, previous, packet, store, tx) {
  if ((previous?.revision ?? 0) + 1 !== packet.revision) return tx.abort();
  check();
  store.put(packet, 'case');
}

const encode = value => new TextEncoder().encode(value);
const random = length => crypto.getRandomValues(new Uint8Array(length));

async function derive(secret, salt) {
  if (!crypto.subtle) throw Error('Use HTTPS or localhost for encrypted storage.');
  if (secret.length < 12) throw Error('Use at least 12 characters.');
  const material = await crypto.subtle.importKey('raw', encode(secret), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', iterations: 600000, salt },
    material, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

async function seal(data, key, salt, revision) {
  const iv = random(12);
  const body = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, encode(JSON.stringify(data)));
  return { salt, iv, body, revision };
}

async function unseal(packet, key) {
  try {
    const bytes = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: packet.iv }, key, packet.body);
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch (error) {
    throw Error('Could not unlock. Check the passphrase and backup.', { cause: error });
  }
}

function archive({ salt, iv, body }) {
  return new Blob([salt, iv, body], { type: 'application/octet-stream' });
}

async function restore(file) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  return { salt: bytes.slice(0, 16), iv: bytes.slice(16, 28), body: bytes.slice(28) };
}

function attachment(file) {
  if (!file?.size) return null;
  if (!/^(application\/pdf|image\/(jpeg|png|webp|gif))$/.test(file.type)) throw Error('Use a PDF, JPG, PNG, GIF or WebP.');
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

async function unlock(previous, form, actor) {
  const file = form.get('setup');
  const restored = !previous && file?.name.endsWith('.cfo') ? await restore(file) : null;
  const source = previous ?? restored;
  const salt = source?.salt ?? random(16);
  const secret = form.get('secret');
  if (!source && secret !== form.get('again')) throw Error('Passphrases do not match.');
  const key = await derive(secret, salt);
  if (source) return { key, salt, data: await unseal(source, key) };
  if (!file?.size) throw Error('Choose the private setup file.');
  const seed = JSON.parse(await file.text());
  return { key, salt, data: initialize(seed, actor, new Date().toISOString()) };
}

export function localMirror() {
  return location.protocol === 'http:' && location.hostname === '127.0.0.1'
    && document.querySelector('meta[name=inventory-api]') && new URLSearchParams(location.search).has('boston-local');
}

async function mirror(actor, packet, signal) {
  if (!localMirror()) return '';
  try {
    const response = await fetch('/api/boston/backup', {
      method: 'POST', redirect: 'error', signal: AbortSignal.any([signal, AbortSignal.timeout(30000)]),
      headers: { 'X-Tracker-Actor': actor }, body: archive(packet)
    });
    if (!response.ok) throw Error('HTTP ' + response.status);
    return 'Encrypted local backup saved.';
  } catch (error) {
    return 'Saved in browser. Local backup failed (' + error.message + '). Download an encrypted backup.';
  }
}

export async function trackerStore(viewer, signal) {
  const check = () => {
    signal.throwIfAborted();
    return requireBostonUser(viewer);
  };
  let packet = await transact(check);
  let session;
  let notice;
  async function commit(data, key, salt) {
    const next = await seal(data, key, salt, (packet?.revision ?? 0) + 1);
    packet = await transact(check, next);
    check();
    session = { key, salt, data };
    notice = await mirror(check(), packet, signal);
  }
  signal.addEventListener('abort', () => { session = null; }, { once: true });
  return {
    existing: Boolean(packet),
    notice: () => notice,
    async unlock(form) {
      const result = await unlock(packet, form, check());
      check();
      if (!packet) await commit(result.data, result.key, result.salt);
      else session = result;
    },
    read() {
      check();
      const { data } = session;
      return { ...data, messages: reconcile(data.messages, data.orders, Date.now()) };
    },
    async preview(form) {
      check();
      const file = form.get('bill');
      const text = file?.size ? await file.text() : form.get('table');
      if (!text.trim()) throw Error('Select a statement or paste its text.');
      const { contacts, messages } = session.data;
      return preview(text, form.get('line'), contacts, messages, check());
    },
    async save(action, form, rows) {
      check();
      const { data, key, salt } = session;
      const input = form.get('file');
      const file = await attachment(input);
      const ctx = { actor: check(), now: new Date().toISOString(), rows, file, name: input?.name || null };
      await commit(command(data, action, form, ctx), key, salt);
    },
    backup() {
      check();
      return archive(packet);
    }
  };
}
