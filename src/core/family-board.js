import { newId } from './uuid.js';

export function weekOf(date = new Date(), offset = 0) {
  const day = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  day.setUTCDate(day.getUTCDate() - (day.getUTCDay() + 6) % 7 + offset * 7);
  return day.toISOString().slice(0, 10);
}

const lines = text => JSON.stringify(text.split(/\r?\n/).map(item => item.trim()).filter(Boolean));

export function recipeRow(fields) {
  const { ingredients, steps, ...row } = fields;
  const ingredients_json = lines(ingredients);
  if (ingredients_json === '[]') throw Error('Add at least one ingredient.');
  return { ...row, id: fields.id || newId(), ingredients_json, steps_json: lines(steps) };
}

export function groceryRow(item_name, source_recipe_id = '') {
  return { id: newId(), item_name, source_recipe_id, checked: false };
}

export function groceriesFor(recipe) {
  return JSON.parse(recipe.ingredients_json).map(item => groceryRow(item, recipe.id));
}

export function isActive(snap, now = Date.now()) {
  return !snap.deleted_at && Date.parse(snap.expires_at) > now && Date.parse(snap.created_at) + 86400000 > now;
}

export function reactionFor(post_id, username, reaction, reactions) {
  const id = post_id + '_' + username;
  const prior = reactions.find(row => row.id === id);
  return { id, post_id, body: '', reaction: prior?.reaction === reaction ? '' : reaction };
}
