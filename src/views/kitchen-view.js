import { frame, escapeText as esc } from '../ui/family-feed.js';
import { connectFamily } from '../services/family-sync.js';
import { groceriesFor, groceryRow, recipeRow, weekOf } from '../core/family-board.js';

function mealForm(id, week, day, slot, row, recipes) {
  const options = recipes.map(recipe => '<option value="' + esc(recipe.id) + '"' +
    (recipe.id === row.recipe_id ? ' selected' : '') + '>' + esc(recipe.title) + '</option>');
  return `<details><summary>${slot} · ${esc(row.meal_title || 'Plan meal')}</summary>
    <form data-meal><input type="hidden" name="week_start" value="${week}">
    <input type="hidden" name="day_of_week" value="${day}"><input type="hidden" name="meal_slot" value="${slot}">
    <input type="hidden" name="id" value="${id}"><label>Recipe<select name="recipe_id">
    <option value="">Custom meal</option>${options.join('')}</select></label>
    <label>Meal<input required name="meal_title" value="${esc(row.meal_title)}"></label>
    <label>Cook<input name="assigned_cook" value="${esc(row.assigned_cook)}"></label>
    <label>Notes<input name="notes" value="${esc(row.notes)}"></label><button>Save meal</button></form></details>`;
}

function planner(week, meals, recipes) {
  const days = Array.from({ length: 7 }, (_, day) => {
    const date = new Date(week + 'T12:00:00');
    date.setDate(date.getDate() + day);
    const label = date.toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' });
    const slots = ['Breakfast', 'Lunch', 'Dinner'].map(slot => {
      const id = [week, day, slot].join('_');
      return mealForm(id, week, day, slot, meals.find(row => row.id === id) || {}, recipes);
    });
    return '<article><h3>' + label + '</h3>' + slots.join('') + '</article>';
  });
  return '<nav><button data-week="-1">Previous</button><button data-week="0">This week</button>' +
    '<button data-week="1">Next</button></nav><div class="fb-grid">' + days.join('') + '</div>';
}

function editor(row = {}) {
  const text = json => esc(JSON.parse(json || '[]').join('\n'));
  return `<details><summary>${row.id ? 'Edit recipe' : 'Add recipe'}</summary>
    <form data-recipe><input name="id" type="hidden" value="${esc(row.id)}">
    <label>Title<input name="title" required maxlength="160" value="${esc(row.title)}"></label>
    <label>Servings<input type="number" min="1" name="servings" value="${esc(row.servings)}"></label>
    <label>Prep minutes<input type="number" min="0" name="prep_mins" value="${esc(row.prep_mins)}"></label>
    <label>Ingredients, one per line<textarea name="ingredients" required>${text(row.ingredients_json)}</textarea></label>
    <label>Steps, one per line<textarea name="steps">${text(row.steps_json)}</textarea></label>
    <label>Tags<input name="tags" value="${esc(row.tags)}"></label><button>Save recipe</button></form></details>`;
}

function recipeCard(row) {
  const list = json => JSON.parse(json).map(item => '<li>' + esc(item) + '</li>').join('');
  return `<article><h3>${esc(row.title)}</h3><small>Serves ${esc(row.servings || '—')} · ${esc(row.prep_mins || '—')} min · ${esc(row.tags)}</small>
    <ul>${list(row.ingredients_json)}</ul><ol>${list(row.steps_json)}</ol>
    <button data-send="${esc(row.id)}">Send Ingredients to Grocery List</button>${editor(row)}</article>`;
}

function grocery(items) {
  const rows = items.map(item => `<label class="fb-item"><input type="checkbox" data-item="${esc(item.id)}"
    ${item.checked === true || item.checked === 'TRUE' ? 'checked' : ''}><span>${esc(item.item_name)}</span></label>`);
  return '<form data-grocery><input required name="item" aria-label="Grocery item" placeholder="Add an item">' +
    '<button>Add to list</button></form>' + (rows.join('') || '<p>Your grocery list is empty.</p>');
}

function wireKitchen(list, model, save, render, status) {
  list.onsubmit = event => {
    event.preventDefault();
    const form = event.target;
    const fields = Object.fromEntries(new FormData(form));
    try {
      if (form.hasAttribute('data-meal')) return save('meal_plans', [fields]);
      if (form.hasAttribute('data-recipe')) return save('recipes', [recipeRow(fields)]);
      return save('grocery_list', [groceryRow(fields.item.trim())]);
    } catch (error) {
      status(error.message);
    }
  };
  list.onchange = event => {
    const control = event.target;
    if (control.name === 'recipe_id' && control.value) {
      control.form.elements.meal_title.value = control.selectedOptions[0].text;
    }
    if (!control.dataset.item) return;
    const row = model.items.find(item => item.id === control.dataset.item);
    control.disabled = true;
    save('grocery_list', [{ id: row.id, item_name: row.item_name, checked: control.checked }]).then(ok => {
      if (!ok) render();
    });
  };
  list.onclick = event => {
    const { week, send } = event.target.dataset;
    if (week) {
      model.offset = week === '0' ? 0 : model.offset + Number(week);
      render();
    }
    if (!send) return;
    const row = model.recipes.find(recipe => recipe.id === send);
    save('grocery_list', groceriesFor(row)).then(ok => {
      if (ok) status('Ingredients added to Grocery List.');
    });
  };
}

export function mountView(root, ctx) {
  const { list, controls, refresh, status } = frame(root, 'kitchen');
  const model = { offset: 0, page: 'Week' };
  const tabs = ['Week', 'Recipes', 'Grocery List'];
  controls.innerHTML = '<nav>' + tabs.map(name => '<button>' + name + '</button>').join('') + '</nav>';
  function render() {
    controls.querySelectorAll('button').forEach(button => button.setAttribute('aria-pressed', button.textContent === model.page));
    if (model.page === 'Week') list.innerHTML = planner(weekOf(new Date(), model.offset), model.meals, model.recipes);
    if (model.page === 'Grocery List') list.innerHTML = grocery(model.items);
    if (model.page !== 'Recipes') return;
    list.innerHTML = '<input type="search" aria-label="Search recipes" placeholder="Search recipes">' + editor() +
      '<div class="fb-grid">' + model.recipes.map(recipeCard).join('') + '</div>';
    list.querySelector('input').oninput = event => {
      for (const card of list.querySelectorAll('article')) {
        card.hidden = !card.textContent.toLowerCase().includes(event.target.value.toLowerCase());
      }
    };
  }
  controls.onclick = event => {
    if (!tabs.includes(event.target.textContent)) return;
    model.page = event.target.textContent;
    render();
  };
  const connection = connectFamily(ctx, tables => {
    model.meals = tables.meal_plans || [];
    model.recipes = tables.recipes || [];
    model.items = tables.grocery_list || [];
    render();
  }, status);
  wireKitchen(list, model, connection.save, render, status);
  refresh.onclick = connection.refresh;
  connection.start();
}
