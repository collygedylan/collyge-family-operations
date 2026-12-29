import { buildings, locationChange, stockTarget } from '../core/inventory-locations.js';
import { amountLabel, format } from '../engine/inventory-catalog.js';
import { escapeHtml as h } from './stockroom-icons.js';

export function locationPills(root, items, selected) {
  const counts = new Map(buildings.map(name => [name, 0]));
  for (const item of items) {
    for (const name of Object.keys(item.location_balances)) counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  if (selected && !counts.has(selected)) counts.set(selected, 0);
  const options = [['', items.length], ...buildings.map(name => [name, counts.get(name)])];
  root.querySelector('.sr-buildings').innerHTML = options.map(([name, count]) =>
    `<button data-building="${h(name)}" aria-pressed="${name === selected}">${h(name || 'All')} <span>${count}</span></button>`
  ).join('');
  return [...counts.keys()];
}

function selectPlace(label, name, options, selected) {
  const html = options.map(place =>
    `<option value="${h(place)}" ${place === selected ? 'selected' : ''}>${h(place)}</option>`);
  return `<label>${label}<select name="${name}" required>${html.join('')}</select></label>`;
}

function countField(label, name, value = '') {
  return `<label>${h(label)}<input type="number" name="${name}" value="${value}"
    min="0" step="any" inputmode="decimal" required></label>`;
}

function transferPanel({ names, item, target }) {
  const stocked = Object.keys(item.location_balances);
  const from = target.count ? target.name : stocked[0];
  const to = names.find(name => name !== from);
  return `<div class="sr-pair">${selectPlace('From', 'from', stocked, from)}
    ${selectPlace('To', 'to', names, to)}</div>
    <div class="sr-transfer">${countField('Amount', 'amount')}
      <button type="button" data-part="2">Half</button><button type="button" data-part="1">All</button></div>`;
}

function panelContent(state) {
  const { mode, names, item, target } = state;
  if (mode === 'transfer') return transferPanel(state);
  if (mode === 'breakdown') {
    const fields = names.map((name, i) => countField(name, 'count' + i, stockTarget(item, name).count));
    return '<div class="sr-pair">' + fields.join('') + '</div>';
  }
  const label = mode === 'increase' ? 'Increase by' : 'Decrease by';
  return `<div class="sr-pair">${selectPlace('Building', 'to', names, target.name)}
    <label>${label}<input name="delta" type="text" inputmode="decimal" required autocomplete="off"></label></div>`;
}

function command(state, values) {
  const { item, mode, names } = state;
  const ref = { id: item.id, updated_at: item.updated_at };
  if (state.move) return { ...ref, operation: 'move', to: state.move };
  if (mode === 'transfer') return { ...ref, operation: mode, from: values.from, to: values.to, amount: Number(values.amount) };
  if (mode === 'breakdown') {
    const location_balances = Object.fromEntries(names.map((name, i) => [name, Number(values['count' + i])]));
    return { ...ref, operation: mode, location_balances };
  }
  const text = values.delta.trim();
  const amount = Number(text);
  if (!/^\+?(?:\d+\.?\d*|\.\d+)$/.test(text) || !(amount > 0)) throw Error('Enter a positive quantity.');
  return { ...ref, operation: 'adjust', to: values.to, delta: mode === 'increase' ? amount : -amount };
}

const labels = { increase: 'Increase by', decrease: 'Decrease by', breakdown: 'Set breakdown', transfer: 'Transfer / Split' };
const actions = { increase: 'Add to stock', decrease: 'Subtract from stock', breakdown: 'Save breakdown', transfer: 'Transfer' };

function controls(item) {
  const buttons = buildings.map(name => `<button type="button" data-move="${name}"
    ${item.storage_location === name ? 'disabled' : ''}>${name}</button>`);
  const modes = Object.entries(labels).map(([key, text]) =>
    `<button type="button" data-operation="${key}" ${key === 'transfer' && !item.qty_on_hand ? 'disabled' : ''}>${text}</button>`);
  return `<div class="sr-stock-title"><strong>${h(item.name)}</strong>
    <p>${h(amountLabel(item.qty_on_hand, item.unit_label))} · ${h(item.storage_location)}</p></div>
    <div class="sr-move"><strong>Move all</strong><div>${buttons.join('')}</div></div>
    <div class="sr-actions" role="group" aria-label="Stock action">${modes.join('')}</div>
    <div class="sr-adjust"></div><output aria-live="polite"></output>`;
}

function preview(form, state) {
  const values = Object.fromEntries(new FormData(form));
  const output = form.querySelector('output');
  const field = form.elements.namedItem('amount') || form.elements.namedItem('delta');
  const count = stockTarget(state.item, values.from || values.to).count;
  if (field) {
    field.setCustomValidity('');
  }
  if (field && !field.value) {
    output.textContent = format(count) + ' in ' + (values.from || values.to);
    return;
  }
  try {
    const result = locationChange(state.item, command(state, values));
    output.textContent = 'New total · ' + amountLabel(result.quantity, state.item.unit_label) + ' · ' + result.location;
  } catch (error) {
    field?.setCustomValidity(error.message);
    output.textContent = error.message;
  }
}

function choose(form, state, mode) {
  state.mode = mode;
  form.querySelector('[role=alert]').textContent = '';
  form.querySelector('.sr-adjust').innerHTML = panelContent(state);
  form.querySelector('[type=submit]').textContent = actions[mode];
  for (const button of form.querySelectorAll('[data-operation]')) {
    button.setAttribute('aria-pressed', String(button.dataset.operation === mode));
  }
  preview(form, state);
}

function operate(form, state, key) {
  if (key.operation) return choose(form, state, key.operation);
  if (key.move) {
    state.move = key.move;
    form.noValidate = true;
    form.requestSubmit();
    form.noValidate = false;
    state.move = '';
    return;
  }
  const count = stockTarget(state.item, form.elements.namedItem('from').value).count;
  form.elements.namedItem('amount').value = count / Number(key.part);
  preview(form, state);
}

export function manageLocations(view, item, modal, quick) {
  const target = stockTarget(item, view.filter.location);
  const names = [...new Set([...buildings, ...Object.keys(item.location_balances), target.name])];
  const state = { item, target, names };
  modal(view, 'Manage Location & Quantity', controls(item), 'manageStock', actions.increase, fields => command(state, fields));
  const form = view.root.querySelector('dialog form');
  form.addEventListener('input', () => preview(form, state), true);
  form.onchange = () => preview(form, state);
  form.onclick = event => {
    const button = event.target.closest('[data-operation],[data-move],[data-part]');
    if (!button) return;
    event.stopPropagation();
    operate(form, state, button.dataset);
  };
  choose(form, state, 'increase');
  if (quick) form.elements.namedItem('delta').focus();
}
