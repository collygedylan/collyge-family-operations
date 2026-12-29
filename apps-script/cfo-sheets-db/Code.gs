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
  Store_Orders: 'id sku_id customer quantity total status notes photo_url',
  pinned_docs: 'id title url hidden' };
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
  return locked_(() => {
    const farm = setup_();
    bootstrapPrivate_();
    return farm;
  });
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
  if (body.action.startsWith('family_')) return familyCommand_(body);
  if (privateAction_(body.action)) return privateCommand_(body);
  const { username, permissions } = farmAccess_(body);
  const { action, tab, row, rows } = body;
  if (action.startsWith('comms_') || action === 'watchdog_health') return comms_(username, body);
  if (action === 'rotate_passcode') return rotatePasscode_(username, body);
  if (action === 'bootstrap_setup') return setup_();
  if (action === 'sync_drive_seed_photo') return seedPhoto_(username, body);
  if (action === 'upload_photo') return upload_(body);
  const db = database_();
  if (tab === 'pinned_docs' || action === 'bootstrap') {
    const pins = db.getSheetByName('pinned_docs');
    if (!pins || !pins.getLastRow()) prepareSheet_(db, 'pinned_docs');
  }
  if (action === 'bootstrap') return farmSnapshot_(db, username, permissions);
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
  if (privateAction_(action)) throw Error('FORBIDDEN');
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
    result = error.message === 'FORBIDDEN' ? { ok: false, code: 403, error: 'FORBIDDEN' }
      : { ok: false, error: known ? error.message : 'request_failed' };
  }
  return ContentService.createTextOutput(JSON.stringify(result)).setMimeType(ContentService.MimeType.JSON);
}
function doGet(e = { parameter: { action: 'health' } }) {
  return respond_(() => publicQuery_(e.parameter));
}
function askGemini_(body) {
  locked_(() => farmAccess_(body));
  const key = properties_().getProperty('CFO_GEMINI_API_KEY'), fallback = { ok: false, fallbackOffline: true };
  if (!key) return fallback;
  const { question, context, base64 } = body;
  require_(typeof question === 'string' && question.trim() && question.length <= 480, 'invalid_question');
  require_(typeof context === 'string' && context.length <= 4000, 'invalid_context');
  const text = question + '\nFarm facts\n' + context;
  const credential = body.session_token || body.passcode;
  require_(!/household|banking|passcode|api[_ ]key/i.test(text) && !text.includes(credential), 'private_input');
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
