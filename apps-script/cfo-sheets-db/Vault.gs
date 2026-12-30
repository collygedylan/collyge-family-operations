const BOSTON_TABS = [
  'boston_contacts_config', 'boston_time_logs', 'boston_comm_logs',
  'boston_care_and_incidents', 'boston_expenses', 'boston_court_orders'
];
const HOUSEHOLD_PLAN_TAB = 'Household_Finance';
const FINANCE_TABS = ['personal_finance_accounts', 'personal_finance_ledger', 'personal_finance_recurring', HOUSEHOLD_PLAN_TAB];
const VAULT_SCHEMA = Object.fromEntries([...BOSTON_TABS, ...FINANCE_TABS].map(tab => [tab, 'id record_json']));
const FILE_TYPES = {
  'application/pdf': ['JVBERi0', '.pdf'], 'image/png': ['iVBORw0KGgo', '.png'], 'image/jpeg': ['/9j/', '.jpg']
};

function ownerOnly_(item) {
  require_(!item.isTrashed() && item.getOwner() && item.getSharingAccess() === DriveApp.Access.PRIVATE, 'sharing_unsafe');
  require_(!item.getEditors().length && !item.getViewers().length, 'sharing_unsafe');
  return item;
}

function lockPrivate_(item) {
  item.setSharing(DriveApp.Access.PRIVATE, DriveApp.Permission.NONE);
  return ownerOnly_(item);
}

function privateFolder_(key, name, parent) {
  const props = properties_();
  const id = props.getProperty(key);
  if (id) return ownerOnly_(DriveApp.getFolderById(id));
  const folder = lockPrivate_(parent.createFolder(name));
  props.setProperty(key, folder.getId());
  return folder;
}

function vaultRoot_() {
  return privateFolder_('CFO_PRIVATE_FOLDER', 'CFO_Private_Vault_Dylan_Clarissa', DriveApp);
}

function privateDb_(key) {
  const id = properties_().getProperty(key);
  grant_(id && id !== properties_().getProperty('CFO_SPREADSHEET_ID'));
  ownerOnly_(DriveApp.getFileById(id));
  return SpreadsheetApp.openById(id);
}

function ensureBook_(key, name, schema, parent) {
  const props = properties_();
  if (!props.getProperty(key)) {
    const book = SpreadsheetApp.create(name);
    const file = DriveApp.getFileById(book.getId());
    if (parent) file.moveTo(parent);
    lockPrivate_(file);
    props.setProperty(key, book.getId());
  }
  const db = privateDb_(key);
  return prepareBook_(db, schema);
}

function prepareBook_(db, schema) {
  const sheets = db.getSheets();
  if (sheets.length === 1 && !sheets[0].getLastRow()) sheets[0].setName(Object.keys(schema)[0]);
  for (const tab of Object.keys(schema)) prepareSheet_(db, tab, schema);
  return db;
}

function ensureAdmin_() {
  const props = properties_();
  if (!props.getProperty('CFO_AUTH_BOOK')) {
    const db = SpreadsheetApp.create('CFO_Private_Admin');
    props.setProperty('CFO_AUTH_BOOK', db.getId());
  }
  return prepareBook_(adminDb_(), ADMIN_SCHEMA);
}

function adminDb_() {
  const props = properties_();
  const id = props.getProperty('CFO_AUTH_BOOK');
  grant_(id && id !== props.getProperty('CFO_SPREADSHEET_ID') && id !== props.getProperty('CFO_PRIVATE_BOOK'));
  const db = SpreadsheetApp.openById(id);
  verifyAdminBook_(db, id);
  return db;
}

function verifyAdminBook_(db, id) {
  let file;
  try {
    file = DriveApp.getFileById(id);
  } catch (error) {
    if (typeof DriveApp !== 'undefined' && !/permission|authorization|scope|access denied/i.test(error.message)) throw error;
    const owner = db.getOwner()?.getEmail();
    const editors = db.getEditors();
    require_(owner && !db.getViewers().length && editors.every(editor => editor.getEmail() === owner), 'sharing_unsafe');
    return;
  }
  ownerOnly_(file);
}

function attachmentFolder_(module, root) {
  if (module === 'boston_tracker') return privateFolder_('CFO_EVIDENCE_FOLDER', 'Court_Orders_And_Evidence', root);
  grant_(module === 'personal_finance');
  return privateFolder_('CFO_RECEIPTS_FOLDER', 'Receipts', root);
}

function ensurePrivateVault_() {
  const root = vaultRoot_();
  attachmentFolder_('boston_tracker', root);
  attachmentFolder_('personal_finance', root);
  const db = ensureBook_('CFO_PRIVATE_BOOK', 'CFO_Private_Boston_And_Personal_Finance', VAULT_SCHEMA, root);
  properties_().deleteProperty('CFO_VAULT_PENDING');
  return db;
}

function vaultModule_(tab) {
  if (BOSTON_TABS.includes(tab)) return 'boston_tracker';
  grant_(FINANCE_TABS.includes(tab));
  return 'personal_finance';
}

function fileProxy_(module, id, mime) {
  return { file: { module, id, mime } };
}

function attachment_(folder, body, upload) {
  const { module, id, mime, base64 } = body;
  if (!upload) {
    grant_(typeof id === 'string' && /^[\w-]{36}\.(pdf|jpg|png)$/.test(id));
    const matches = folder.getFilesByName(id);
    grant_(matches.hasNext());
    const file = ownerOnly_(matches.next());
    const blob = file.getBlob();
    return { ...fileProxy_(module, id, blob.getContentType()), base64: Utilities.base64Encode(blob.getBytes()) };
  }
  require_(Object.keys(FILE_TYPES).includes(mime), 'invalid_type');
  const [prefix, extension] = FILE_TYPES[mime];
  require_(typeof base64 === 'string' && base64.length <= 7000000 && base64.length > 16, 'invalid_file');
  require_(base64.startsWith(prefix) && /^[A-Za-z0-9+/]+={0,2}$/.test(base64), 'invalid_file');
  const name = Utilities.getUuid() + extension;
  const blob = Utilities.newBlob(Utilities.base64Decode(base64), mime, name);
  lockPrivate_(folder.createFile(blob));
  return fileProxy_(module, name, mime);
}

function vaultRows_(db, tab) {
  return readRows_(db, tab, VAULT_SCHEMA).map(row => JSON.parse(row.record_json));
}

function saveVault_(db, tab, rows) {
  require_(Array.isArray(rows) && rows.length <= 200, 'invalid_rows');
  const records = rows.map(row => ({ id: row.id, record_json: JSON.stringify(row) }));
  return upsert_(db, tab, records, false, VAULT_SCHEMA);
}

function checkPlanEnvelope_(text) {
  require_(typeof text === 'string' && text.length <= 48000, 'invalid_plan');
  const envelope = JSON.parse(text);
  const { v, salt, iv, data } = envelope;
  require_(v === 1 && JSON.stringify({ v, salt, iv, data }) === text, 'invalid_plan');
  require_(typeof salt === 'string' && /^[A-Za-z0-9+/]{22}==$/.test(salt), 'invalid_plan');
  require_(typeof iv === 'string' && /^[A-Za-z0-9+/]{16}$/.test(iv), 'invalid_plan');
  require_(typeof data === 'string' && data.length % 4 === 0 && /^[A-Za-z0-9+/]{24,}={0,2}$/.test(data), 'invalid_plan');
  return envelope;
}

// The enclosing doPost lock covers both the revision check and the upsert.
function householdPlan_(db, body, read) {
  const tab = HOUSEHOLD_PLAN_TAB;
  if (!db.getSheetByName(tab)) prepareSheet_(db, tab, VAULT_SCHEMA);
  const rows = vaultRows_(db, tab);
  require_(rows.length === 0 || (rows.length === 1 && rows[0].id === 'turnaround'), 'unexpected_plan');
  const current = rows.length ? checkPlanEnvelope_(rows[0].payload) : null;
  if (read) return { rows };
  require_(Array.isArray(body.rows) && body.rows.length === 1, 'invalid_plan');
  const { id, payload, previous } = body.rows[0];
  const next = checkPlanEnvelope_(payload);
  require_(id === 'turnaround' && previous === (current ? current.iv : null), 'stale_plan');
  require_(!current || (current.salt === next.salt && current.iv !== next.iv), 'invalid_plan');
  return saveVault_(db, tab, [{ id, payload }]);
}

function vaultCommand_(admin, user, body) {
  const { action, tab } = body;
  const file = ['private_vault_upload_file', 'private_vault_get_file'].includes(action);
  const read = action === 'private_vault_read' || action === 'private_vault_get_file';
  const module = file ? body.module : vaultModule_(tab);
  grant_(file || read || action === 'private_vault_write');
  grant_(['personal_finance', 'boston_tracker'].includes(module));
  authorize_(admin, user, module, !read);
  if (properties_().getProperty('CFO_VAULT_PENDING')) ensurePrivateVault_();
  const root = ownerOnly_(DriveApp.getFolderById(properties_().getProperty('CFO_PRIVATE_FOLDER')));
  if (file) return attachment_(attachmentFolder_(module, root), body, !read);
  const db = privateDb_('CFO_PRIVATE_BOOK');
  if (tab === HOUSEHOLD_PLAN_TAB) return householdPlan_(db, body, read);
  if (read) return { rows: vaultRows_(db, tab) };
  return saveVault_(db, tab, body.rows);
}

function seedVault_(admin, body) {
  const props = properties_();
  grant_(secureEqual_(props.getProperty('CFO_SEED_TOKEN'), passcodeHash_(body.session_token)));
  grant_(Date.now() < Number(props.getProperty('CFO_SEED_UNTIL')));
  const actor = authUser_(admin, 'dylan_collyge');
  grant_(actor.generation === props.getProperty('CFO_SEED_GENERATION'));
  authorize_(admin, actor, 'boston_tracker', true);
  const { contacts, messages, incidents } = body;
  grant_(contacts?.length === 4 && messages?.length === 1 && incidents?.length === 1);
  grant_(incidents[0].linked_comm_id === messages[0].id && incidents[0].event_date === '2026-12-27');
  const entries = { boston_contacts_config: contacts, boston_comm_logs: messages, boston_care_and_incidents: incidents };
  const db = props.getProperty('CFO_VAULT_PENDING') ? ensurePrivateVault_() : privateDb_('CFO_PRIVATE_BOOK');
  for (const [tab, rows] of Object.entries(entries)) {
    const existing = vaultRows_(db, tab);
    grant_(existing.every(row => rows.some(item => item.id === row.id)));
    saveVault_(db, tab, rows);
  }
  SpreadsheetApp.flush();
  for (const [tab, rows] of Object.entries(entries)) {
    require_(JSON.stringify(vaultRows_(db, tab)) === JSON.stringify(rows), 'seed_mismatch');
  }
  for (const key of ['CFO_SEED_TOKEN', 'CFO_SEED_UNTIL', 'CFO_SEED_GENERATION']) props.deleteProperty(key);
  return { contacts: contacts.length, messages: messages.length, incidents: incidents.length };
}
