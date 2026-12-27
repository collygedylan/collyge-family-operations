const INITIAL_PASSCODE_PLACEHOLDER = '__SET_IN_SCRIPT_PROPERTIES__';
const PASSCODE_KEY = 'CFO_FAMILY_PASSCODE';
const MEMBERS = ['dylan_collyge', 'clarissa_collyge', 'jeff_collyge', 'karen_collyge', 'boston_collyge'];
const ROOT = '00_COLLYGE_FAMILY_OPERATIONS', MANUALS = '02_Customer_Assembly_Manuals_PDF';
const TREE = { '01_Farm': ['01_Zone_Photos', '02_Crop_Block_Photos', '03_Irrigation_Photos'], '02_Operations': ['01_Task_Photos', '02_Container_Supply_Photos', '03_Labor_Photos'],
  '03_Woodshop': ['01_SKU_Photos', MANUALS, '03_Plans'], '04_Finance': ['01_Receipts', '02_Invoices', '03_Reports'], '05_Store': ['01_Order_Photos', '02_Fulfillment'],
  '06_Family': ['01_Family_Documents', '02_Backups'] };
const PHOTOS = { Zones: TREE['01_Farm'][0], Crop_Blocks: TREE['01_Farm'][1], Irrigation_Zones: TREE['01_Farm'][2], Schedule_Tasks: TREE['02_Operations'][0],
  Containers_Supplies: TREE['02_Operations'][1], Labor_Logs: TREE['02_Operations'][2], Woodshop_SKUs: TREE['03_Woodshop'][0], Finance_Ledger: TREE['04_Finance'][0],
  Store_Orders: TREE['05_Store'][0] };
const SCHEMA = { Family_Users: 'username display_name role', Zones: 'id name description photo_url', Crop_Blocks: 'id zone_id crop variety planted_on status photo_url',
  Irrigation_Zones: 'id zone_id name schedule notes photo_url', Schedule_Tasks: 'id title zone_id assigned_to due_on status notes photo_url',
  Containers_Supplies: 'id name quantity unit location photo_url', Woodshop_SKUs: 'id name description price published cost notes photo_url',
  Labor_Logs: 'id username task_id date hours notes photo_url', Finance_Ledger: 'id date category amount description photo_url', App_Settings: 'key value',
  Store_Orders: 'id sku_id customer quantity total status notes photo_url' };
const SEEDS = { Family_Users: MEMBERS.map(user => [user, user.split('_')[0].replace(/^./, c => c.toUpperCase()) + ' Collyge', 'family']),
  App_Settings: [['app_name', 'Collyge Family Operations'], ['time_zone', 'America/Chicago']] };
function require_(valid, code) {
  if (!valid) throw new Error(code);
}
const properties_ = () => PropertiesService.getScriptProperties();
const folders_ = () => JSON.parse(properties_().getProperty('CFO_FOLDER_IDS_JSON') || '{}');
function ensureFolder_(ids, name, parent) {
  if (ids[name]) return DriveApp.getFolderById(ids[name]);
  const folder = parent.createFolder(name);
  ids[name] = folder.getId();
  properties_().setProperty('CFO_FOLDER_IDS_JSON', JSON.stringify(ids));
  return folder;
}
function prepareDrive_() {
  const ids = folders_(), root = ensureFolder_(ids, ROOT, DriveApp);
  root.setSharing(DriveApp.Access.PRIVATE, DriveApp.Permission.NONE);
  for (const [name, children] of Object.entries(TREE)) {
    const parent = ensureFolder_(ids, name, root);
    for (const child of children) ensureFolder_(ids, child, parent);
  }
  DriveApp.getFolderById(ids[MANUALS]).setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  return root;
}
function database_() {
  const id = properties_().getProperty('CFO_SPREADSHEET_ID');
  require_(id, 'not_initialized');
  return SpreadsheetApp.openById(id);
}
function prepareDatabase_(root) {
  const props = properties_();
  if (!props.getProperty('CFO_SPREADSHEET_ID')) props.setProperty('CFO_SPREADSHEET_ID', SpreadsheetApp.create('COLLYGE_FAMILY_OPERATIONS_DB').getId());
  const db = database_();
  DriveApp.getFileById(db.getId()).moveTo(root).setSharing(DriveApp.Access.PRIVATE, DriveApp.Permission.NONE);
  const sheets = db.getSheets();
  if (sheets.length === 1 && !sheets[0].getLastRow()) sheets[0].setName('Family_Users');
  for (const name of Object.keys(SCHEMA)) prepareSheet_(db, name);
  return db;
}
const checkHeader_ = (sheet, fields) => require_(sheet.getRange(1, 1, 1, fields.length).getValues()[0].every((field, i) => field === fields[i]), 'schema_mismatch');
function prepareSheet_(db, name, schema = SCHEMA) {
  const sheet = db.getSheetByName(name) || db.insertSheet(name);
  if (schema === HOUSEHOLD && sheet.getLastRow()) return;
  const fields = schema[name].split(' '), header = sheet.getRange(1, 1, 1, fields.length);
  if (sheet.getLastRow()) checkHeader_(sheet, fields);
  else header.setValues([fields]);
  header.setBackground('#991b1b').setFontColor('#ffffff').setFontWeight('bold');
  sheet.getRange(schema === HOUSEHOLD ? 'A:R' : 'A:A').setNumberFormat('@');
  sheet.setFrozenRows(1);
  seed_(sheet, name);
}
function seed_(sheet, name) {
  const rows = SEEDS[name];
  if (!rows || sheet.getLastRow() !== 1) return 0;
  checkHeader_(sheet, SCHEMA[name].split(' '));
  sheet.getRange(2, 1, rows.length, rows[0].length).setValues(rows);
  return rows.length;
}
function setup_() {
  const root = prepareDrive_(), db = prepareDatabase_(root);
  SpreadsheetApp.flush();
  properties_().setProperty('CFO_SETUP_COMPLETE', '1');
  return { folderUrl: root.getUrl(), sheetUrl: db.getUrl() };
}
function locked_(command) {
  const lock = LockService.getScriptLock();
  require_(lock.tryLock(10000), 'busy');
  try {
    const result = command();
    SpreadsheetApp.flush();
    return result;
  } finally {
    lock.releaseLock();
  }
}
function bootstrapCollygeFamilySheetsAndDrive() {
  return locked_(setup_);
}
const digest_ = value => Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, value, Utilities.Charset.UTF_8);
const passcodeHash_ = passcode => Utilities.base64Encode(digest_(passcode));
function acceptsPasscode_(saved, passcode) {
  if (!saved) return passcodeHash_(passcode) === INITIAL_PASSCODE_PLACEHOLDER;
  if (saved.startsWith('sha256:')) return saved === 'sha256:' + passcodeHash_(passcode);
  return saved === passcode;
}
function rotatePasscode_(username, { newPasscode: next, passcode }) {
  require_(username === 'dylan_collyge', 'unauthorized');
  require_(typeof next === 'string' && next.length > 0 && next !== passcode, 'invalid_passcode');
  const digest = passcodeHash_(next);
  // All five usernames share a credential. Only allow the owner-staged replacement.
  require_(digest === INITIAL_PASSCODE_PLACEHOLDER, 'invalid_passcode');
  properties_().setProperty(PASSCODE_KEY, 'sha256:' + digest);
  return { rotated: true };
}
function authenticate_({ username: input, passcode }) {
  const username = String(input || '').trim().toLowerCase().replace(/^bpston_collyge$/, 'boston_collyge');
  const saved = properties_().getProperty(PASSCODE_KEY);
  require_(typeof passcode === 'string' && passcode.length > 0 && MEMBERS.includes(username), 'unauthorized');
  const attempts = CacheService.getScriptCache(), failures = Number(attempts.get('failed') || 0);
  require_(failures < 10, 'try_later');
  if (!acceptsPasscode_(saved, passcode)) {
    attempts.put('failed', String(failures + 1), 60);
    throw new Error('unauthorized');
  }
  if (!saved) properties_().setProperty(PASSCODE_KEY, 'sha256:' + passcodeHash_(passcode));
  attempts.remove('failed');
  return username;
}
function readRows_(db, name, schema = SCHEMA) {
  const sheet = db.getSheetByName(name), fields = schema[name].split(' ');
  checkHeader_(sheet, fields);
  const count = sheet.getLastRow() - 1;
  const values = count ? sheet.getRange(2, 1, count, fields.length).getValues() : [];
  return values.map(row => Object.fromEntries(fields.map((field, i) => [field, row[i]])));
}
const snapshot_ = (db, username, schema = SCHEMA) => ({ username, tables: Object.fromEntries(Object.keys(schema).map(name => [name, readRows_(db, name, schema)])) });
function validateCell_(value) {
  if (Number.isFinite(value) || typeof value === 'boolean') return;
  require_(typeof value === 'string' && value.length <= 49000, 'invalid_value');
  require_(!/^\s*=/.test(value), 'formula_rejected');
}
function validateRow_(row, fields) {
  require_(row && typeof row === 'object' && !Array.isArray(row), 'invalid_row');
  const key = row[fields[0]];
  require_(typeof key === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(key), 'invalid_key');
  for (const field of Object.keys(row)) {
    require_(fields.includes(field), 'invalid_field');
    validateCell_(row[field]);
  }
  return key;
}
function upsert_(db, name, rows, seedOnly, schema = SCHEMA) {
  require_(typeof name === 'string' && Object.keys(schema).includes(name), 'invalid_tab');
  require_(name !== 'Family_Users', 'fixed_members');
  require_(Array.isArray(rows) && rows.length > 0 && rows.length <= 200, 'invalid_rows');
  const fields = schema[name].split(' '), keys = rows.map(row => validateRow_(row, fields));
  require_(new Set(keys).size === keys.length, 'duplicate_key');
  const sheet = db.getSheetByName(name);
  checkHeader_(sheet, fields);
  const count = sheet.getLastRow() - 1;
  if (seedOnly && count) return { written: 0 };
  const ids = count ? sheet.getRange(2, 1, count, 1).getValues().flat().map(String) : [];
  const added = [];
  rows.forEach((row, index) => {
    const position = ids.indexOf(keys[index]);
    if (position < 0) added.push(fields.map(field => row[field] ?? ''));
    else patchRow_(sheet, position + 2, fields, row);
  });
  if (added.length) sheet.getRange(count + 2, 1, added.length, fields.length).setValues(added);
  return { written: rows.length };
}
function patchRow_(sheet, number, fields, row) {
  for (const field of Object.keys(row).filter(f => f !== fields[0])) sheet.getRange(number, fields.indexOf(field) + 1).setValue(row[field]);
}
const SEED_PHOTOS = { 'homestead-vision.jpg': '1h-iDPflrYkdVMAjkZUJ8mGv_2Va-_9KL', 'sunken-terrace.jpg': '1xZ8DmqZ-iktkJzHpZR7RqMw8nqgxSteO',
  'pool-hangout-render.jpg': '1xZ8DmqZ-iktkJzHpZR7RqMw8nqgxSteO', 'entrance-solar-gate.jpg': '1M4ookOOKloGknQnkBlxjgbr27ULxFSgq',
  'fence-solar-christmas.jpg': '1-YZnJepUOXYZo77ZK2W-ZT8vZkkkvjI9', 'farmhouse-front.jpg': '13ES-TvZwFj1i9R6ffjKtkUlKhFlGoLi5',
  'greenhouse-berries.jpg': '16TgQer-HincMQ2qpk2AebDDAlHCsnBLq', 'farm-driveway.jpg': '1CacUHdvJV3nC-VZqhqVDtoh80FBY2ab0',
  'north-wedge-trees.jpg': '1Q2PsoPFkbKzossvIAbrrBhMlIn9hs9LV', 'wood-shop.jpg': '1k-roUvI4KIonlKzZjdfoehZr62SDxCdk', 'orchard-southeast.jpg': '1gVIv7w-9zAQ1NAfOI6BZWknAmOoKc_Q3',
  'road-fence-headland.jpg': '1Vcg4U3wNEfXcFKSJ3X7YRKn1hSu_lFq-', 'homestead-blueprint.jpg': '1Xx1OTyWhURNalbKG8uapQNFiI14yeTgp',
  'google-earth-zones.jpg': '1yA3bQWtZZa9FSu1P6sDxd8sqJPXEzaiW' };
function seedPhoto_(username, { fileId, targetName }) {
  require_(username === 'dylan_collyge' && typeof targetName === 'string' && typeof fileId === 'string' && SEED_PHOTOS[targetName] === fileId, 'unauthorized');
  const blob = DriveApp.getFileById(fileId).getBlob(), bytes = blob.getBytes();
  require_(blob.getContentType() === 'image/jpeg' && bytes.length > 25600 && bytes[0] === -1 && bytes[1] === -40, 'invalid_photo');
  const root = DriveApp.getFolderById(folders_()[ROOT]), folders = root.getFoldersByName('Zones');
  const folder = folders.hasNext() ? folders.next() : root.createFolder('Zones');
  const matches = folder.getFilesByName(targetName), file = matches.hasNext() ? matches.next() : null;
  const base64 = Utilities.base64Encode(bytes);
  if (file && Utilities.base64Encode(file.getBlob().getBytes()) === base64) return { driveFileId: file.getId(), base64 };
  require_(!file || file.getId() !== fileId, 'source_changed');
  const copy = folder.createFile(blob.setName(targetName));
  if (file) file.setName(targetName + '.previous-' + Date.now());
  return { driveFileId: copy.getId(), base64 };
}
function upload_(body) {
  require_(typeof body.tab === 'string' && Object.keys(PHOTOS).includes(body.tab), 'invalid_tab');
  require_(typeof body.base64 === 'string' && body.base64.length <= 7000000, 'invalid_photo');
  const data = body.base64.replace(/^data:image\/jpeg;base64,/, '');
  require_(/^\/9j\/[a-zA-Z0-9+/]+={0,2}$/.test(data), 'invalid_photo');
  const bytes = Utilities.base64Decode(data);
  require_(bytes.length > 10 && bytes[bytes.length - 2] === -1 && bytes[bytes.length - 1] === -39, 'invalid_photo');
  const folder = DriveApp.getFolderById(folders_()[PHOTOS[body.tab]]);
  const file = folder.createFile(Utilities.newBlob(bytes, 'image/jpeg', Utilities.getUuid() + '.jpg'));
  return { fileId: file.getId(), photo_url: file.getUrl() };
}
function command_(body) {
  const username = authenticate_(body), { action, tab, row, rows } = body;
  if (action.startsWith('comms_') || action === 'watchdog_health') return comms_(username, body);
  if (action === 'rotate_passcode') return rotatePasscode_(username, body);
  if (action === 'bootstrap_setup') return setup_();
  if (action === 'sync_drive_seed_photo') return seedPhoto_(username, body);
  if (action === 'upload_photo') return upload_(body);
  if (action.startsWith('household_')) return household_(username, body);
  const db = database_();
  if (action === 'bootstrap') return snapshot_(db, username);
  if (action === 'seed_if_empty' && !tab) return { written: Object.keys(SEEDS).reduce((n, key) => n + seed_(db.getSheetByName(key), key), 0) };
  require_(['upsert_row', 'batch_upsert', 'seed_if_empty'].includes(action), 'invalid_action');
  return upsert_(db, tab, action === 'upsert_row' ? [row] : rows, action === 'seed_if_empty');
}
function manual_(sku) {
  const folder = DriveApp.getFolderById(folders_()[MANUALS]);
  if (!sku) return { url: folder.getUrl() };
  require_(/^[A-Za-z0-9_-]{1,128}$/.test(sku), 'invalid_key');
  const files = folder.getFilesByName(sku + '.pdf');
  require_(files.hasNext(), 'manual_missing');
  const file = files.next();
  require_(file.getMimeType() === MimeType.PDF, 'manual_missing');
  return { url: file.getUrl() };
}
function publicQuery_({ action, sku }) {
  if (action === 'health') return { ready: properties_().getProperty('CFO_SETUP_COMPLETE') === '1' };
  if (action === 'public_manual') return manual_(sku);
  require_(action === 'public_catalog', 'invalid_action');
  const published = readRows_(database_(), 'Woodshop_SKUs').filter(row => row.published === true);
  return { items: published.map(({ id, name, description, price }) => ({ id, name, description, price })) };
}
function respond_(run) {
  let result;
  try {
    result = { ok: true, ...run() };
  } catch (error) {
    const known = /^[a-z_]{1,32}$/.test(error.message);
    result = { ok: false, error: known ? error.message : 'request_failed' };
  }
  return ContentService.createTextOutput(JSON.stringify(result)).setMimeType(ContentService.MimeType.JSON);
}
function doGet(e = { parameter: { action: 'health' } }) {
  return respond_(() => publicQuery_(e.parameter));
}
function askGemini_(body) {
  locked_(() => authenticate_(body));
  const key = properties_().getProperty('CFO_GEMINI_API_KEY'), fallback = { ok: false, fallbackOffline: true };
  if (!key) return fallback;
  const { question, context, base64 } = body;
  require_(typeof question === 'string' && question.trim() && question.length <= 480, 'invalid_question');
  require_(typeof context === 'string' && context.length <= 4000, 'invalid_context');
  const text = question + '\nFarm facts\n' + context;
  require_(!/household|banking|passcode|api[_ ]key/i.test(text) && !text.includes(body.passcode), 'private_input');
  const parts = [{ text: 'Discuss farm operations only. Give concise observations, uncertainty and field checks.\n' + text }];
  if (base64) {
    require_(typeof base64 === 'string' && base64.length <= 3000000 && /^\/9j\/[A-Za-z0-9+/]+={0,2}$/.test(base64), 'invalid_photo');
    parts.push({ inlineData: { mimeType: 'image/jpeg', data: base64 } });
  }
  const response = UrlFetchApp.fetch('https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent', {
    method: 'post', contentType: 'application/json', headers: { 'x-goog-api-key': key }, followRedirects: false, muteHttpExceptions: true,
    payload: JSON.stringify({ contents: [{ parts }], generationConfig: { maxOutputTokens: 1200 } })
  });
  if (response.getResponseCode() !== 200) return fallback;
  const answer = JSON.parse(response.getContentText()).candidates?.[0]?.content?.parts?.filter(p => !p.thought).map(p => p.text).join('\n');
  return answer ? { answer } : fallback;
}
function doPost(e) {
  return respond_(() => {
    const body = JSON.parse(e.postData.contents);
    require_(typeof body?.action === 'string', 'invalid_request');
    if (body.action === 'farm_brain_ask_gemini') return askGemini_(body);
    return locked_(() => command_(body));
  });
}

const HOUSEHOLD_ALLOWED_USERS = ['dylan_collyge', 'clarissa_collyge'];
const PIN_KEY = 'CFO_HOUSEHOLD_VAULT_PIN_HASH';
const BANK_KEY = 'CFO_SIMPLEFIN_ACCESS_URL';
const HOUSEHOLD = {
  Household_Accounts: 'account_id label last4 owner linked_card monthly_fee min_safe_floor starting_balance base_monthly_payroll_in paydays_json live_balance available_balance balance_updated_at simplefin_account_id',
  Household_Bills: 'bill_id name category event_type due_day expected_amount tolerance_pct expected_account_last4 match_keywords autopay_method active paid_cycle_ym paid_status paid_by_last4 paid_amount paid_date matched_tx_id mismatch_note',
  Household_Transactions: 'tx_id account_last4 posted_date amount payee description pending source matched_bill_id envelope_bucket imported_at',
  Household_Transfers: 'transfer_id due_day from_last4 to_last4 amount label transfer_type completed_cycle_ym completed_tx_id',
  Household_Catchup: 'queue_id due_date biller amount account_last4 status required_action paid_by_last4 paid_date matched_tx_id'
};
function authorizeVault_({ username, vaultPin, passcode }) {
  require_(HOUSEHOLD_ALLOWED_USERS.includes(username), 'unauthorized');
  const props = properties_();
  const saved = props.getProperty(PIN_KEY);
  require_(saved && typeof vaultPin === 'string' && vaultPin && vaultPin !== passcode, 'vault_locked');
  require_(Date.now() >= Number(props.getProperty('CFO_PIN_RETRY')), 'try_later');
  if (saved.replace(/^sha256:/, '') !== passcodeHash_(vaultPin)) {
    props.setProperty('CFO_PIN_RETRY', String(Date.now() + 30000));
    throw new Error('vault_locked');
  }
}
function householdDb_() {
  const db = database_();
  const file = DriveApp.getFileById(db.getId());
  require_(file.getSharingAccess() === DriveApp.Access.PRIVATE && !file.getEditors().length && !file.getViewers().length, 'sharing_unsafe');
  for (const name of Object.keys(HOUSEHOLD)) prepareSheet_(db, name, HOUSEHOLD);
  return db;
}
function household_(username, body) {
  authorizeVault_(body);
  const { action, newVaultPin, tab, row, rows } = body;
  if (action === 'household_status') return { connected: Boolean(properties_().getProperty(BANK_KEY)) };
  if (action === 'household_set_pin') {
    require_(typeof newVaultPin === 'string' && /^\d{8,32}$/.test(newVaultPin) && newVaultPin !== body.passcode, 'invalid_pin');
    properties_().setProperty(PIN_KEY, 'sha256:' + passcodeHash_(newVaultPin));
    return { rotated: true };
  }
  if (action === 'household_connect_simplefin') return connectBank_(body.setupToken);
  require_(['household_sync_banks', 'household_bootstrap', 'household_upsert', 'household_batch_upsert'].includes(action), 'invalid_action');
  const db = householdDb_();
  if (action === 'household_sync_banks') return syncBanks_(db);
  if (action === 'household_bootstrap') return snapshot_(db, username, HOUSEHOLD);
  return upsert_(db, tab, action === 'household_upsert' ? [row] : rows, false, HOUSEHOLD);
}
function bridge_(url, options) {
  try {
    const result = UrlFetchApp.fetch(url, { ...options, followRedirects: false, muteHttpExceptions: true });
    require_(result.getResponseCode() === 200, 'simplefin_failed');
    const content = result.getContentText().trim();
    return options.method === 'get' ? JSON.parse(content) : content;
  } catch {
    throw new Error('simplefin_failed');
  }
}
function accessParts_(access) {
  const parts = /^https:\/\/([\w.%~-]+:[\w.%~-]+)@((?:beta-)?bridge\.simplefin\.org\/simplefin)\/?$/.exec(access);
  require_(parts, 'invalid_connection');
  return { Authorization: 'Basic ' + Utilities.base64Encode(decodeURIComponent(parts[1])), url: 'https://' + parts[2] };
}
function connectBank_(token) {
  require_(typeof token === 'string' && token.length <= 2048, 'invalid_token');
  const claim = Utilities.newBlob(Utilities.base64Decode(token)).getDataAsString();
  require_(/^https:\/\/(?:beta-)?bridge\.simplefin\.org\/simplefin\/claim\/[\w-]+$/.test(claim), 'invalid_token');
  const access = bridge_(claim, { method: 'post', payload: '' });
  accessParts_(access);
  properties_().setProperty(BANK_KEY, access);
  return { connected: true };
}
function bankFeed_() {
  const props = properties_();
  const { Authorization, url } = accessParts_(props.getProperty(BANK_KEY));
  require_(Date.now() >= Number(props.getProperty('CFO_BANK_RETRY')), 'try_later');
  props.setProperty('CFO_BANK_RETRY', String(Date.now() + 3600000));
  const start = Math.floor(Date.now() / 1000) - 30 * 86400;
  const data = bridge_(url + '/accounts?version=2&start-date=' + start, { method: 'get', headers: { Authorization } });
  require_(!data.errlist?.length && !data.errors?.length && Array.isArray(data.accounts), 'bank_feed_error');
  return data.accounts.sort((a, b) => a.id.localeCompare(b.id) || String(a.conn_id).localeCompare(b.conn_id));
}
function money_(value) {
  require_(typeof value === 'string' && /^-?\d+(\.\d+)?$/.test(value) && Number.isFinite(Number(value)), 'invalid_amount');
  return Number(value);
}
function bankAccount_({ account_id, last4, simplefin_account_id }, feed, transactions) {
  const suffix = a => String(a.extra?.mask || a.extra?.last4 || a.extra?.['account-number'] || a.name).match(/(\d{4})\D*$/)?.[1];
  const bank = feed.find(a => simplefin_account_id ? a.id === simplefin_account_id : suffix(a) === last4);
  require_(typeof bank?.id === 'string' && bank.id && bank.currency === 'USD', 'account_unmapped');
  require_(bank['balance-date'] > 0 && (!bank.transactions || Array.isArray(bank.transactions)), 'bank_feed_error');
  const imported_at = new Date().toISOString();
  for (const tx of bank.transactions || []) {
    require_(tx.id && tx.posted > 0 && !tx.pending, 'invalid_transaction');
    const id = Utilities.base64EncodeWebSafe(digest_(JSON.stringify([account_id, tx.id]))).replace(/=/g, '');
    transactions.set(id, {
      tx_id: id, account_last4: last4, posted_date: Utilities.formatDate(new Date(tx.posted * 1000), 'America/Chicago', 'yyyy-MM-dd'),
      amount: money_(tx.amount), payee: tx.payee || '', description: tx.description, pending: false, source: 'simplefin', imported_at
    });
  }
  return {
    account_id, simplefin_account_id: bank.id, live_balance: money_(bank.balance),
    available_balance: money_(bank['available-balance'] ?? bank.balance), balance_updated_at: new Date(bank['balance-date'] * 1000).toISOString()
  };
}
function syncBanks_(db) {
  const accounts = readRows_(db, 'Household_Accounts', HOUSEHOLD);
  require_(accounts.length === 3 && accounts.every(a => typeof a.last4 === 'string' && /^\d{4}$/.test(a.last4)), 'configure_accounts');
  require_(new Set(accounts.map(a => a.last4)).size === 3, 'duplicate_account');
  const feed = bankFeed_();
  // Choose one stable feed per configured account, even across joint logins.
  const transactions = new Map();
  const balances = accounts.map(a => bankAccount_(a, feed, transactions));
  require_(new Set(balances.map(a => a.simplefin_account_id)).size === 3, 'duplicate_account');
  // Preserve bill matches and envelope allocations on overlapping imports.
  for (const row of readRows_(db, 'Household_Transactions', HOUSEHOLD)) transactions.delete(row.tx_id);
  const rows = [...transactions.values()];
  for (let i = 0; i < rows.length; i += 200) upsert_(db, 'Household_Transactions', rows.slice(i, i + 200), false, HOUSEHOLD);
  upsert_(db, 'Household_Accounts', balances, false, HOUSEHOLD);
  return { accounts: balances.length, imported: rows.length };
}
function scheduledHouseholdBankSync() {
  return locked_(() => {
    require_(properties_().getProperty(PIN_KEY) && properties_().getProperty(BANK_KEY), 'vault_locked');
    return syncBanks_(householdDb_());
  });
}

const COMMS = {
  Farm_Comms_Messages: 'msg_id channel_id from_user to_user msg_type body_text block_ref audio_drive_id audio_inline_b64 mime_type duration_ms urgent created_at',
  Farm_Call_Signals: 'signal_id call_id from_user to_user call_mode signal_type sdp_or_ice_json created_at expires_at'
};
const CHANNELS = ['#all-family', '#field-ops', '#stand-orders'];
const AUDIO_DIR = 'Comms_Audio';

function commsSheet_(db, name) {
  const sheet = db.getSheetByName(name);
  if (sheet && sheet.getLastRow()) {
    checkHeader_(sheet, COMMS[name].split(' '));
    return sheet;
  }
  prepareSheet_(db, name, COMMS);
  return db.getSheetByName(name);
}

function audioFolder_() {
  const ids = folders_();
  require_(ids[ROOT], 'not_initialized');
  if (ids[AUDIO_DIR]) return DriveApp.getFolderById(ids[AUDIO_DIR]);
  return ensureFolder_(ids, AUDIO_DIR, DriveApp.getFolderById(ids[ROOT]));
}

function comms_(username, body) {
  const db = database_();
  const messages = commsSheet_(db, 'Farm_Comms_Messages');
  const signals = commsSheet_(db, 'Farm_Call_Signals');
  if (!folders_()[AUDIO_DIR]) audioFolder_();
  const now = new Date().toISOString();
  if (body.action === 'watchdog_health') {
    const folder = audioFolder_();
    require_(!folder.isTrashed() && folder.getName() === AUDIO_DIR, 'audio_unavailable');
    return { backendFingerprint: 'CFO-GAS-COMMS-V6', sheetsOk: true, driveOk: true, checkedAt: now };
  }
  if (body.action === 'comms_poll') return commsPoll_(username, body, messages, signals, now);
  if (body.action === 'comms_call_signal') return signal_(username, body, messages, signals, now);
  if (body.action === 'comms_fetch_audio') return fetchAudio_(username, body, messages);
  require_(['comms_send_message', 'comms_upload_ptt'].includes(body.action), 'invalid_action');
  return sendComms_(username, body, messages, now);
}

function commsRows_(sheet, start, count) {
  if (count < 1) return [];
  const fields = COMMS[sheet.getName()].split(' ');
  const values = sheet.getRange(start, 1, count, fields.length).getValues();
  return values.map(row => Object.fromEntries(fields.map((field, i) => [field, row[i]])));
}

function appendComms_(sheet, row) {
  const fields = COMMS[sheet.getName()].split(' ');
  const values = fields.map(field => row[field] ?? '');
  values.forEach(validateCell_);
  const index = sheet.getLastRow() + 1;
  if (index > sheet.getMaxRows()) sheet.insertRowsAfter(index - 1, 500);
  sheet.getRange(index, 1, 1, fields.length).setNumberFormat('@').setValues([values]);
  return row;
}

function presence_(user) {
  const cache = CacheService.getScriptCache();
  const keys = MEMBERS.map(member => 'comms:' + member);
  cache.put('comms:' + user, '1', 90);
  const active = cache.getAll(keys);
  return MEMBERS.filter((member, i) => active[keys[i]]);
}

function canReadMessage_(user, row) {
  if (row.to_user) return row.to_user === user || row.from_user === user;
  return CHANNELS.includes(row.channel_id);
}

function commsPoll_(user, body, messages, signals, now) {
  const since = body.since ? Date.parse(body.since) : 0;
  require_(Number.isFinite(since), 'invalid_cursor');
  const last = messages.getLastRow();
  const cursor = body.cursor ?? Math.max(1, last - 40);
  require_(Number.isSafeInteger(cursor) && cursor >= 1 && cursor <= last, 'invalid_cursor');
  const count = Math.min(64, last - cursor);
  const rows = commsRows_(messages, cursor + 1, count);
  const visible = rows.filter(row => canReadMessage_(user, row) && (body.cursor != null || Date.parse(row.created_at) > since));
  const incoming = signalDelta_(signals, user, since, Date.parse(now));
  return { serverTime: now, onlineUsers: presence_(user), messages: visible, incomingSignals: incoming,
    cursor: cursor + count, hasMore: cursor + count < last };
}

function signalDelta_(sheet, user, since, now) {
  const count = sheet.getLastRow() - 1;
  if (!count) return [];
  // Inspect only the two timestamp columns before reading potentially large SDP cells.
  const dates = sheet.getRange(2, 8, count, 2).getValues();
  let expired = 0;
  while (expired < count && Date.parse(dates[expired][1]) <= now) expired++;
  let start = expired;
  while (start < count && Date.parse(dates[start][0]) <= since) start++;
  const recent = commsRows_(sheet, start + 2, count - start);
  if (expired) sheet.deleteRows(2, expired);
  // A fresh tab must not ring again for an offer already answered or declined by this user.
  const handled = new Set();
  for (const row of recent) {
    if (row.from_user !== user || !['ANSWER', 'BUSY', 'HANGUP', 'MISSED'].includes(row.signal_type)) continue;
    handled.add(row.to_user + ':' + row.call_id);
  }
  return recent.filter(row => row.to_user === user &&
    (row.signal_type !== 'OFFER' || !handled.has(row.from_user + ':' + row.call_id)));
}

function destination_(user, channel, recipient) {
  if (!recipient && CHANNELS.includes(channel)) return { channel_id: channel, to_user: '' };
  const parts = String(channel || '').split(':');
  const peer = recipient || parts.slice(1).find(name => name !== user);
  require_(MEMBERS.includes(peer) && peer !== user, 'invalid_recipient');
  const id = 'dm:' + [user, peer].sort().join(':');
  require_(!channel || (parts[0] === 'dm' && 'dm:' + parts.slice(1).sort().join(':') === id), 'invalid_channel');
  return { channel_id: id, to_user: peer };
}

function commsText_(text, max) {
  require_(typeof text === 'string' && text.length <= max, 'invalid_text');
  validateCell_(text);
  return text;
}

function sendComms_(user, body, sheet, now) {
  const target = destination_(user, body.channelId ?? body.channel_id, body.toUser ?? body.to_user);
  const block = commsText_(body.blockRef ?? body.block_ref ?? '', 160);
  const row = { ...target, from_user: user, block_ref: block, created_at: now, msg_id: Utilities.getUuid(),
    urgent: body.urgent === true, msg_type: body.msgType ?? body.msg_type ?? 'TEXT' };
  if (body.action === 'comms_upload_ptt') return archiveAudio_(body, row, sheet);
  require_(['TEXT', 'ALERT'].includes(row.msg_type), 'invalid_type');
  row.body_text = commsText_(body.bodyText ?? body.body_text, 4000);
  require_(row.body_text.trim(), 'empty_message');
  row.urgent = row.urgent || row.msg_type === 'ALERT';
  return { message: appendComms_(sheet, row) };
}

function archiveAudio_(body, row, sheet) {
  const data = body.base64Audio;
  const mime = body.mimeType ?? body.mime_type;
  const duration = body.durationMs ?? body.duration_ms;
  require_(Number.isInteger(duration) && duration > 0 && duration <= 15000, 'invalid_duration');
  require_(typeof mime === 'string' && /^audio\/(webm(;codecs=opus)?|mp4(;codecs=mp4a\.40\.2)?)$/i.test(mime), 'invalid_mime');
  require_(typeof data === 'string' && data.length > 0 && data.length <= 1400000 && /^[A-Za-z0-9+/]+={0,2}$/.test(data), 'invalid_audio');
  const bytes = Utilities.base64Decode(data);
  const webm = mime.toLowerCase().startsWith('audio/webm');
  const marker = bytes.slice(webm ? 0 : 4, webm ? 4 : 8).map(n => n & 255).join(',');
  require_(marker === (webm ? '26,69,223,163' : '102,116,121,112'), 'invalid_audio');
  const filename = row.msg_id + (webm ? '.webm' : '.m4a');
  const file = audioFolder_().createFile(Utilities.newBlob(bytes, mime.split(';')[0], filename));
  const audio = { audio_drive_id: file.getId(), mime_type: mime, duration_ms: duration, msg_type: 'PTT_AUDIO' };
  try {
    appendComms_(sheet, { ...row, ...audio, audio_inline_b64: data.length < 42000 ? data : '' });
  } catch (error) {
    file.setTrashed(true);
    throw error;
  }
  return { message: { ...row, ...audio } };
}

function fetchAudio_(user, body, sheet) {
  const id = body.audioDriveId ?? body.audio_drive_id;
  const count = sheet.getLastRow() - 1;
  require_(count && typeof id === 'string' && /^[\w-]{10,160}$/.test(id), 'audio_missing');
  const match = sheet.getRange(2, 8, count, 1).createTextFinder(id).matchEntireCell(true).matchCase(true).findNext();
  require_(match, 'audio_missing');
  const [row] = commsRows_(sheet, match.getRow(), 1);
  require_(row.msg_type === 'PTT_AUDIO' && canReadMessage_(user, row), 'audio_missing');
  const file = DriveApp.getFileById(id), parents = file.getParents();
  require_(!file.isTrashed() && parents.hasNext() && parents.next().getId() === folders_()[AUDIO_DIR], 'audio_missing');
  return { base64Audio: Utilities.base64Encode(file.getBlob().getBytes()), mimeType: row.mime_type };
}

function signal_(user, body, messages, signals, now) {
  const target = destination_(user, null, body.toUser ?? body.to_user);
  const id = body.callId ?? body.call_id, mode = body.callMode ?? body.call_mode;
  const kind = body.signalType ?? body.signal_type;
  require_(typeof id === 'string' && /^[\w-]{1,100}$/.test(id), 'invalid_call');
  require_(['VOICE', 'VIDEO', 'AUDIO'].includes(mode), 'invalid_mode');
  require_(['OFFER', 'ANSWER', 'ICE_BATCH', 'RINGING', 'BUSY', 'HANGUP', 'MISSED'].includes(kind), 'invalid_signal');
  const json = commsText_(body.sdp_or_ice_json ?? JSON.stringify(body.payload ?? {}), 48000);
  const payload = JSON.parse(json);
  require_(payload && typeof payload === 'object', 'invalid_payload');
  if (kind === 'OFFER' || kind === 'ANSWER') {
    require_(payload.type === kind.toLowerCase() && typeof payload.sdp === 'string' && payload.sdp.length, 'invalid_sdp');
  }
  if (kind === 'ICE_BATCH') require_(Array.isArray(payload) && payload.length <= 80, 'invalid_ice');
  const expires = new Date(Date.parse(now) + 600000).toISOString();
  const duration = payload.durationMs ?? 0;
  require_(Number.isSafeInteger(duration) && duration >= 0, 'invalid_duration');
  const signal = appendComms_(signals, { signal_id: Utilities.getUuid(), call_id: id, from_user: user, to_user: target.to_user,
    call_mode: mode, signal_type: kind, sdp_or_ice_json: json, created_at: now, expires_at: expires });
  if (kind === 'HANGUP' || kind === 'MISSED') {
    const missed = kind === 'MISSED' || payload.reason === 'MISSED';
    appendComms_(messages, { ...target, msg_id: signal.signal_id, from_user: user, created_at: now, msg_type: 'CALL_EVENT',
      body_text: mode + (missed ? ' call missed' : ' call ended'), duration_ms: duration });
  }
  return { signalId: signal.signal_id };
}
