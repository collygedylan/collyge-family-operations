const ADMIN_SCHEMA = {
  CFO_AUTH_USERS: 'username display_name role salt password_hash must_reset_password generation',
  CFO_AUTH_SESSIONS: 'id username generation expires_at',
  CFO_AUTH_PASSKEYS: 'id username credential public_key rp label counter generation',
  CFO_USER_ACCESS: 'id subject module access'
};
const PRIVATE_MODULES = ['boston_tracker', 'personal_finance', 'user_role_access'];
const FARM_MODULES = [
  'drive_mode', 'av', 'que', 'smart_field', 'map_zones', 'schedule', 'inventory', 'stockroom',
  'woodshop', 'labor', 'finance', 'storefront', 'agronomy', 'ops_equipment', 'materials_bom',
  'holiday_decor', 'farm_photos', 'profit_mulch', 'farm_brain', 'comms', 'table_management',
  'kitchen', 'wall', 'flash'
];
const AUTH_TTL = 30 * 86400000;

function privateAction_(action) {
  return /^(?:auth_|private_|household_|boston_|personal_finance|user_role_access)/.test(action);
}

function grant_(condition) {
  require_(condition, 'FORBIDDEN');
}

function canonical_(username) {
  const name = String(username || '').trim().toLowerCase();
  return name === 'jeff_collyge' ? 'jef_collyge' : name;
}

function profile_(username) {
  const name = canonical_(username);
  grant_(MEMBERS.some(member => canonical_(member) === name));
  const display_name = name[0].toUpperCase() + name.split('_')[0].slice(1) + ' Collyge';
  const role = HOUSEHOLD_ALLOWED_USERS.includes(name) ? 'SUPER_ADMIN' : 'FAMILY_OPS';
  return { username: name, display_name, role };
}

function secureEqual_(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let difference = 0;
  for (let i = 0; i < a.length; i++) difference |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return difference === 0;
}

function keyed_(value) {
  const key = properties_().getProperty('CFO_AUTH_PEPPER');
  grant_(key);
  return web64_(Utilities.computeHmacSha256Signature(value, key, Utilities.Charset.UTF_8));
}

function randomToken_() {
  return keyed_(Utilities.getUuid() + ':' + Utilities.getUuid());
}

function passwordFields_(secret, reset) {
  const salt = randomToken_();
  const password_hash = passcodeHash_(salt + ':' + secret);
  return { salt, password_hash, must_reset_password: reset, generation: randomToken_() };
}

function adminRows_(db, sheet) {
  return readRows_(db, sheet, ADMIN_SCHEMA);
}

function adminSave_(db, sheet, rows) {
  return upsert_(db, sheet, rows, false, ADMIN_SCHEMA);
}

function initializeAccounts_(db) {
  const initial = properties_().getProperty('CFO_AUTH_INITIAL');
  require_(initial, 'provision_required');
  const existing = adminRows_(db, 'CFO_AUTH_USERS');
  const rows = [];
  for (const profile of MEMBERS.map(profile_)) {
    const record = existing.find(row => row.username === profile.username);
    if (record && record.must_reset_password !== true) continue;
    rows.push({ ...profile, ...passwordFields_(initial, true) });
  }
  if (rows.length) adminSave_(db, 'CFO_AUTH_USERS', rows);
  const sheet = db.getSheetByName('CFO_AUTH_USERS');
  const legacy = sheet.getRange(1, 8, sheet.getLastRow(), 1);
  if (legacy.getValues()[0][0] === 'activation_code') legacy.clearContent();
  SpreadsheetApp.flush();
  properties_().setProperty('CFO_AUTH_SCHEMA_V2', db.getId());
}

function bootstrapPrivate_() {
  const db = ensureAdmin_();
  initializeAccounts_(db);
  if (!adminRows_(db, 'CFO_USER_ACCESS').length) {
    const defaults = [profile_('dylan_collyge'), profile_('jef_collyge')].flatMap(user => {
      const subject = user.role;
      return Object.entries(accessFor_(user, [])).map(([module, access]) => ({
        id: subject + '_' + module, subject, module, access
      }));
    });
    adminSave_(db, 'CFO_USER_ACCESS', defaults);
  }
  try {
    ensurePrivateVault_();
  } catch (error) {
    if (error.message === 'sharing_unsafe') throw error;
    properties_().setProperty('CFO_VAULT_PENDING', '1');
  }
  return db;
}

// Only a deployment owner can install a provision digest. Never accept a client-selected first password without it.
function provision_({ proof, password, pepper }) {
  const props = properties_();
  const expected = props.getProperty('CFO_PROVISION_DIGEST') ||
    (typeof CFO_INSTALL_DIGEST === 'string' ? CFO_INSTALL_DIGEST : '');
  grant_(expected && typeof proof === 'string' && secureEqual_(passcodeHash_(proof), expected));
  grant_(!props.getProperty('CFO_PROVISIONED') && typeof password === 'string' && password.length >= 10);
  grant_(typeof pepper === 'string' && pepper.length >= 43);
  if (!props.getProperty('CFO_AUTH_PEPPER')) props.setProperty('CFO_AUTH_PEPPER', pepper);
  if (!props.getProperty('CFO_AUTH_INITIAL')) props.setProperty('CFO_AUTH_INITIAL', keyed_('password:' + password));
  const db = bootstrapPrivate_();
  const admin = authUser_(db, 'dylan_collyge');
  const session_token = randomToken_();
  props.setProperties({
    CFO_PROVISIONED: '1', CFO_SEED_TOKEN: passcodeHash_(session_token),
    CFO_SEED_UNTIL: String(Date.now() + 600000), CFO_SEED_GENERATION: admin.generation
  });
  props.deleteProperty('CFO_PROVISION_DIGEST');
  return { session_token, scope: 'private_vault_seed' };
}

function authUser_(db, input) {
  const { username, role } = profile_(input);
  const user = adminRows_(db, 'CFO_AUTH_USERS').find(row => row.username === username);
  grant_(user && user.role === role && user.generation);
  return user;
}

function accessFor_(user, rules) {
  const map = {};
  const admin = user.role === 'SUPER_ADMIN' && HOUSEHOLD_ALLOWED_USERS.includes(user.username);
  for (const module of [...FARM_MODULES, ...PRIVATE_MODULES]) {
    const value = subject => rules.find(rule => rule.subject === subject && rule.module === module)?.access;
    const access = value(user.username) ?? value(user.role) ?? 'FULL_EDIT';
    const allowed = admin || !PRIVATE_MODULES.includes(module);
    map[module] = allowed && ['FULL_EDIT', 'VIEW_ONLY'].includes(access) ? access : 'HIDDEN';
  }
  return map;
}

function permissions_(db, user) {
  return accessFor_(user, adminRows_(db, 'CFO_USER_ACCESS'));
}

function authorize_(db, user, module, write) {
  if (PRIVATE_MODULES.includes(module)) grant_(user.role === 'SUPER_ADMIN' && HOUSEHOLD_ALLOWED_USERS.includes(user.username));
  const access = permissions_(db, user)[module];
  grant_(access === 'FULL_EDIT' || (!write && access === 'VIEW_ONLY'));
}

function matrix_(db, user, body) {
  const read = body.action === 'user_role_access_read';
  authorize_(db, user, 'user_role_access', !read);
  if (read) return { rules: adminRows_(db, 'CFO_USER_ACCESS'), users: MEMBERS.map(profile_) };
  grant_(body.action === 'user_role_access_write');
  const { subject, module, access } = body;
  grant_(['SUPER_ADMIN', 'FAMILY_OPS', ...MEMBERS.map(canonical_)].includes(subject));
  grant_([...FARM_MODULES, ...PRIVATE_MODULES].includes(module));
  grant_(['FULL_EDIT', 'VIEW_ONLY', 'HIDDEN'].includes(access));
  const family = subject === 'FAMILY_OPS' || MEMBERS.map(canonical_).includes(subject) && !HOUSEHOLD_ALLOWED_USERS.includes(subject);
  grant_(!family || !PRIVATE_MODULES.includes(module) || access === 'HIDDEN');
  const row = { id: subject + '_' + module, subject, module, access };
  const rules = adminRows_(db, 'CFO_USER_ACCESS').filter(rule => rule.id !== row.id).concat(row);
  grant_(HOUSEHOLD_ALLOWED_USERS.some(name => accessFor_(profile_(name), rules).user_role_access === 'FULL_EDIT'));
  if (FARM_MODULES.includes(module)) properties_().setProperty('CFO_FARM_RULES', '1');
  return adminSave_(db, 'CFO_USER_ACCESS', [row]);
}

function farmModule_(tab, row) {
  if (tab === 'App_Settings') {
    const key = String(row?.key);
    if (key.startsWith('stockroom_')) return 'stockroom';
    if (key.startsWith('custom_map_')) return 'map_zones';
    if (key.startsWith('ops_equipment_')) return 'ops_equipment';
    if (/^cfo_(disease|quarterly)/.test(key)) return 'smart_field';
    return 'table_management';
  }
  const tables = {
    Zones: 'map_zones', Irrigation_Zones: 'map_zones', Crop_Blocks: 'drive_mode',
    Schedule_Tasks: 'schedule', Containers_Supplies: 'inventory', Woodshop_SKUs: 'woodshop',
    Labor_Logs: 'labor', Finance_Ledger: 'finance', Store_Orders: 'storefront'
  };
  return tables[tab] || 'table_management';
}

function checkFarmCommand_(body, permissions) {
  const { action, tab, rows, row } = body;
  if (['bootstrap', 'watchdog_health'].includes(action)) return;
  if (action.startsWith('comms_')) {
    const read = ['comms_poll', 'comms_fetch_audio'].includes(action);
    return grant_(permissions.comms === 'FULL_EDIT' || read && permissions.comms === 'VIEW_ONLY');
  }
  if (action === 'farm_brain_ask_gemini') return grant_(permissions.farm_brain !== 'HIDDEN');
  if (action === 'sync_drive_seed_photo') return grant_(permissions.farm_photos === 'FULL_EDIT');
  const changes = action === 'upsert_row' || !Array.isArray(rows) ? [row] : rows;
  for (const item of changes) grant_(permissions[farmModule_(tab, item)] === 'FULL_EDIT');
}

function farmAccess_(body) {
  const token = body.session_token;
  const login = token ? null : authenticate_(body);
  if (login && !properties_().getProperty('CFO_FARM_RULES')) return { username: login };
  const db = adminDb_();
  const user = token ? sessionUser_(db, token) : authUser_(db, login);
  const permissions = permissions_(db, user);
  checkFarmCommand_(body, permissions);
  const username = MEMBERS.find(name => canonical_(name) === user.username);
  return { username, permissions };
}

function farmSnapshot_(db, username, permissions) {
  const result = snapshot_(db, username);
  if (!permissions) return result;
  result.permissions = permissions;
  for (const [tab, rows] of Object.entries(result.tables)) {
    result.tables[tab] = rows.filter(row => permissions[farmModule_(tab, row)] !== 'HIDDEN');
  }
  return result;
}

function sessionKey_(token) {
  grant_(typeof token === 'string' && /^[\w-]{43}$/.test(token));
  return web64_(digest_(token));
}

function issueSession_(db, user) {
  const session_token = randomToken_();
  const { username, generation, must_reset_password } = user;
  const expires_at = Date.now() + (must_reset_password ? 600000 : AUTH_TTL);
  const id = sessionKey_(session_token);
  const sheet = db.getSheetByName('CFO_AUTH_SESSIONS');
  const stale = adminRows_(db, 'CFO_AUTH_SESSIONS').findIndex(row =>
    row.expires_at <= Date.now() || row.username === username && row.generation !== generation);
  if (stale >= 0) sheet.getRange(stale + 2, 1, 1, 4).setValues([[id, username, generation, expires_at]]);
  else adminSave_(db, 'CFO_AUTH_SESSIONS', [{ id, username, generation, expires_at }]);
  return { session_token, user: profile_(username), must_reset_password, expires_at, permissions: permissions_(db, user) };
}

function sessionUser_(db, token, allowReset = false) {
  const id = sessionKey_(token);
  const session = adminRows_(db, 'CFO_AUTH_SESSIONS').find(row => row.id === id);
  grant_(session && Number(session.expires_at) > Date.now());
  const user = authUser_(db, session.username);
  grant_(session.generation === user.generation && (allowReset || user.must_reset_password === false));
  if (!user.must_reset_password) adminSave_(db, 'CFO_AUTH_SESSIONS', [{ id, expires_at: Date.now() + AUTH_TTL }]);
  return user;
}

function throttle_(username) {
  const cache = CacheService.getScriptCache();
  const key = 'attempts:' + username;
  const count = Number(cache.get(key) || 0);
  require_(count < 8, 'try_later');
  cache.put(key, String(count + 1), 300);
  return () => cache.remove(key);
}

function login_(db, body) {
  const { username } = profile_(body.username);
  const success = throttle_(username);
  const user = authUser_(db, username);
  grant_(typeof body.password === 'string' && body.password.length <= 512);
  const secret = keyed_('password:' + body.password);
  grant_(secureEqual_(user.password_hash, passcodeHash_(user.salt + ':' + secret)));
  success();
  return issueSession_(db, user);
}

function changePassword_(db, user, body) {
  const reset = body.action === 'auth_admin_reset_password';
  const initial = properties_().getProperty('CFO_AUTH_INITIAL');
  require_(initial, 'provision_required');
  let secret = initial;
  if (reset) {
    authorize_(db, user, 'user_role_access', true);
    user = authUser_(db, body.target_username);
  } else {
    const next = body.new_password;
    require_(typeof next === 'string' && next.trim().length >= 8 && next.length <= 512, 'invalid_password');
    secret = keyed_('password:' + next);
    require_(secret !== initial && passcodeHash_(user.salt + ':' + secret) !== user.password_hash, 'invalid_password');
  }
  const fields = passwordFields_(secret, reset);
  const updated = { ...user, ...fields };
  const names = ADMIN_SCHEMA.CFO_AUTH_USERS.split(' ');
  const index = adminRows_(db, 'CFO_AUTH_USERS').findIndex(row => row.username === user.username);
  grant_(index >= 0);
  db.getSheetByName('CFO_AUTH_USERS').getRange(index + 2, 1, 1, names.length).setValues([names.map(name => updated[name])]);
  return reset ? { reset: true } : issueSession_(db, updated);
}

function privateCommand_(body) {
  const { action, session_token } = body;
  if (action === 'auth_bootstrap') return provision_(body);
  const login = action === 'auth_login' || action.startsWith('auth_passkey_login_');
  if (!login) sessionKey_(session_token);
  const db = adminDb_();
  if (action === 'auth_login') {
    if (properties_().getProperty('CFO_AUTH_SCHEMA_V2') !== db.getId()) initializeAccounts_(db);
    return login_(db, body);
  }
  if (action === 'private_vault_seed') return seedVault_(db, body);
  const user = login ? authUser_(db, body.username) : sessionUser_(db, session_token, action === 'auth_change_password');
  if (action.startsWith('auth_passkey_')) return passkey_(db, user, body);
  if (action === 'auth_change_password' || action === 'auth_admin_reset_password') return changePassword_(db, user, body);
  if (action.startsWith('user_role_access')) return matrix_(db, user, body);
  if (action.startsWith('household_')) {
    authorize_(db, user, 'personal_finance', !['household_status', 'household_bootstrap'].includes(action));
    return household_(user.username, { ...body, username: user.username });
  }
  return vaultCommand_(db, user, body);
}
