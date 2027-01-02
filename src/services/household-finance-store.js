import { savedLegacyLogin } from '../core/family-auth.js';
import { resolveRoute } from '../core/module-registry.js';
import { privateVaultSync } from './private-vault-sync.js';
import { accountRows, familySession } from './family-session.js';

const context = 'Household_Finance:v1';
const encoder = new TextEncoder();
const random = size => crypto.getRandomValues(new Uint8Array(size));
const binary = text => Uint8Array.from(atob(text), char => char.charCodeAt(0));
const base64 = bytes => btoa(Array.from(bytes, byte => String.fromCharCode(byte)).join(''));

export function canOpen(username) {
  const family = familySession(username);
  if (family && !family.rights.vault) return false;
  return ['dylan_collyge', 'clarissa_collyge'].includes(username) && Boolean(resolveRoute('#private-finance', username));
}

export async function deriveVaultKey(passcode, salt = base64(random(16))) {
  if (typeof passcode !== 'string' || passcode.trim().length < 12) throw Error('Use at least 12 characters.');
  if (binary(salt).length !== 16) throw Error('Invalid vault salt.');
  const material = await crypto.subtle.importKey('raw', encoder.encode(passcode), 'PBKDF2', false, ['deriveKey']);
  const key = await crypto.subtle.deriveKey({
    name: 'PBKDF2', iterations: 600000, hash: 'SHA-256', salt: binary(salt)
  }, material, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  return { key, salt };
}

function cipher(iv, salt) {
  return { name: 'AES-GCM', iv: binary(iv), additionalData: encoder.encode(context + ':' + salt) };
}

export async function seal(plan, { key, salt }) {
  const iv = base64(random(12));
  const encrypted = await crypto.subtle.encrypt(cipher(iv, salt), key, encoder.encode(JSON.stringify(plan)));
  return JSON.stringify({ v: 1, salt, iv, data: base64(new Uint8Array(encrypted)) });
}

export async function unseal(record, credentials) {
  const { v, salt, iv, data } = JSON.parse(record);
  if (v !== 1 || salt !== credentials.salt || binary(iv).length !== 12) throw Error('Invalid vault record.');
  const plain = await crypto.subtle.decrypt(cipher(iv, salt), credentials.key, binary(data));
  return JSON.parse(new TextDecoder().decode(plain));
}

export function monthly(plan) {
  const share = plan.pooled ? plan.school : plan.split;
  const income = plan.average + share;
  const kept = plan.kept.reduce((sum, item) => sum + item.cost, 0);
  const available = income - kept - plan.living;
  const conservative = available - plan.fixed;
  const optimized = available - plan.slim;
  return { income, kept, conservative, optimized, share };
}

function lineAmount(plan, id, pay, share) {
  switch (id) {
    case 'pay':
    case 'last': return pay;
    case 'double': return pay + share;
    case 'cure': return Math.min(0, plan.weekly);
    case 'groceries': return -Math.round(plan.cap * 4.5);
    default: return -plan.bills[id];
  }
}

export function bridge(plan, pay = plan.pay) {
  const { share } = monthly(plan);
  let balance = plan.checking + plan.transfer;
  let received = Math.max(plan.checking, 0) + plan.transfer;
  let spent = Math.max(-plan.checking, 0);
  let posted = balance;
  let low = balance;
  const rows = plan.schedule.map(row => {
    const amount = lineAmount(plan, row.id, pay, share);
    balance += amount;
    received += Math.max(0, amount);
    spent += Math.max(0, -amount);
    if (row.done) posted += amount;
    if (row.id === 'pay' || row.beforePayday) low = row.id === 'pay' ? balance : Math.min(low, balance);
    return { ...row, amount, balance };
  });
  return { rows, balance, posted, received, spent, gap: Math.max(0, -low) };
}

export function allocation(plan, posted) {
  const { conservative, optimized } = monthly(plan);
  const free = plan.reduced ? optimized : conservative;
  const shortfall = Math.max(0, plan.floor - posted);
  const savings = Math.min(plan.emergency, Math.max(0, free - shortfall));
  const budget = shortfall ? 0 : Math.max(0, free - savings);
  return { shortfall, savings, budget, left: budget - plan.block - plan.flowers };
}

function required(value) {
  if (!value) throw new PlanInputError('Incomplete household seed. Paste all rows, including the notes.');
  return value;
}

function cents(input) {
  const number = String(input).trim().replace(/[$,]/g, '');
  if (!/^-?\d{1,8}(\.\d{1,2})?$/.test(number)) throw new PlanInputError('Invalid seed amount.');
  return Math.round(Number(number) * 100);
}

function seedRows(source) {
  const text = source.trim();
  if (text.startsWith('{')) return JSON.parse(text);
  const data = Object.create(null);
  for (const line of text.split(/\r?\n/).filter(row => row.trim())) {
    const [key, ...values] = line.split('|').map(part => part.trim());
    if (['balances', 'income', 'budget', 'notes'].includes(key)) data[key] = values;
    else (data[key] ??= []).push(values);
  }
  return data;
}

function scheduled(data) {
  const bills = {};
  const ids = new Set();
  const schedule = required(data.entry).map(([id, date, title, cost, detail = '']) => {
    required(/^[a-z]+$/.test(id) && !ids.has(id) && title && /^(Dec|Jan) \d\d$/.test(date));
    ids.add(id);
    if (!['pay', 'double', 'cure', 'last', 'groceries'].includes(id)) {
      bills[id] = cents(cost);
      required(bills[id] >= 0);
    }
    const beforePayday = !ids.has('double');
    return { id, date, title, detail, beforePayday, done: false };
  });
  required(schedule[0]?.id === 'pay' && ['double', 'last', 'cure', 'groceries'].every(id => ids.has(id)));
  return { schedule, bills };
}

function amounts(values, length) {
  required(values?.length === length);
  return values.map(cents);
}

export function importPlan(source) {
  const data = seedRows(source);
  const [checking, weekly, partner, floor] = amounts(data.balances, 4);
  const [pay, high, average, school, upper] = amounts(data.income, 5);
  const [fixed, slim, subscriptions, cap, living, emergency] = amounts(data.budget, 6);
  const kept = required(data.kept).map(([name, value]) => ({ name: required(name), cost: cents(value) }));
  const cuts = required(data.cut).map(([status, saving, title]) =>
    ({ title: required(title), done: status === 'done', saving: cents(saving) }));
  const settled = required(data.settled).flat().map(required);
  required(kept.length && cuts.length && settled.length && kept.every(item => item.cost >= 0));
  required([floor, pay, average, school, fixed, slim, subscriptions, cap, living, emergency].every(value => value >= 0));
  required(high >= pay && upper >= pay);
  return {
    ...scheduled(data), cuts, checking, weekly, partner, pay, high, school, upper, average, fixed, slim,
    cap, living, subscriptions, kept, floor, emergency, pooled: true, reduced: false, split: 0,
    transfer: 0, block: 0, flowers: 0, settled, notes: String(required(data.notes))
  };
}

const tab = 'Household_Finance';
const recordId = 'turnaround';
let unlocked;

export function lockVault() {
  unlocked = undefined;
}

if (typeof document !== 'undefined') {
  window.addEventListener('cfo-sign-out', lockVault);
  window.addEventListener('pagehide', lockVault);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) lockVault();
  });
}

async function readRecord(transport) {
  const { rows, offline, cacheError } = await transport.read(tab);
  if (!Array.isArray(rows) || rows.length > 1) throw Error('Unexpected household rows.');
  const row = rows[0];
  if (rows.length && (row?.id !== recordId || !row.payload)) throw Error('Unknown household record.');
  if (!row && offline) throw Error('Connect to verify the encrypted vault.');
  return { payload: row?.payload, offline, cacheError };
}

async function publish(transport, previous, payload, check) {
  const remote = await readRecord(transport);
  check();
  if (remote.offline) throw Error('Offline. Reconnect and try again.');
  if (remote.payload !== previous) throw Error('Another device changed the vault. Reload before saving.');
  const revision = previous ? JSON.parse(previous).iv : null;
  await transport.write(tab, [{ id: recordId, payload, previous: revision }]);
  check();
  const receipt = await readRecord(transport);
  check();
  if (receipt.offline || receipt.payload !== payload) throw Error('Save not confirmed. Reload the vault.');
  return receipt;
}

export class PlanInputError extends Error {}

function amount(field, value) {
  if (!/^-?\d{1,8}(\.\d{1,2})?$/.test(value)) {
    throw new PlanInputError('Enter a dollar amount with up to two decimals.');
  }
  const cents = Math.round(Number(value) * 100);
  if (['checking', 'weekly', 'partner'].includes(field)) return cents;
  if (!['transfer', 'split', 'block', 'flowers'].includes(field)) throw Error('Unknown field.');
  if (cents < 0) throw new PlanInputError('Enter a nonnegative amount.');
  return cents;
}

function editPlan(plan, field, value) {
  const next = structuredClone(plan);
  if (field.startsWith('schedule:') || field.startsWith('cuts:')) {
    const [list, index] = field.split(':');
    next[list][index].done = Boolean(value);
  } else if (field === 'notes') {
    next.notes = value.slice(0, 3000);
  } else if (field === 'pooled' || field === 'reduced') {
    next[field] = Boolean(value);
  } else {
    next[field] = amount(field, value);
  }
  if (next.split > next.school) throw new PlanInputError('Split exceeds monthly school pay.');
  if (next.transfer > Math.max(0, next.partner)) throw new PlanInputError('Bridge exceeds available checking.');
  return next;
}

const vaultFields = 'id,ciphertext_payload,iv,salt,kdf_iterations,format_version';

export function vaultEnvelope(payload) {
  const { v, data, iv, salt } = JSON.parse(payload);
  if (v !== 1 || binary(iv).length !== 12 || binary(salt).length !== 16 || binary(data).length <= 16) {
    throw Error('Invalid encrypted household record.');
  }
  return { id: recordId, ciphertext_payload: data, iv, salt, format_version: v, kdf_iterations: 600000 };
}

export function vaultPayload(row) {
  if (row.id !== recordId || row.format_version !== 1 || row.kdf_iterations !== 600000) {
    throw Error('Unsupported vault format.');
  }
  const payload = JSON.stringify({ v: row.format_version, salt: row.salt, iv: row.iv, data: row.ciphertext_payload });
  vaultEnvelope(payload);
  return payload;
}

function familyVault(scope) {
  function active() {
    if (familySession(scope.username) !== scope || !scope.rights.vault) {
      throw Object.assign(Error('Vault access changed.'), { code: 403 });
    }
    return scope;
  }
  async function authorize() {
    active();
    const { rights } = await accountRows(scope.client, scope.username);
    if (!rights.vault) throw Object.assign(Error('Vault access changed.'), { code: 403 });
    active();
  }
  async function write(name, [record]) {
    if (name !== tab || record.id !== recordId) throw Error('Unexpected household record.');
    await authorize();
    const target = scope.client.from('cfo_household_vault');
    const row = vaultEnvelope(record.payload);
    const mutation = record.previous
      ? target.update(row).eq('id', recordId).eq('iv', record.previous)
      : target.insert(row);
    const { data } = await mutation.select(vaultFields).single().throwOnError();
    active();
    if (vaultPayload(data) !== record.payload) throw Error('Encrypted write not confirmed.');
  }
  const read = () => readFamilyVault({ scope, active, authorize, write });
  return { active, read, write };
}

async function readFamilyVault({ scope, active, authorize, write }) {
  await authorize();
  const { data } = await scope.client.from('cfo_household_vault').select(vaultFields)
    .eq('id', recordId).maybeSingle().throwOnError();
  active();
  let payload = data && vaultPayload(data);
  if (!payload) {
    const rows = await localHousehold(scope.username);
    const cached = rows.find(row => row.id === recordId)?.payload;
    if (!cached) return { rows: [], offline: false };
    payload = vaultPayload(vaultEnvelope(cached));
    await write(tab, [{ id: recordId, payload }]);
  }
  active();
  return { rows: [{ id: recordId, payload }], offline: false };
}

async function localHousehold(username) {
  if (!sessionStorage.getItem(['cfo_private_v1', username, tab].join(':'))) return [];
  const prior = savedLegacyLogin();
  if (prior?.user.username !== username) throw Error('Verify the previous account to import this vault.');
  return privateVaultSync({ session: () => prior }).cached(tab);
}

function vaultTransport(username) {
  const scope = familySession(username);
  if (!scope?.rights.vault) throw Object.assign(Error('Connect your family account first.'), { code: 403 });
  return familyVault(scope);
}

export function createVault(ctx, transport = vaultTransport(ctx.state.username)) {
  const username = ctx.state.username;
  const session = transport.active();
  let record, plan, activeKey;
  function check() {
    ctx.signal.throwIfAborted();
    if (!canOpen(username) || ctx.state.username !== username || session.user.username !== username ||
        transport.active() !== session || (activeKey && activeKey !== unlocked)) {
      lockVault();
      throw Object.assign(Error('Household session ended.'), { code: 403 });
    }
  }
  async function load() {
    check();
    record = await readRecord(transport);
    check();
    const resume = unlocked?.session === session && unlocked.salt === JSON.parse(record.payload || '{}').salt;
    return { setup: !record.payload, resume, offline: record.offline };
  }
  async function save(next, key) {
    const payload = await seal(next, key);
    if (payload.length > 48000) throw new PlanInputError('This plan exceeds the encrypted record limit.');
    check();
    record = await publish(transport, record.payload, payload, check);
    return next;
  }
  async function open(passcode, source) {
    check();
    const salt = record.payload && JSON.parse(record.payload).salt;
    const key = passcode ? await deriveVaultKey(passcode, salt) : unlocked;
    if (!passcode && (!key || key.session !== session || !salt)) throw Error('Enter the household passcode.');
    plan = record.payload ? await unseal(record.payload, key) : await save(importPlan(source), key);
    check();
    activeKey = unlocked = { ...key, session };
    return plan;
  }
  async function edit(field, value) {
    check();
    if (!activeKey || record.offline) throw Error('Reconnect and unlock to make changes.');
    plan = await save(editPlan(plan, field, value), activeKey);
    return plan;
  }
  check();
  return { load, open, edit, check, cacheError: () => record.cacheError };
}
