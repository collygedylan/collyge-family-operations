import { amountLabel, tabs, units, visibleCategories } from '../engine/inventory-catalog.js';
import { findRow, quantity } from '../engine/project-readiness.js';
import { escapeHtml as h, icon } from './stockroom-icons.js';
import { intakeOptions } from './stockroom-catalog.js';
import { openCapture } from './stockroom-intake.js';
import { photoControls, wirePhotoControls } from './item-photos.js';

const numbers = {
  bulb_count: 'Bulbs', wattage: 'Watts', amperage: 'Amps', max_connect_sets: 'Max linked sets',
  voltage: 'Volts', lighted_length_ft_each: 'Lighted feet each', sets_per_box: 'Sets per box', pieces_per_box: 'Pieces per box'
};
const strings = { wire_color: 'Wire color', color_or_finish: 'Color or finish', size_or_volume: 'Size or volume', notes: 'Notes' };

function field(label, name, value, attrs = '') {
  const limit = name.endsWith('_url') ? 2048 : 250;
  return `<label>${label}<input name="${name}" value="${h(value)}" maxlength="${limit}" ${attrs}></label>`;
}

function numeric(label, name, value, min = '0', required = false) {
  return field(label, name, value, `type="number" min="${min}" step="any" inputmode="decimal" ${required ? 'required' : ''}`);
}

function select(label, name, options, value) {
  const list = options.map(([id, title]) => `<option value="${h(id)}" ${value === id ? 'selected' : ''}>${h(title)}</option>`);
  return `<label>${label}<select name="${name}" required>${list.join('')}</select></label>`;
}

function check(name, label, checked) {
  return `<label class="sr-checkfield"><input type="checkbox" name="${name}" ${checked ? 'checked' : ''}>${label}</label>`;
}

function unitField(value) {
  return select('Unit', 'unit_label', units.map(unit => [unit, unit]), value ?? 'units');
}

function categoryOptions(categories) {
  return categories.map(row => [row.id, [tabs[row.top_tab], row.department, row.subcategory].join(' › ')]);
}

function classifications(view, item) {
  const options = categoryOptions(view.data.categories);
  const primary = item.primary_category_id ?? visibleCategories(view.catalog, view.filter)[0]?.id;
  const cross = options.map(([id, label]) =>
    `<label class="sr-checkfield"><input type="checkbox" name="cross" value="${h(id)}"
      ${item.cross_listed_category_ids?.includes(id) ? 'checked' : ''}>${h(label)}</label>`);
  return select('Primary department and aisle', 'primary_category_id', options, primary) +
    `<details><summary>Cross-listed aisles (${item.cross_listed_category_ids?.length ?? 0})</summary>
      <div class="sr-cross-list">${cross.join('')}</div></details>`;
}

function specifications(specs) {
  const numericFields = Object.entries(numbers).map(([name, label]) => numeric(label, name, specs[name]));
  const textFields = Object.entries(strings).map(([name, label]) => field(label, name, specs[name]));
  const choices = [['unknown', 'Unknown'], ['true', 'Yes'], ['false', 'No']];
  return `<details><summary>Specifications</summary><div class="sr-pair">
    ${textFields.join('')}${numericFields.join('')}${select('Battery included', 'battery_included', choices, String(specs.battery_included))}
    </div></details>`;
}

function itemFields(view, item) {
  return `${item.id || item.intake ? photoControls(item) : ''}
    ${field('Item name', 'name', item.name, 'required autofocus')}
    <div class="sr-pair">${numeric('Quantity on hand', 'qty_on_hand', item.qty_on_hand ?? 1, '0', true)}${unitField(item.unit_label)}</div>
    ${field('Storage location', 'storage_location', item.storage_location ?? 'Wood Shop')}
    ${classifications(view, item)}
    <div class="sr-pair">${field('Brand', 'brand', item.brand)}${field('Item #', 'item_number', item.item_number)}
      ${field('Model #', 'model_number', item.model_number)}${field('UPC', 'upc', item.upc)}</div>
    ${numeric('Length per unit (ft)', 'length_ft_each', item.length_ft_each)}
    ${specifications(item.specs_json ?? {})}
    <details><summary>Photo settings</summary>
      ${field('Studio photo URL', 'stock_photo_url', item.stock_photo_url)}
      ${field('Original photo URL', 'raw_photo_url', item.raw_photo_url)}
      ${check('use_raw', 'Prefer original photo', item.photo_status === 'USE_RAW')}
    </details>`;
}

function readSpecs(values, original) {
  const specs = { ...original };
  for (const key of Object.keys(numbers)) {
    if (values[key]) specs[key] = quantity(values[key], true);
    else delete specs[key];
  }
  for (const key of Object.keys(strings)) {
    if (values[key].trim()) specs[key] = values[key].trim();
    else delete specs[key];
  }
  if (values.battery_included === 'unknown') delete specs.battery_included;
  else specs.battery_included = values.battery_included === 'true';
  return specs;
}

function plannedFields(data) {
  const options = categoryOptions(data.categories.filter(row => row.top_tab === 'SUPPLIES'));
  return `<p>Creates a supply with zero on hand.</p>${field('Supply name', 'name', '', 'required autofocus')}
    ${select('Supply aisle', 'primary_category_id', options)}${unitField()}`;
}

function requirementFields(data, line, planned) {
  const items = data.items.map(item => [item.id, item.name + ' (' + amountLabel(item.qty_on_hand, item.unit_label) + ')']);
  items.sort((a, b) => a[1].localeCompare(b[1]));
  const pick = select('Inventory item', 'inventory_item_id', items, line?.inventory_item_id);
  const controls = planned ? plannedFields(data) : pick;
  return controls + numeric('Required quantity', 'required_qty', line?.required_qty ?? 1, '0', true) +
    check('is_consumable', 'Consumable • deduct when starting', planned || line?.is_consumable);
}

function bindRequirement(dialog, data, line) {
  const pick = dialog.querySelector('[name=inventory_item_id]');
  if (!pick) return;
  pick.disabled = Boolean(line);
  pick.onchange = () => {
    const item = findRow(data.items, pick.value);
    const category = findRow(data.categories, item.primary_category_id);
    dialog.querySelector('[name=is_consumable]').checked = category.top_tab === 'SUPPLIES';
  };
  if (!line) pick.onchange();
}

function aisleFields(view) {
  const parents = [...view.catalog.departments.keys()].map(name => {
    const parent = view.catalog.categories.find(row => row.department === name);
    return [parent.id, name];
  });
  const selected = parents.find(([, name]) => name === view.filter.department);
  return select('Department', 'parent', parents, selected?.[0]) + field('Aisle name', 'subcategory', '', 'required autofocus');
}

function modal(view, title, content, action, button, transform = fields => fields) {
  const dialog = view.root.querySelector('dialog');
  dialog.classList.toggle('sr-drawer', action === 'saveItem');
  const save = action ? `<button type="submit" class="sr-primary">${button}</button>` : '';
  dialog.innerHTML = `<form>
    <div class="sr-dialog-head"><h2 id="sr-dialog-title">${h(title)}</h2>
      <button type="button" data-close aria-label="Close">${icon('Close')}</button></div>
    <div class="sr-fields">${content}</div>
    <div class="sr-footer"><p role="alert"></p>${save}</div></form>`;
  dialog.querySelector('form').onsubmit = async event => {
    event.preventDefault();
    const submit = event.currentTarget.querySelector('[type=submit]');
    if (!submit || submit.disabled) return;
    submit.disabled = true;
    try {
      const form = new FormData(event.currentTarget);
      const input = transform(Object.fromEntries(form), form);
      const receipt = view.dispatch(action, input);
      const result = receipt?.then ? await receipt : receipt;
      if (input.intake) view.queue.clean(result);
      dialog.close();
      view.saved(action, result, input);
    } catch (error) {
      dialog.querySelector('[role=alert]').textContent = error.message;
    } finally {
      submit.disabled = false;
    }
  };
  if (!dialog.open) dialog.showModal();
}

export function itemModal(view, item, manual = false) {
  const title = item.intake ? 'Review item' : item.id ? 'Item details' : 'Manual Entry';
  const matched = item.id ? '<p>Existing item matched. Saving replaces its on-hand count.</p>' : '';
  const info = item.intake ? matched + (manual ? '<p>Manual review. Verify the details before saving.</p>' : '') : '';
  modal(view, title, info + itemFields(view, item), 'saveItem', 'Save item', (fields, form) => ({
    ...fields, id: item.id, updated_at: item.updated_at, use_raw: form.has('use_raw'), cross_listed_category_ids: form.getAll('cross'),
    specs_json: readSpecs(fields, item.specs_json), intake: item.intake
  }));
  if (item.id || item.intake) wirePhotoControls(view, item);
}

function intake(view, mode) {
  if (mode === 'manual') return itemModal(view, {});
  const detail = { mode, categories: structuredClone(view.data.categories), signal: view.signal };
  const request = new CustomEvent('inventory:intake', { detail, bubbles: true, cancelable: true });
  view.root.querySelector('dialog').close();
  if (!view.root.dispatchEvent(request)) return;
  openCapture(view, mode);
}

function increaseModal(view, id) {
  const item = findRow(view.data.items, id);
  const amount = value => h(amountLabel(value, item.unit_label));
  const content = `<strong>${h(item.name)}</strong><p>On hand · ${amount(item.qty_on_hand)}</p>
    ${field('Increase by', 'delta', '', 'type="number" step="1" min="1" inputmode="numeric" required autofocus')}
    <output aria-live="polite"></output>`;
  modal(view, 'Increase stock', content, 'step', 'Add to stock', fields => {
    const delta = Number(fields.delta);
    if (!Number.isSafeInteger(delta) || delta < 1) throw Error('Enter a positive whole number.');
    return { id, delta };
  });
  const dialog = view.root.querySelector('dialog');
  const input = dialog.querySelector('[name=delta]');
  input.max = String(Math.floor(Number.MAX_SAFE_INTEGER - item.qty_on_hand));
  input.oninput = () => {
    const total = item.qty_on_hand + input.valueAsNumber;
    dialog.querySelector('output').textContent = input.validity.valid
      ? 'New total · ' + amountLabel(total, item.unit_label) : '';
  };
}

export function openForm(view, dataset) {
  if (dataset.increase) return increaseModal(view, dataset.increase);
  const { edit, mode, require, plan, line } = dataset;
  if (mode) return intake(view, mode);
  if (edit) return itemModal(view, findRow(view.data.items, edit));
  if ('intake' in dataset) return modal(view, 'Quick Intake', intakeOptions());
  if ('newAisle' in dataset) return modal(view, 'New Aisle', aisleFields(view), 'newAisle', 'Create aisle');
  if ('project' in dataset) {
    const fields = field('Project title', 'title', '', 'required autofocus') + field('Description', 'description', '');
    return modal(view, 'New Project', fields, 'createProject', 'Create project');
  }
  if (!require && !plan && !line) return;
  const row = line ? findRow(view.data.requirements, line) : null;
  const title = plan ? 'Plan a supply' : row ? 'Edit requirement' : 'Add requirement';
  modal(view, title, requirementFields(view.data, row, plan), 'requirement', 'Save requirement', fields => ({
    ...fields, project_id: require || plan || row.project_id, planned: Boolean(plan), is_consumable: Boolean(fields.is_consumable),
    inventory_item_id: row?.inventory_item_id ?? fields.inventory_item_id
  }));
  bindRequirement(view.root.querySelector('dialog'), view.data, row);
}
