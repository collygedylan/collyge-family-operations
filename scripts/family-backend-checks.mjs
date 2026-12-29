import assert from 'node:assert/strict';
import { reactionFor, recipeRow, groceriesFor } from '../src/core/family-board.js';

function kitchenChecks(call) {
  const save = (tab, rows) => call('family_save', { area: 'kitchen', tab, rows });
  const recipe = recipeRow({ title: 'Cornbread', ingredients: '1 cup flour\nMilk', steps: 'Mix\nBake' });
  assert.equal(save('recipes', [recipe]).tables.recipes[0].title, 'Cornbread');
  const groceries = groceriesFor(recipe);
  assert.equal(save('grocery_list', groceries).tables.grocery_list.length, 2);
  const marked = save('grocery_list', [{ ...groceries[0], checked: true }]);
  assert.equal(marked.tables.grocery_list[0].checked, true);
  assert.equal(save('recipes', [{ ...recipe, title: '=1+1' }]).error, 'formula_rejected');
}

function wallChecks(call, guest) {
  const save = (tab, row) => call('family_save', { area: 'wall', tab, rows: [row] });
  const post = { id: 'one', body: 'News', circle_scope: 'Farm Crew' };
  assert.equal(save('wall_posts', post).tables.wall_posts[0].body, 'News');
  assert.equal(guest('family_read', { area: 'wall' }).tables.wall_posts.length, 0);
  const comment = { id: 'two', body: 'Hi!', post_id: 'one' };
  assert.equal(guest('family_save', { area: 'wall', tab: 'wall_comments', rows: [comment] }).code, 403);
  assert.equal(save('wall_comments', comment).tables.wall_comments[0].circle_scope, 'Farm Crew');
  assert.equal(save('wall_comments', { ...comment, id: 'three', parent_id: 'two' }).tables.wall_comments.length, 2);
  assert.equal(save('wall_comments', { ...comment, id: 'four', parent_id: 'unknown' }).error, 'invalid_parent');
  const reaction = reactionFor(post.id, 'dylan_collyge', '👍', []);
  assert.equal(save('wall_reactions', reaction).tables.wall_reactions.length, 1);
  assert.equal(save('wall_posts', { ...post, media_drive_id: 'foreign' }).error, 'invalid_field');
}

function flashChecks(context, call, guest) {
  const photo = Buffer.from('RIFF....WEBPVP8X....................').toString('base64');
  const request = { area: 'flash', tab: 'flash_snaps', id: 'snap' };
  const rows = [{ id: 'snap', body: 'Hello', circle_scope: 'Farm Crew' }];
  assert.equal(call('family_save', { ...request, rows, photo: 'garbage' }).error, 'invalid_photo');
  const result = call('family_save', { ...request, rows, photo });
  const [snap] = result.tables.flash_snaps;
  assert.equal(Date.parse(snap.expires_at) - Date.parse(snap.created_at), 86400000);
  assert(!JSON.stringify(snap).includes(photo));
  assert.equal(call('family_photo', request).photo, photo);
  assert.equal(guest('family_photo', request).code, 403);
  assert.equal(context.purgeExpiredFlashSnaps(), 0);
  context.database_().getSheetByName('flash_snaps').getRange(2, 8).setValue('2020-01-01');
  assert.equal(call('family_photo', request).code, 403);
  assert.equal(context.purgeExpiredFlashSnaps(), 1);
  assert(context.DriveApp.getFileById(snap.media_drive_id).isTrashed());
  assert.equal(context.purgeExpiredFlashSnaps(), 0);
}

export function verifyFamilyBackend({ context, props, activate, post }) {
  const actor = session_token => (action, body) => post(action, { ...body, session_token });
  const call = actor(activate('dylan_collyge'));
  const guest = actor(activate('boston_collyge'));
  const db = context.SpreadsheetApp.create();
  props.set('CFO_SPREADSHEET_ID', db.getId());
  props.set('CFO_FOLDER_IDS_JSON', JSON.stringify({ '06_Family': context.DriveApp.createFolder().getId() }));
  const triggers = [];
  const create = name => ({ everyHours: hours => ({ create() {
    assert.equal(hours, 1);
    triggers.push({ getHandlerFunction: () => name });
  } }) });
  context.ScriptApp = { getProjectTriggers: () => triggers, newTrigger: name => ({ timeBased: () => create(name) }) };
  context.installFlashCleanup();
  context.installFlashCleanup();
  assert.equal(triggers.length, 1);
  assert.equal(db.getSheets().length, 7);
  assert.equal(post('family_read', { area: 'wall' }).code, 403);
  kitchenChecks(call);
  wallChecks(call, guest);
  flashChecks(context, call, guest);
}
