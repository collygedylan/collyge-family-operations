const FAMILY_FIELDS = 'id household_id circle_scope author_name body media_url media_drive_id expires_at created_at updated_at deleted_at ';
const FAMILY_COLUMNS = {
  meal_plans: 'week_start day_of_week meal_slot meal_title recipe_id assigned_cook notes',
  recipes: 'title servings prep_mins ingredients_json steps_json tags photo_url',
  grocery_list: 'item_name qty unit aisle checked source_recipe_id added_by',
  wall_posts: 'author_id',
  wall_comments: 'author_id post_id parent_id',
  wall_reactions: 'author_id post_id reaction',
  flash_snaps: 'author_id'
};
const FAMILY_SCHEMA = Object.fromEntries(Object.entries(FAMILY_COLUMNS).map(([key, cols]) => [key, FAMILY_FIELDS + cols]));
const FAMILY_TABS = {
  kitchen: ['meal_plans', 'recipes', 'grocery_list'],
  wall: ['wall_posts', 'wall_comments', 'wall_reactions'],
  flash: ['flash_snaps']
};
const FAMILY_SCOPES = ['All Family', "Dylan's Side", "Clarissa's Side", 'Farm Crew'];
const MEDIA_FOLDERS = { wall_posts: 'Wall_Media', flash_snaps: 'Flash_24h' };

function familyCircles_(user) {
  const groups = JSON.parse(properties_().getProperty('CFO_CIRCLE_MEMBERS_JSON') || '{}');
  return FAMILY_SCOPES.filter(name => name === 'All Family' || user.role === 'SUPER_ADMIN' ||
    Array.isArray(groups[name]) && groups[name].some(member => canonical_(member) === user.username));
}

function prepareFamily_(db) {
  for (const tab of Object.keys(FAMILY_SCHEMA)) {
    const sheet = db.getSheetByName(tab);
    if (!sheet || !sheet.getLastRow()) {
      prepareSheet_(db, tab, FAMILY_SCHEMA);
      db.getSheetByName(tab).getRange('A:R').setNumberFormat('@');
    }
  }
}

function familyCommand_(body) {
  const { action, area, tab, session_token } = body;
  grant_(session_token && Object.hasOwnProperty.call(FAMILY_TABS, area));
  const admin = adminDb_();
  const user = sessionUser_(admin, session_token);
  require_(['family_read', 'family_save', 'family_photo'].includes(action), 'invalid_action');
  authorize_(admin, user, area, action === 'family_save');
  const db = database_();
  prepareFamily_(db);
  const circles = familyCircles_(user);
  const model = { db, user: profile_(user.username), circles, tabs: FAMILY_TABS[area] };
  if (action === 'family_read') return familySnapshot_(model);
  require_(model.tabs.includes(tab), 'invalid_tab');
  if (action === 'family_photo') return readFamilyPhoto_(model, tab, body.id);
  saveFamily_(model, body);
  SpreadsheetApp.flush();
  return familySnapshot_(model);
}

function familyRows_(db, tab) {
  return readRows_(db, tab, FAMILY_SCHEMA);
}

function visibleFamilyRow_(row, circles) {
  return row.household_id === 'collyge' && !row.deleted_at && circles.includes(row.circle_scope) &&
    (!row.expires_at || Date.parse(row.expires_at) > Date.now());
}

function familySnapshot_({ db, tabs, circles }) {
  const tables = {};
  for (const tab of tabs) tables[tab] = familyRows_(db, tab).filter(row => visibleFamilyRow_(row, circles));
  return { tables, circles };
}

function checkKitchen_(tab, row, user) {
  if (tab === 'recipes') {
    require_(row.title?.trim() && row.title.length <= 160, 'invalid_recipe');
    for (const key of ['ingredients_json', 'steps_json']) {
      const list = JSON.parse(row[key]);
      require_(Array.isArray(list) && list.length <= 100 && list.every(item => typeof item === 'string' && item.trim()), 'invalid_recipe');
      if (key === 'ingredients_json') require_(list.length, 'missing_ingredients');
    }
  }
  if (tab === 'meal_plans') {
    require_(/^\d{4}-\d\d-\d\d$/.test(row.week_start) && /^[0-6]$/.test(row.day_of_week), 'invalid_date');
    require_(['Breakfast', 'Lunch', 'Dinner'].includes(row.meal_slot) && row.meal_title?.trim(), 'invalid_meal');
    require_(row.id === [row.week_start, row.day_of_week, row.meal_slot].join('_'), 'invalid_key');
  }
  if (tab === 'grocery_list') {
    require_(row.item_name?.trim() && typeof row.checked === 'boolean', 'invalid_item');
    row.added_by = user.display_name;
  }
}

function checkWallChild_(model, tab, row) {
  const post = familyRows_(model.db, 'wall_posts').find(item => item.id === row.post_id);
  grant_(post && visibleFamilyRow_(post, model.circles));
  row.circle_scope = post.circle_scope;
  if (tab === 'wall_reactions') {
    require_(['❤️', '👍', '😂', ''].includes(row.reaction), 'invalid_reaction');
    require_(row.id === row.post_id + '_' + model.user.username, 'invalid_key');
  } else if (row.parent_id) {
    const parent = familyRows_(model.db, 'wall_comments').find(item => item.id === row.parent_id);
    require_(parent && parent.post_id === post.id && !parent.parent_id && parent.id !== row.id, 'invalid_parent');
  }
}

function familyRow_(model, tab, input, prior, hasPhoto) {
  const { user, circles } = model;
  const kitchen = FAMILY_TABS.kitchen.includes(tab);
  const cols = FAMILY_COLUMNS[tab].split(' ').filter(key => !['added_by', 'author_id', 'photo_url'].includes(key));
  validateRow_(input, ['id', ...cols, ...(kitchen ? [] : ['body', 'circle_scope'])]);
  const now = new Date().toISOString();
  const row = { ...input, household_id: 'collyge', author_name: user.display_name,
    circle_scope: input.circle_scope || 'All Family', created_at: prior?.created_at || now, updated_at: now };
  if (kitchen) {
    checkKitchen_(tab, row, user);
    if (prior && tab === 'grocery_list') return { ...prior, checked: row.checked, updated_at: now };
    return row;
  }
  grant_(!prior || prior.author_id === user.username && visibleFamilyRow_(prior, circles));
  if (prior && tab !== 'wall_reactions') return prior;
  row.author_id = user.username;
  if (!MEDIA_FOLDERS[tab]) checkWallChild_(model, tab, row);
  grant_(circles.includes(row.circle_scope));
  require_(typeof row.body === 'string' && row.body.length <= 4000, 'invalid_text');
  require_(hasPhoto || row.body.trim() || tab === 'wall_reactions', 'empty_post');
  if (tab === 'flash_snaps') {
    require_(hasPhoto, 'photo_required');
    row.expires_at = new Date(Date.parse(now) + 86400000).toISOString();
  }
  return row;
}

function saveFamily_(model, { tab, rows, photo }) {
  require_(Array.isArray(rows) && rows.length && rows.length <= (tab === 'grocery_list' ? 100 : 1), 'invalid_rows');
  require_(!photo || MEDIA_FOLDERS[tab], 'invalid_photo');
  const existing = new Map(familyRows_(model.db, tab).map(row => [row.id, row]));
  const clean = rows.map(row => familyRow_(model, tab, row, existing.get(row.id), Boolean(photo)));
  const first = clean[0];
  if (photo && !existing.has(first.id)) {
    const file = writeFamilyPhoto_(tab, first.id, photo);
    first.media_drive_id = file.getId();
    first.media_url = file.getUrl();
  }
  upsert_(model.db, tab, clean, false, FAMILY_SCHEMA);
}

function mediaFolder_(tab) {
  const ids = folders_();
  const parent = DriveApp.getFolderById(ids['06_Family']);
  return ensureFolder_(ids, MEDIA_FOLDERS[tab], parent);
}

function writeFamilyPhoto_(tab, id, photo) {
  require_(typeof photo === 'string' && photo.length <= 400000, 'invalid_photo');
  const bytes = Utilities.base64Decode(photo);
  const tag = start => String.fromCharCode(...bytes.slice(start, start + 4));
  require_(bytes.length > 24 && tag(0) === 'RIFF' && tag(8) === 'WEBP', 'invalid_photo');
  const folder = mediaFolder_(tab);
  const name = id + '.webp';
  const prior = folder.getFilesByName(name);
  if (prior.hasNext()) return prior.next();
  return folder.createFile(Utilities.newBlob(bytes, 'image/webp', name));
}

function verifiedMedia_(tab, row) {
  const folder = mediaFolder_(tab);
  const files = folder.getFilesByName(row.id + '.webp');
  while (files.hasNext()) {
    const file = files.next();
    if (file.getId() === row.media_drive_id) return file;
  }
  return null;
}

function readFamilyPhoto_(model, tab, id) {
  require_(MEDIA_FOLDERS[tab], 'invalid_tab');
  const row = familyRows_(model.db, tab).find(item => item.id === id);
  grant_(row && visibleFamilyRow_(row, model.circles));
  const file = verifiedMedia_(tab, row);
  require_(file, 'missing_photo');
  return { photo: Utilities.base64Encode(file.getBlob().getBytes()) };
}

function purgeExpiredFlashSnaps() {
  return locked_(() => {
    const db = database_();
    const sheet = db.getSheetByName('flash_snaps');
    if (!sheet) return 0;
    const rows = familyRows_(db, 'flash_snaps');
    let removed = 0;
    for (let i = rows.length - 1; i >= 0; i--) {
      const row = rows[i];
      if (row.household_id !== 'collyge' || !(Date.parse(row.expires_at) <= Date.now())) continue;
      verifiedMedia_('flash_snaps', row)?.setTrashed(true);
      sheet.deleteRow(i + 2);
      removed++;
    }
    return removed;
  });
}

function installFlashCleanup() {
  return locked_(() => {
    prepareFamily_(database_());
    for (const tab of Object.keys(MEDIA_FOLDERS)) mediaFolder_(tab);
    const name = 'purgeExpiredFlashSnaps';
    const triggers = ScriptApp.getProjectTriggers().filter(trigger => trigger.getHandlerFunction() === name);
    if (!triggers.length) ScriptApp.newTrigger(name).timeBased().everyHours(1).create();
    for (const extra of triggers.slice(1)) ScriptApp.deleteTrigger(extra);
    return { hourly: true };
  });
}
