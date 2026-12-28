import { newId } from '../core/uuid.js';
import { escapeHtml as h, icon } from './stockroom-icons.js';
import { format, tabs } from '../engine/inventory-catalog.js';

function options(rows, value) {
  return rows.map(([id, label]) =>
    `<option value="${h(id)}" ${id === value ? 'selected' : ''}>${h(label)}</option>`).join('');
}

function lineCard(data, line) {
  const names = data.items.map(row => [row.id, row.name]);
  const categories = data.categories.map(row => [row.id, [tabs[row.top_tab], row.department, row.subcategory].join(' › ')]);
  return `<section class="sr-line">
    <div class="sr-line-head"><label class="sr-checkfield">
      <input type="checkbox" name="include" ${line.is_inventory_candidate ? 'checked' : ''}>
      ${h(line.raw_line_text || 'Include purchase')}</label>
      <button type="button" data-drop aria-label="Remove line">${icon('Close', 17)}</button></div>
    <label>Product<input name="product" maxlength="180" value="${h(line.clean_product_name)}"></label>
    <label>Match<select name="match"><option value="">New inventory item</option>
      ${options(names, line.matched_existing_item_id)}</select></label>
    <div class="sr-line-numbers">
      <label>Qty<input name="qty" type="number" min="0" step="any" value="${h(line.qty_purchased)}"></label>
      <label>Unit price<input name="price" type="number" min="0" step="any" value="${h(line.unit_price)}"></label>
      <label>Code<input name="code" maxlength="90" value="${h(line.item_or_upc_code)}"></label>
    </div>
    <label>Aisle<select name="aisle">${options(categories, line.suggested_category_id)}</select></label>
    <output></output></section>`;
}

function readLine(row, data) {
  const value = name => row.querySelector('[name=' + name + ']').value.trim();
  const match = data.items.find(item => item.id === value('match'));
  const aisle = value('aisle');
  return {
    raw_line_text: row.querySelector('.sr-checkfield').textContent.trim(), clean_product_name: value('product'),
    item_or_upc_code: value('code') || null, qty_purchased: Number(value('qty')),
    unit_price: value('price') ? Number(value('price')) : null, suggested_category_id: aisle,
    matched_existing_item_id: match?.id ?? null, is_inventory_candidate: true,
    override_aisle: Boolean(match && match.primary_category_id !== aisle)
  };
}

function totals(checklist, data) {
  const running = new Map();
  for (const row of checklist.querySelectorAll('.sr-line')) {
    const selected = row.querySelector('[name=include]').checked;
    row.dataset.excluded = String(!selected);
    const line = readLine(row, data);
    const item = data.items.find(entry => entry.id === line.matched_existing_item_id);
    const label = row.querySelector('[name=aisle]').selectedOptions[0].text;
    const qty = line.qty_purchased;
    const start = running.get(item?.id) ?? item?.qty_on_hand ?? 0;
    const after = start + qty;
    if (selected && item) running.set(item.id, after);
    const summary = item ? `${item.name} · Qty ${format(start)} → ${format(after)} (+${format(qty)})` : 'New → ' + label;
    row.querySelector('output').textContent = selected ? summary : 'Excluded';
  }
}

function addLine(list, data, line) {
  const supply = data.categories.find(row => row.top_tab === 'SUPPLIES');
  const blank = { is_inventory_candidate: true, qty_purchased: 1, suggested_category_id: supply?.id };
  list.insertAdjacentHTML('beforeend', lineCard(data, line ?? blank));
}

function bindChecklist(form, data, list) {
  form.oninput = event => {
    if (event.target.name === 'match') {
      const item = data.items.find(entry => entry.id === event.target.value);
      const row = event.target.closest('.sr-line');
      if (item) {
        row.querySelector('[name=aisle]').value = item.primary_category_id;
        row.querySelector('[name=product]').value = item.name;
      }
    }
    totals(list, data);
  };
  form.onclick = event => {
    if (event.target.closest('[data-add-line]')) {
      addLine(list, data);
      list.lastElementChild.querySelector('[name=product]').focus();
    }
    event.target.closest('[data-drop]')?.closest('.sr-line').remove();
    totals(list, data);
  };
}

async function confirm(form, view, id, url) {
  const lines = [...form.querySelectorAll('.sr-line')].filter(row => row.querySelector('[name=include]').checked);
  const input = {
    transactionId: id, receiptImageUrl: url, vendor: form.elements.vendor.value.trim(),
    purchase_date: form.elements.date.value, line_items: lines.map(row => readLine(row, view.data))
  };
  const created = await view.adapter.dispatch('importReceipt', input);
  view.queue.previews(created);
  view.message('Imported ' + lines.length + ' receipt lines. ' + created.length + ' new items.');
}

export function showReceipt(dialog, view, receipt, url, photo) {
  const id = newId();
  dialog.className = 'sr-receipt';
  dialog.innerHTML = `<form><div class="sr-dialog-head"><h2>Receipt Import Checklist</h2>
    <button type="button" data-exit aria-label="Close">${icon('Close')}</button></div>
    <div class="sr-fields">
      <details><summary>View original receipt</summary><img class="sr-original" alt="Original receipt" src="${h(photo)}"></details>
      <p>${receipt.manual ? 'Manual review. Enter or check each purchase.' : 'Check the matches and exclude any non-inventory purchases.'}</p>
      <div class="sr-pair"><label>Vendor<input name="vendor" maxlength="100" value="${h(receipt.vendor)}"></label>
        <label>Purchase date<input name="date" type="date" value="${h(receipt.purchase_date)}"></label></div>
      <div class="sr-lines"></div><button type="button" data-add-line>+ Add line</button>
    </div><div class="sr-footer"><p role="alert"></p>
      <button type="submit" class="sr-primary">Confirm Receipt Import</button></div></form>`;
  const form = dialog.querySelector('form');
  const list = form.querySelector('.sr-lines');
  for (const line of receipt.line_items) addLine(list, view.data, line);
  if (!list.children.length) addLine(list, view.data);
  totals(list, view.data);
  bindChecklist(form, view.data, list);
  form.onsubmit = async event => {
    event.preventDefault();
    if (form.dataset.busy) return;
    form.dataset.busy = 'true';
    const button = form.querySelector('[type=submit]');
    button.disabled = true;
    try {
      await confirm(form, view, id, url);
      dialog.close();
    } catch (error) {
      form.querySelector('[role=alert]').textContent = error.message;
      delete form.dataset.busy;
      button.disabled = false;
    }
  };
}
