const INITIAL_PASSCODE_PLACEHOLDER = '__SET_IN_SCRIPT_PROPERTIES__';
const PASSCODE_KEY = 'CFO_FAMILY_PASSCODE';
const MEMBERS = ['dylan_collyge', 'clarissa_collyge', 'jeff_collyge', 'karen_collyge', 'boston_collyge'];
const ROOT = '00_COLLYGE_FAMILY_OPERATIONS';
const MANUALS = '02_Customer_Assembly_Manuals_PDF';
const TREE = {
  '01_Farm': ['01_Zone_Photos', '02_Crop_Block_Photos', '03_Irrigation_Photos'],
  '02_Operations': ['01_Task_Photos', '02_Container_Supply_Photos', '03_Labor_Photos'],
  '03_Woodshop': ['01_SKU_Photos', MANUALS, '03_Plans'],
  '04_Finance': ['01_Receipts', '02_Invoices', '03_Reports'],
  '05_Store': ['01_Order_Photos', '02_Fulfillment'],
  '06_Family': ['01_Family_Documents', '02_Backups']
};
const PHOTOS = {
  Zones: TREE['01_Farm'][0],
  Crop_Blocks: TREE['01_Farm'][1],
  Irrigation_Zones: TREE['01_Farm'][2],
  Schedule_Tasks: TREE['02_Operations'][0],
  Containers_Supplies: TREE['02_Operations'][1],
  Labor_Logs: TREE['02_Operations'][2],
  Woodshop_SKUs: TREE['03_Woodshop'][0],
  Finance_Ledger: TREE['04_Finance'][0],
  Store_Orders: TREE['05_Store'][0]
};
const SCHEMA = {
  Family_Users: 'username display_name role',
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
const SEEDS = {
  Family_Users: MEMBERS.map(username => {
    const name = username.split('_')[0];
    return [username, name[0].toUpperCase() + name.slice(1) + ' Collyge', 'family'];
  }),
  App_Settings: [['app_name', 'Collyge Family Operations'], ['time_zone', 'America/Chicago']]
};

function require_(valid, code) {
  if (!valid) throw new Error(code);
}

function properties_() {
  return PropertiesService.getScriptProperties();
}

function folders_() {
  return JSON.parse(properties_().getProperty('CFO_FOLDER_IDS_JSON') || '{}');
}

function ensureFolder_(ids, name, parent) {
  if (ids[name]) return DriveApp.getFolderById(ids[name]);
  const folder = parent.createFolder(name);
  ids[name] = folder.getId();
  properties_().setProperty('CFO_FOLDER_IDS_JSON', JSON.stringify(ids));
  return folder;
}

function prepareDrive_() {
  const ids = folders_();
  const root = ensureFolder_(ids, ROOT, DriveApp);
  root.setSharing(DriveApp.Access.PRIVATE, DriveApp.Permission.NONE);
  for (const [name, children] of Object.entries(TREE)) {
    const parent = ensureFolder_(ids, name, root);
    for (const child of children) ensureFolder_(ids, child, parent);
  }
  const manuals = DriveApp.getFolderById(ids[MANUALS]);
  manuals.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  return root;
}

function database_() {
  const id = properties_().getProperty('CFO_SPREADSHEET_ID');
  require_(id, 'not_initialized');
  return SpreadsheetApp.openById(id);
}

function prepareDatabase_(root) {
  const props = properties_();
  if (!props.getProperty('CFO_SPREADSHEET_ID')) {
    const book = SpreadsheetApp.create('COLLYGE_FAMILY_OPERATIONS_DB');
    props.setProperty('CFO_SPREADSHEET_ID', book.getId());
  }
  const db = database_();
  const file = DriveApp.getFileById(db.getId());
  file.moveTo(root);
  file.setSharing(DriveApp.Access.PRIVATE, DriveApp.Permission.NONE);
  const sheets = db.getSheets();
  if (sheets.length === 1 && !sheets[0].getLastRow()) sheets[0].setName('Family_Users');
  for (const name of Object.keys(SCHEMA)) prepareSheet_(db, name);
  return db;
}

function checkHeader_(sheet, fields) {
  const actual = sheet.getRange(1, 1, 1, fields.length).getValues()[0];
  require_(actual.every((field, i) => field === fields[i]), 'schema_mismatch');
}

function prepareSheet_(db, name) {
  const sheet = db.getSheetByName(name) || db.insertSheet(name);
  const fields = SCHEMA[name].split(' ');
  const header = sheet.getRange(1, 1, 1, fields.length);
  if (sheet.getLastRow()) checkHeader_(sheet, fields);
  else header.setValues([fields]);
  header.setBackground('#991b1b').setFontColor('#ffffff').setFontWeight('bold');
  sheet.getRange('A:A').setNumberFormat('@');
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
  const root = prepareDrive_();
  const db = prepareDatabase_(root);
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

function passcodeHash_(passcode) {
  const digest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, passcode, Utilities.Charset.UTF_8);
  return Utilities.base64Encode(digest);
}

function acceptsPasscode_(saved, passcode) {
  if (!saved) return passcodeHash_(passcode) === INITIAL_PASSCODE_PLACEHOLDER;
  if (saved.startsWith('sha256:')) return saved === 'sha256:' + passcodeHash_(passcode);
  return saved === passcode;
}

function rotatePasscode_(username, body) {
  require_(username === 'dylan_collyge', 'unauthorized');
  const next = body.newPasscode;
  require_(typeof next === 'string' && next.length > 0 && next !== body.passcode, 'invalid_passcode');
  const digest = passcodeHash_(next);
  // All five usernames share a credential. Only allow the owner-staged replacement.
  require_(digest === INITIAL_PASSCODE_PLACEHOLDER, 'invalid_passcode');
  properties_().setProperty(PASSCODE_KEY, 'sha256:' + digest);
  return { rotated: true };
}

function authenticate_(body) {
  const username = String(body.username || '').trim().toLowerCase().replace(/^bpston_collyge$/, 'boston_collyge');
  const props = properties_();
  const saved = props.getProperty(PASSCODE_KEY);
  const passcode = body.passcode;
  require_(typeof passcode === 'string' && passcode.length > 0 && MEMBERS.includes(username), 'unauthorized');
  const attempts = CacheService.getScriptCache();
  const failures = Number(attempts.get('failed') || 0);
  require_(failures < 10, 'try_later');
  if (!acceptsPasscode_(saved, passcode)) {
    attempts.put('failed', String(failures + 1), 60);
    throw new Error('unauthorized');
  }
  if (!saved) props.setProperty(PASSCODE_KEY, 'sha256:' + passcodeHash_(passcode));
  attempts.remove('failed');
  return username;
}

function readRows_(db, name) {
  const sheet = db.getSheetByName(name);
  const fields = SCHEMA[name].split(' ');
  checkHeader_(sheet, fields);
  const count = sheet.getLastRow() - 1;
  if (!count) return [];
  const values = sheet.getRange(2, 1, count, fields.length).getValues();
  return values.map(row => Object.fromEntries(fields.map((field, i) => [field, row[i]])));
}

function snapshot_(db, username) {
  const tables = {};
  for (const name of Object.keys(SCHEMA)) tables[name] = readRows_(db, name);
  return { username, tables };
}

function validateCell_(value) {
  if (typeof value === 'number' || typeof value === 'boolean') return;
  require_(typeof value === 'string' && value.length <= 49000, 'invalid_value');
  require_(!/^\s*=/.test(value), 'formula_rejected');
  return value;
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

function upsert_(db, name, rows, seedOnly) {
  require_(typeof name === 'string' && Object.keys(SCHEMA).includes(name), 'invalid_tab');
  require_(name !== 'Family_Users', 'fixed_members');
  require_(Array.isArray(rows) && rows.length > 0 && rows.length <= 200, 'invalid_rows');
  const fields = SCHEMA[name].split(' ');
  const keys = rows.map(row => validateRow_(row, fields));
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
  for (const field of Object.keys(row)) {
    const column = fields.indexOf(field) + 1;
    if (column !== 1) sheet.getRange(number, column).setValue(row[field]);
  }
}

function upload_(body) {
  require_(typeof body.tab === 'string' && Object.keys(PHOTOS).includes(body.tab), 'invalid_tab');
  require_(typeof body.base64 === 'string' && body.base64.length <= 7000000, 'invalid_photo');
  const data = body.base64.replace(/^data:image\/jpeg;base64,/, '');
  require_(/^\/9j\/[a-zA-Z0-9+/]+={0,2}$/.test(data), 'invalid_photo');
  const bytes = Utilities.base64Decode(data);
  require_(bytes.length > 10 && bytes[bytes.length - 2] === -1 && bytes[bytes.length - 1] === -39, 'invalid_photo');
  const folder = DriveApp.getFolderById(folders_()[PHOTOS[body.tab]]);
  const blob = Utilities.newBlob(bytes, 'image/jpeg', Utilities.getUuid() + '.jpg');
  const file = folder.createFile(blob);
  return { fileId: file.getId(), photo_url: file.getUrl() };
}

function command_(body) {
  const username = authenticate_(body);
  if (body.action === 'rotate_passcode') return rotatePasscode_(username, body);
  if (body.action === 'bootstrap_setup') return setup_();
  if (body.action === 'upload_photo') return upload_(body);
  const db = database_();
  switch (body.action) {
    case 'bootstrap':
      return snapshot_(db, username);
    case 'seed_if_empty':
      if (body.tab) return upsert_(db, body.tab, body.rows, true);
      return { written: Object.keys(SEEDS).reduce((n, tab) => n + seed_(db.getSheetByName(tab), tab), 0) };
    case 'upsert_row':
      return upsert_(db, body.tab, [body.row], false);
    case 'batch_upsert':
      return upsert_(db, body.tab, body.rows, false);
    default:
      throw new Error('invalid_action');
  }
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

function publicQuery_(query) {
  switch (query.action) {
    case 'health':
      return { ready: properties_().getProperty('CFO_SETUP_COMPLETE') === '1' };
    case 'public_manual':
      return manual_(query.sku);
    case 'public_catalog':
      return { items: readRows_(database_(), 'Woodshop_SKUs')
        .filter(row => row.published === true)
        .map(({ id, name, description, price }) => ({ id, name, description, price })) };
    default:
      throw new Error('invalid_action');
  }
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

function doGet(e) {
  return respond_(() => publicQuery_(e.parameter));
}

function doPost(e) {
  return respond_(() => {
    const body = JSON.parse(e.postData.contents);
    require_(body && typeof body === 'object', 'invalid_request');
    return locked_(() => command_(body));
  });
}
