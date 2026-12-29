import test from 'node:test';
import { verifyFamilyBackend } from './family-backend-checks.mjs';
import assert from 'node:assert/strict';
import { createHash, createHmac, randomUUID, generateKeyPairSync, sign } from 'node:crypto';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { createSheetsAuthClient } from '../src/services/sheets-auth-client.js';
import { privateVaultSync } from '../src/services/private-vault-sync.js';

const bytes = input => Buffer.from(input);
const encoded = input => bytes(input).toString('base64url');
const sha = value => createHash('sha256').update(value).digest();
const owner = 'dylan_collyge';
const other = 'clarissa_collyge';
const family = 'jef_collyge';
const rp = 'collygedylan.github.io';
const utilities = {
  DigestAlgorithm: { SHA_256: 'sha256' }, Charset: { UTF_8: 'utf8' }, getUuid: randomUUID,
  computeDigest: (_, data) => [...sha(bytes(data))],
  computeHmacSha256Signature: (data, key) => [...createHmac('sha256', key).update(data).digest()],
  base64Encode: data => bytes(data).toString('base64'), base64EncodeWebSafe: encoded,
  base64DecodeWebSafe: data => [...Buffer.from(data, 'base64url')],
  base64Decode: data => [...Buffer.from(data, 'base64')],
  newBlob: (data, mime, name) => ({
    name, getDataAsString: () => bytes(data).toString(), getContentType: () => mime, getBytes: () => data
  })
};

function sheet() {
  const values = [];
  function getRange(row, col, height, width) {
    const start = row - 1;
    const setValues = rows => rows.forEach((cells, i) => {
      const line = values[start + i] ??= [];
      cells.forEach((cell, j) => { line[col - 1 + j] = cell; });
    });
    return {
      getValues: () => values.slice(start, start + height).map(line => line.slice(col - 1, col - 1 + width)),
      clearContent: () => setValues(Array.from({ length: height }, () => Array(width).fill(''))),
      setValues, setValue: cell => setValues([[cell]]), setNumberFormat() {},
      setBackground() { return this; }, setFontColor() { return this; }, setFontWeight() {}
    };
  }
  return { getRange, getLastRow: () => values.length, setFrozenRows() {}, deleteRow: n => values.splice(n - 1, 1) };
}

function cloud() {
  const files = new Map();
  function file(blob) {
    const id = randomUUID();
    const children = new Map();
    const entry = {
      getId: () => id, isTrashed: () => Boolean(entry.trashed), getOwner: () => true, getEditors: () => [], getViewers: () => [],
      getUrl: () => 'https://drive.google.com/open?id=' + id, setTrashed: value => { entry.trashed = value; },
      setSharing(access, permission) {
        assert.equal(permission, 'none');
        this.access = access;
      },
      getSharingAccess() { return this.access; },
      moveTo(parent) { this.parent = parent; },
      createFolder: () => file(), getBlob: () => blob,
      createFile(input) {
        const child = file(input);
        children.set(input.name, child);
        return child;
      },
      getFilesByName: name => ({ hasNext: () => children.has(name), next: () => children.get(name) })
    };
    files.set(id, entry);
    return entry;
  }
  function create() {
    const book = file();
    book.access = 'private';
    const tabs = new Map();
    return Object.assign(book, {
      getOwner: () => ({ getEmail: () => 'owner@example.invalid' }),
      getSheets: () => [...tabs.values()], getSheetByName: key => tabs.get(key),
      insertSheet: key => tabs.set(key, sheet()).get(key)
    });
  }
  const get = id => files.get(id);
  const DriveApp = { Access: { PRIVATE: 'private' }, Permission: { NONE: 'none' }, createFolder: file,
    getFolderById: get, getFileById: get };
  return { DriveApp, SpreadsheetApp: { create, openById: get, flush() {} } };
}

function server(driveDenied = false) {
  const props = new Map();
  const properties = {
    getProperty: key => props.get(key), setProperty: (key, value) => props.set(key, value),
    setProperties: object => Object.entries(object).forEach(([key, value]) => props.set(key, value)),
    deleteProperty: key => props.delete(key)
  };
  const cache = new Map();
  const context = vm.createContext({
    ...cloud(), Utilities: utilities, PropertiesService: { getScriptProperties: () => properties },
    ContentService: { MimeType: {}, createTextOutput: text => ({ setMimeType: () => JSON.parse(text) }) },
    CacheService: { getScriptCache: () => ({ get: k => cache.get(k), put: (k, v) => cache.set(k, v), remove: k => cache.delete(k) }) },
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) }
  });
  for (const name of ['Code', 'Auth', 'HouseholdAndComms', 'Passkeys', 'Vault', 'Family']) {
    const source = readFileSync(new URL('../apps-script/cfo-sheets-db/' + name + '.gs', import.meta.url), 'utf8');
    assert(source.trimEnd().split('\n').length < 400);
    vm.runInContext(source, context);
  }
  const post = (action, fields = {}) => context.doPost({ postData: { contents: JSON.stringify({ ...fields, action }) } });
  const password = randomUUID();
  const proof = randomUUID();
  props.set('CFO_PROVISION_DIGEST', sha(proof).toString('base64'));
  if (driveDenied) {
    context.DriveApp = {
      getFileById() { throw Error('Missing Drive scope'); },
      createFolder() { throw Error('Missing Drive scope'); }
    };
  }
  const seed = post('auth_bootstrap', { proof, password, pepper: encoded(sha(randomUUID())) });
  assert.equal(seed.ok, true);
  assert.equal(post('auth_bootstrap', { proof, password }).code, 403);
  const login = username => post('auth_login', { username, password });
  const user = name => context.authUser_(context.adminDb_(), name);
  function activate(username) {
    const { session_token } = login(username);
    const result = post('auth_change_password', { session_token, new_password: randomUUID() });
    assert.equal(result.ok, true);
    return result.session_token;
  }
  return { post, login, user, activate, props, context, seed, password };
}

test('family circles, recipes, private photos and hourly expiry', () => verifyFamilyBackend(server()));

test('existing workbook gains one pinned_docs tab and authenticated pins round trip', () => {
  const { context, props, post, activate } = server();
  const db = context.SpreadsheetApp.create();
  props.set('CFO_SPREADSHEET_ID', db.getId());
  for (const tab of vm.runInContext('Object.keys(SCHEMA)', context)) {
    if (tab !== 'pinned_docs') context.prepareSheet_(db, tab);
  }
  const before = db.getSheets().length;
  const session_token = activate(owner);
  const read = () => post('bootstrap', { session_token }).tables.pinned_docs;
  assert.equal(read().length, 0);
  const tab = 'pinned_docs';
  const row = { id: 'fixture-doc', title: 'Fixture', url: 'https://docs.google.com/document/d/fixture-doc/edit', hidden: false };
  assert.equal(post('upsert_row', { tab, row }).ok, false);
  assert.equal(post('upsert_row', { tab, row, session_token }).written, 1);
  assert.equal(read()[0].url, row.url);
  assert.equal(post('upsert_row', { tab, row: { ...row, hidden: true }, session_token }).written, 1);
  assert.equal(read()[0].hidden, true);
  assert.equal(db.getSheets().length, before + 1);
});

test('private bootstrap, salts, reset restrictions, revocation and 30-day expiry', () => {
  const { post, login, user, activate, context, props } = server();
  const users = [owner, other, family, 'karen_collyge', 'boston_collyge'].map(user);
  assert.equal(new Set(users.map(row => row.password_hash)).size, 5);
  assert.equal(new Set(users.map(row => row.salt)).size, 5);
  assert(users.every(row => row.must_reset_password));
  assert.notEqual(props.get('CFO_AUTH_BOOK'), props.get('CFO_PRIVATE_BOOK'));
  assert.equal(post('auth_login', { username: owner, password: randomUUID() }).code, 403);
  const { session_token } = login(owner);
  assert.equal(post('auth_change_password', { session_token, new_password: randomUUID().slice(0, 7) }).error, 'invalid_password');
  assert.equal(post('user_role_access_read', { session_token }).code, 403);
  const admin = activate(owner);
  const token = activate(other);
  assert.equal(login(owner).code, 403);
  assert.equal(post('auth_admin_reset_password', { session_token: admin, target_username: other }).reset, true);
  assert.equal(post('user_role_access_read', { session_token: token }).code, 403);
  assert.equal(login(other).must_reset_password, true);
  const id = context.sessionKey_(admin);
  const db = context.adminDb_();
  const row = context.adminRows_(db, 'CFO_AUTH_SESSIONS').find(item => item.id === id);
  assert(Math.abs(row.expires_at - Date.now() - 30 * 86400000) < 5000);
  context.adminSave_(db, 'CFO_AUTH_SESSIONS', [{ id, expires_at: 1 }]);
  assert.equal(post('user_role_access_read', { session_token: admin }).code, 403);
});

test('server authority, role defaults, user overrides and private table boundaries', () => {
  const { post, login, activate, context } = server();
  const tab = 'boston_time_logs';
  const session_token = activate(owner);
  const familyToken = activate(family);
  const read = token => post('private_vault_read', { session_token: token, tab, username: owner });
  assert.equal(login('karen_collyge').permissions.personal_finance, 'HIDDEN');
  assert.equal(login('boston_collyge').permissions.boston_tracker, 'HIDDEN');
  assert.deepEqual(read(), { ok: false, code: 403, error: 'FORBIDDEN' });
  assert.equal(read(familyToken).code, 403);
  assert.equal(post('household_status', { username: owner }).code, 403);
  assert.equal(post('auth_admin_reset_password', { session_token: familyToken, target_username: owner }).code, 403);
  assert.equal(context.doGet({ parameter: { action: 'private_vault_read' } }).code, 403);
  const set = (subject, access) => post('user_role_access_write', { session_token, module: 'boston_tracker', subject, access });
  assert.equal(set(family, 'FULL_EDIT').code, 403);
  const rows = [{ id: 'event', title: '=untrusted' }];
  const save = () => post('private_vault_write', { session_token, tab, rows });
  assert.equal(save().written, 1);
  assert.equal(set('SUPER_ADMIN', 'VIEW_ONLY').written, 1);
  assert.deepEqual(read(session_token).rows, rows);
  assert.equal(save().code, 403);
  assert.equal(set(owner, 'HIDDEN').written, 1);
  assert.equal(read(session_token).code, 403);
  assert.equal(post('private_vault_read', { session_token, tab: 'CFO_AUTH_USERS' }).code, 403);
  assert.equal(post('private_vault_read', { session_token, tab: 'personal_finance_ledger' }).ok, true);
});

test('owner provisioning imports the linked exchange once without granting general access', () => {
  const { post, activate, seed } = server();
  const rows = {
    session_token: seed.session_token,
    contacts: ['one', 'two', 'three', 'four'].map(id => ({ id })),
    messages: [{ id: 'exchange' }],
    incidents: [{ id: 'incident', linked_comm_id: 'exchange', event_date: '2026-12-27' }]
  };
  assert.equal(post('private_vault_seed', { ...rows, contacts: [] }).code, 403);
  assert.deepEqual(post('private_vault_seed', rows), { ok: true, contacts: 4, messages: 1, incidents: 1 });
  assert.equal(post('private_vault_seed', rows).code, 403);
  const session_token = activate(other);
  const read = tab => post('private_vault_read', { session_token, tab }).rows;
  assert.deepEqual(read('boston_contacts_config'), rows.contacts);
  assert.deepEqual(read('boston_comm_logs'), rows.messages);
  assert.deepEqual(read('boston_care_and_incidents'), rows.incidents);
});

test('farm writes respect role restrictions, overrides, and legacy spelling', () => {
  const { post, activate, context, props } = server();
  const admin = activate(owner);
  const session_token = activate('jeff_collyge');
  const set = (subject, access) => post('user_role_access_write', { session_token: admin, module: 'stockroom', subject, access });
  const body = { session_token, action: 'batch_upsert', tab: 'App_Settings', rows: [{ key: 'stockroom_1', value: 'data' }] };
  assert.equal(context.farmAccess_(body).username, 'jeff_collyge');
  assert.equal(set('FAMILY_OPS', 'VIEW_ONLY').written, 1);
  assert.equal(post(body.action, body).code, 403);
  const passcode = randomUUID();
  props.set(vm.runInContext('PASSCODE_KEY', context), 'sha256:' + sha(passcode).toString('base64'));
  const legacy = { ...body, session_token: undefined, username: 'jeff_collyge', passcode };
  assert.equal(post(body.action, legacy).code, 403);
  assert.equal(set(family, 'FULL_EDIT').written, 1);
  assert.equal(context.farmAccess_(legacy).permissions.stockroom, 'FULL_EDIT');
  assert.equal(context.farmAccess_(body).permissions.stockroom, 'FULL_EDIT');
});

test('owner-only Drive proxy, scoped seed, sharing drift and authenticated file retrieval', () => {
  const { post, activate, seed, props, context } = server();
  const session_token = activate(owner);
  const module = 'personal_finance';
  const base64 = bytes('%PDF-1.7\nexample\n%%EOF').toString('base64');
  const upload = post('private_vault_upload_file', { session_token, module, mime: 'application/pdf', base64 });
  assert.equal(upload.ok, true);
  assert(!JSON.stringify(upload).includes('https:'));
  assert.equal(post('private_vault_get_file', upload.file).code, 403);
  assert.equal(post('private_vault_get_file', { ...upload.file, session_token }).base64, base64);
  assert.equal(post('private_vault_get_file', { ...upload.file, session_token, module: 'boston_tracker' }).code, 403);
  assert.equal(post('private_vault_read', { session_token: seed.session_token, tab: 'boston_time_logs' }).code, 403);
  context.DriveApp.getFileById(props.get('CFO_PRIVATE_BOOK')).getEditors = () => ['extra'];
  assert.equal(post('private_vault_read', { session_token, tab: 'boston_time_logs' }).error, 'sharing_unsafe');
});

function registration(x, y, id) {
  const key = Buffer.concat([bytes([165, 1, 2, 3, 38, 32, 1, 33, 88, 32]), x, bytes([34, 88, 32]), y]);
  const data = Buffer.concat([sha(rp), bytes([69]), Buffer.alloc(20), bytes([0, id.length]), id, key]);
  return encoded(Buffer.concat([bytes([163]), bytes('cfmtdnonegattStmt'), bytes([160]), bytes('hauthData'), bytes([88, data.length]), data]));
}

function clientData(challenge, type, origin = 'https://' + rp) {
  return bytes(JSON.stringify({ type: 'webauthn.' + type, challenge, origin }));
}

test('ES256 passkey requires verified signature, correct origin, fresh challenge and user presence', () => {
  const { post, activate } = server();
  const session_token = activate(owner);
  const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const { x, y } = publicKey.export({ format: 'jwk' });
  const id = sha(randomUUID());
  const credential = { id: encoded(id), rawId: encoded(id), type: 'public-key' };
  const { options } = post('auth_passkey_register_options', { session_token });
  const attestationObject = registration(Buffer.from(x, 'base64url'), Buffer.from(y, 'base64url'), id);
  const response = { clientDataJSON: encoded(clientData(options.challenge, 'create')), attestationObject };
  const enrolled = post('auth_passkey_register_verify', { session_token, credential: { ...credential, response } });
  assert.equal(enrolled.ok, true);
  function assertion(origin, flags = 5) {
    const request = post('auth_passkey_login_options', { username: owner }).options;
    const client = clientData(request.challenge, 'get', origin);
    const data = Buffer.concat([sha(rp), bytes([flags, 0, 0, 0, 1])]);
    const signature = encoded(sign('sha256', Buffer.concat([data, sha(client)]), privateKey));
    return { signature, clientDataJSON: encoded(client), authenticatorData: encoded(data) };
  }
  const verify = response => post('auth_passkey_login_verify', { username: owner, credential: { ...credential, response } });
  assert.equal(verify(assertion('https://example.invalid')).code, 403);
  assert.equal(verify(assertion(undefined, 1)).code, 403);
  assert.equal(verify({ ...assertion(), signature: assertion().signature }).code, 403);
  const valid = assertion();
  assert.equal(verify(valid).user.username, owner);
  assert.equal(verify(valid).code, 403);
  assert.equal(verify(assertion()).code, 403);
});

test('single POST reads, encrypted offline fallback and no fallback on denial', async t => {
  const { post, login } = server();
  const storage = new Map();
  const auth = createSheetsAuthClient();
  const vault = privateVaultSync(auth, { setItem: (k, v) => storage.set(k, v), getItem: k => storage.get(k) });
  let mode = 'online';
  let calls = 0;
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    calls++;
    assert.equal(init.referrerPolicy, 'no-referrer');
    assert.equal(init.cache, 'no-store');
    assert(init.signal && init.method === 'POST');
    if (mode === 'offline') throw new TypeError('offline');
    if (mode === 'denied') return Response.json(post('private_vault_read'));
    if (calls === 1) return Response.json({ ...login(owner), must_reset_password: false });
    return Response.json({ ok: true, rows: [{ private: 'secret-marker' }] });
  });
  await auth.login(owner, randomUUID());
  const read = () => vault.read('boston_time_logs');
  const result = await read();
  assert(![...storage.values()][0].includes('secret-marker'));
  mode = 'offline';
  assert.deepEqual((await read()).rows, result.rows);
  mode = 'denied';
  await assert.rejects(read, /FORBIDDEN/);
  await assert.rejects(read, /session_expired/);
  assert.equal(calls, 4);
});

test('five first logins and an admin reset work with Sheets alone and eight-character passwords', async t => {
  const { post, props, password, context } = server(true);
  assert.equal(props.get('CFO_VAULT_PENDING'), '1');
  t.mock.method(globalThis, 'fetch', async (_, init) => {
    const { action, ...fields } = JSON.parse(init.body);
    if (action === 'auth_change_password') assert.deepEqual(Object.keys(fields).sort(), ['new_password', 'session_token']);
    return Response.json(post(action, fields));
  });
  const client = createSheetsAuthClient();
  for (const username of [other, family, 'karen_collyge', 'boston_collyge', owner]) {
    const first = await client.login(username, password);
    assert.equal(first.must_reset_password, true);
    await assert.rejects(client.changePassword(password), /invalid_password/);
    const next = randomUUID().slice(0, 8);
    const full = await client.changePassword(next);
    assert.equal(full.must_reset_password, false);
    assert.notEqual(full.session_token, first.session_token);
    assert.equal(post('auth_change_password', { session_token: first.session_token, new_password: randomUUID() }).code, 403);
    assert.equal((await client.login(username, next)).user.username, username);
  }
  assert.equal(client.session().permissions.stockroom, 'FULL_EDIT');
  assert.equal(client.session().permissions.boston_tracker, 'FULL_EDIT');
  assert.equal((await client.resetPassword(other)).reset, true);
  assert.equal((await client.login(other, password)).must_reset_password, true);
  assert.equal((await client.changePassword(randomUUID().slice(0, 8))).must_reset_password, false);
  const book = context.adminDb_();
  book.getEditors = () => [book.getOwner()];
  assert.equal(post('auth_login', { username: owner, password }).code, 403);
  book.getEditors = () => [{ getEmail: () => 'other@example.invalid' }];
  assert.equal(post('auth_login', { username: owner, password }).error, 'sharing_unsafe');
  book.getEditors = () => [];
  book.getViewers = () => ['extra'];
  assert.equal(post('auth_login', { username: owner, password }).error, 'sharing_unsafe');
});

test('migration clears obsolete codes, initializes only pending accounts and preserves a completed session', () => {
  const { activate, context, props, post, login, user } = server();
  const session_token = activate(other);
  const completed = user(other).password_hash;
  const db = context.adminDb_();
  const legacy = db.getSheetByName('CFO_AUTH_USERS').getRange(1, 8, 2, 1);
  legacy.setValues([['activation_code'], [randomUUID()]]);
  context.adminSave_(db, 'CFO_AUTH_USERS', [{ username: owner, password_hash: randomUUID() }]);
  props.delete('CFO_AUTH_SCHEMA_V2');
  const first = login(owner);
  assert.equal(first.must_reset_password, true);
  assert(legacy.getValues().every(row => !row[0]));
  assert.equal(user(other).password_hash, completed);
  assert.equal(post('user_role_access_read', { session_token }).ok, true);
  assert.equal(login(family).must_reset_password, true);
  assert.equal(post('auth_change_password', { session_token: first.session_token, new_password: randomUUID() }).ok, true);
});

test('old reset refusals and Google consent HTML cannot mint a local session', async t => {
  const { login } = server();
  const pending = login(owner);
  const client = createSheetsAuthClient();
  t.mock.method(globalThis, 'fetch', async () => new Response('<html>Consent</html>'));
  await assert.rejects(client.login(owner, randomUUID()), /auth_unavailable/);
  assert.throws(() => client.session(), /session_expired/);
  client.resume(pending);
  globalThis.fetch.mock.mockImplementation(async () => Response.json({ ok: false, code: 403, error: 'FORBIDDEN' }));
  await assert.rejects(client.changePassword(randomUUID()), /reset_unavailable/);
  assert.equal(client.session().must_reset_password, true);
});
