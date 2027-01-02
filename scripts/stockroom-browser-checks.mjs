import { stockEntry, measureKeypad } from './field-keypad-browser-checks.mjs';
import { checkBuildings } from './stockroom-location-checks.mjs';
import assert from 'node:assert/strict';
import { setTimeout as wait } from 'node:timers/promises';

async function prepareLegacyStock() {
  const { savedLogin } = await import('./src/core/family-auth.js');
  const { inventorySnapshot } = await import('./src/core/inventory-store.js');
  const { blueprint } = await import('./src/core/seed-blueprint-data.js');
  const { url, username } = savedLogin();
  const key = 'collyge.data.v1.' + url + ':' + username + ':snapshot';
  const tables = structuredClone(blueprint());
  const items = inventorySnapshot().items.slice(0, 63);
  for (const row of items) {
    delete row.location_balances;
    delete row.quantity;
    delete row.location;
  }
  items[0].id = crypto.randomUUID();
  items[1].stock_photo_url = null;
  items[1].photo_status = 'NONE';
  items[2].stock_photo_url += '0';
  items[1].qty_on_hand = 78;
  items[1].storage_location = 'Legacy rack';
  const prefix = 'stockroom_inventory_items_';
  tables.App_Settings.push(...items.map(row => ({ key: prefix + row.id, value: JSON.stringify(row) })));
  localStorage.setItem(key, JSON.stringify({ tables, lastSync: new Date() }));
  sessionStorage.setItem('legacy-stock:' + username, JSON.stringify(tables));
  return location.origin + location.pathname + '?stock-upgrade=1#home';
}

async function verifySyncedCards() {
  const { getSnapshot, syncNow } = await import('./src/core/cfo-data-client.js');
  const { inventorySnapshot } = await import('./src/core/inventory-store.js');
  const { reads, writes } = window.stockUpgrade;
  await syncNow();
  const catalog = inventorySnapshot().items;
  const added = catalog.slice(63);
  if (added.slice(0, 27).at(-1)?.model_number !== 'DSVT3R770' || added.length !== 48) {
    throw Error('Incomplete Batch 2 or Batch 3 audit');
  }
  const prefix = 'stockroom_inventory_items_';
  const rows = getSnapshot().App_Settings.filter(row => row.key.startsWith(prefix));
  const saved = JSON.parse(rows.find(row => row.key === prefix + catalog[1].id).value);
  if (saved.qty_on_hand !== 78 || saved.storage_location !== 'Legacy rack') throw Error('Lost legacy edits');
  if (reads[0] !== 63 || reads.at(-1) !== 111 || rows.length !== 111) throw Error('Unexpected sync reads ' + reads);
  const repaired = [...added, catalog[1], catalog[2]];
  if (writes.length !== 1 || writes[0].length !== 111 || new Set(writes[0]).size !== 111 || !repaired.every(item => writes[0].includes(prefix + item.id))) {
    throw Error('Expected 63 migrations including two photo repairs and 27 Batch 2 + 21 Batch 3 SKUs');
  }
  const photos = new Map(rows.map(row => [row.key, JSON.parse(row.value).stock_photo_url]));
  if (!repaired.every(item => photos.get(prefix + item.id) === item.stock_photo_url)) throw Error('Wrong Sheets photo');
  for (let i = 0; i < 100; i++) {
    const cards = document.querySelectorAll('.sr-grid .sr-product');
    const ids = new Set([...cards].map(node => node.dataset.id));
    const total = document.querySelector('.sr-totals')?.textContent;
    const home = document.querySelector('[data-stock-tab=ALL] small')?.textContent;
    const spade = catalog.find(row => row.model_number === 'TRS-5CF-K 35251');
    if (home === '111 SKUs' && total?.includes('111 Items') && cards.length === 111 && ids.size === 111 &&
        ids.has(spade.id) && added.every(item => ids.has(item.id))) return true;
    await new Promise(resolve => requestAnimationFrame(resolve));
  }
  throw Error('Missing upgraded Dashboard count, Stock Room total or Batch 2 or Batch 3 cards');
}

async function verifyLocationPhotos(location, count) {
  const chip = document.querySelector('.sr-buildings [data-building="' + location + '"]');
  if (chip?.querySelector('span').textContent !== String(count)) throw Error('Wrong building count for ' + location);
  chip.click();
  if (document.querySelector('.sr-filters [name=location]').value !== location) throw Error('Unsynced location filter');
  const grid = document.querySelector('.sr-grid');
  for (let i = 0; i < 90 && grid.querySelector('template'); i++) {
    await new Promise(resolve => requestAnimationFrame(resolve));
  }
  const cards = [...grid.querySelectorAll('.sr-product')];
  const photos = cards.map(card => card.querySelector('.sr-photo img'));
  const buttons = card => [...card.querySelectorAll('[data-reorder]')].map(button => button.dataset.reorder);
  if (cards.some(card => buttons(card).join() !== 'lowes,amazon,walmart')) throw Error('Reorder links missing');
  const original = window.open;
  const launched = [];
  try {
    window.open = url => launched.push(new URL(url).hostname);
    for (const button of cards[0].querySelectorAll('[data-reorder]')) button.click();
    if (launched.join() !== 'www.lowes.com,www.amazon.com,www.walmart.com') throw Error('Reorder dispatch failed');
  } finally {
    window.open = original;
  }
  if (cards.length !== count || grid.querySelector('.sr-photo svg') || photos.some(img => !img)) {
    throw Error('Missing product photo in ' + (location || 'Stock Room') + ' ' + cards.length);
  }
  if (location && cards.some(card => card.querySelector('.sr-location span').textContent.trim() !== location)) {
    throw Error('Location filter failed');
  }
  for (const img of photos) img.loading = 'eager';
  await Promise.all(photos.map(img => img.decode()));
  const sources = new Set(photos.map(img => img.currentSrc));
  if (sources.size !== count || photos.some(img => !img.complete || img.naturalWidth <= 64 ||
      !img.currentSrc.endsWith('.webp?v=08'))) throw Error('Invalid loaded WebP in ' + location);
}

async function checkBulkIncrease() {
  const { syncNow } = await import('./src/core/cfo-data-client.js');
  const { data, writes } = window.stockUpgrade;
  const get = selector => document.querySelector('.stockroom ' + selector);
  const find = () => data.App_Settings.find(row => row.value.includes('1984-10'));
  const prior = find();
  const item = JSON.parse(prior.value);
  if (item.quantity !== 71) throw Error('Missing one-time spike adjustment');
  const selector = '[data-id="' + item.id + '"]';
  const search = get('[type=search]');
  search.value = '1984-10';
  search.dispatchEvent(new Event('input'));
  const button = get(selector + ' .sr-open');
  button.scrollIntoView({ block: 'center' });
  button.click();
  get(selector + ' [data-bulk]').click();
  const input = get('dialog[open] [name=delta]');
  for (const invalid of ['0', '-1', '']) {
    input.value = invalid;
    input.dispatchEvent(new Event('input'));
    if (input.checkValidity()) throw Error('Accepted invalid delta');
  }
  input.value = '+8';
  input.dispatchEvent(new Event('input'));
  const total = item.qty_on_hand + 8;
  if (!get('dialog output').textContent.includes(total + ' stakes')) throw Error('Missing bulk preview');
  const count = writes.length;
  input.form.requestSubmit();
  await syncNow();
  const saved = find();
  if (writes.length !== count + 1 || writes.at(-1).length !== 1 || JSON.parse(saved.value).qty_on_hand !== total) {
    throw Error('Expected one +8 write');
  }
  data.App_Settings = data.App_Settings.map(row => row.key === prior.key ? prior : row);
  await syncNow();
  const card = get(selector);
  if (get('dialog[open]') || search.value !== '1984-10' || get('[name=location]').value !== 'Wood Shop' ||
      !card || !card.offsetWidth || card.querySelector('.sr-step b').textContent !== String(total)) {
    throw Error('Filtered card disappeared or quantity reverted on stale sync');
  }
  data.App_Settings = data.App_Settings.map(row => row.key === saved.key ? saved : row);
  await syncNow();
  if (writes.length !== count + 1 || document.querySelectorAll(selector).length !== 1 ||
      get(selector + ' .sr-step b').textContent !== String(total)) throw Error('Missing or duplicated adjustment');
  if (!get(selector + ' [data-specs]')) get(selector + ' [data-edit]').click();
  get(selector + ' [data-specs]').click();
  get('dialog[open] form').requestSubmit();
  if (!get(selector) || get('[type=search]').value !== '1984-10' ||
      get('[name=location]').value !== 'Wood Shop') throw Error('Drawer save reset the active filter');
  await syncNow();
}

export async function verifyStockUpgrade(device, send, run, openRoute) {
  const url = await run(prepareLegacyStock);
  await send('Page.navigate', { url });
  for (let i = 0; i < 120; i++) {
    await wait(35);
    const ready = await run(target => location.href === target && window.stockUpgrade?.writes.length > 0, url);
    if (!ready) continue;
    await run(openRoute, 'stockroom');
    assert(await run(verifySyncedCards));
    const ms = await run(measureKeypad, false);
    console.log(device + ' | Stock max advance ' + ms + ' ms, 0px shift');
    await run(stockEntry);
    await run(verifyLocationPhotos, '', 111);
    await run(verifyLocationPhotos, 'Barn', 16);
    await run(verifyLocationPhotos, 'Wood Shop', 85);
    await run(checkBulkIncrease);
    await checkBuildings(send, run);
    await run(openRoute, 'home');
    console.log(device + ' | persisted 63 -> 90 + 21 cards, photos, Wood Shop, Dashboard and filtered +8 after stale sync, moves and splits after reload verified');
    return;
  }
  throw Error('Legacy Stock Room did not sync on boot');
}

export async function studioChecks(device) {
  const root = document.querySelector('.stockroom');
  const get = selector => root.querySelector(selector);
  const background = (selector, color) => {
    const actual = getComputedStyle(get(selector)).backgroundColor;
    if (actual !== color) throw Error(device + ' ' + selector + ' wrong background ' + actual);
  };
  if (document.querySelector('.hero [href="#stockroom"]')) throw Error('Inventory button still present');
  if (!document.querySelector('#menu-links [href="#stockroom"]')) {
    throw Error('Missing inventory navigation');
  }
  for (const selector of ['.sr-pills', '.sr-depts', '.sr-chips']) {
    background(selector + ' [aria-pressed=true]', 'rgb(185, 28, 28)');
  }
  background('[data-intake]', 'rgb(185, 28, 28)');
  background('.sr-product', 'rgba(22, 11, 14, 0.84)');
  background('.sr-photo', 'rgb(255, 255, 255)');
  const photos = () => [...root.querySelectorAll('.sr-grid .sr-photo img')];
  for (let n = 0; n < 60 && root.querySelector('.sr-grid template'); n++) await new Promise(resolve => requestAnimationFrame(resolve));
  const images = photos();
  if (root.querySelectorAll('.sr-grid .sr-product').length !== 111 ||
      get('.sr-photo svg')) throw Error('Unexpected product fallback');
  if (images.length !== 111 || new Set(images.map(img => img.src)).size !== 111) {
    throw Error('Expected 111 distinct studio photos');
  }
  for (const [i, img] of images.entries()) {
    const style = getComputedStyle(img);
    if (style.objectFit !== 'contain' || style.padding !== '5px') throw Error('Bad studio pad');
    if (img.loading !== (i < 8 ? 'eager' : 'lazy') || img.decoding !== 'async') throw Error('Bad photo priority');
    if (!img.src.endsWith('.webp?v=08')) throw Error('Expected WebP');
    img.scrollIntoView({ block: 'center' });
    await new Promise(resolve => requestAnimationFrame(resolve));
    await img.decode();
    if (!img.complete || img.naturalWidth !== 480 || img.naturalHeight !== 480) throw Error('Invalid studio raster');
  }
  images[0].scrollIntoView({ block: 'center' });
  background('.sr-search', 'rgba(31, 15, 19, 0.9)');
  background('.sr-bottom', 'rgba(22, 11, 14, 0.84)');
  const border = getComputedStyle(get('.sr-step button'));
  if (!parseInt(border.borderWidth) || border.borderColor !== 'rgb(185, 28, 28)') throw Error('Quantity button border');
  get('[data-options]').click();
  const button = get('[data-backfill]');
  if (!button.offsetWidth || !button.textContent.includes('Generate Missing Photos (')) throw Error('Missing photo action');
  if (!button.disabled || !button.textContent.includes('(0)')) throw Error('Unexpected missing photos');
  get('[data-options]').click();
}

export function catalogChecks(device) {
  const root = document.querySelector('.stockroom');
  const get = selector => root.querySelector(selector);
  const click = selector => get(selector).click();
  const count = () => root.querySelectorAll('.sr-product').length;
  const verify = (ok, label) => {
    if (!ok) throw Error('Inventory ' + device + ' ' + label);
  };
  const columns = getComputedStyle(get('.sr-grid')).gridTemplateColumns.split(' ').length;
  verify(columns === (device === 'phone' ? 1 : 2), 'card columns');
  verify(!document.querySelector('#workspace-menu').offsetWidth, 'workspace drawer overlap');
  verify(get('.sr-bottom').children.length === 7 && get('.sr-bottom').offsetHeight > 0, 'bottom navigation');
  verify(get('.sr-pills').scrollWidth <= get('.sr-pills').clientWidth + 1, 'clipped top pills');
  click('[data-page=HOLIDAY_DECOR]');
  verify(get('.sr-totals').textContent.includes('606.8 ft') && get('.sr-totals').textContent.includes('50 ft'), 'footage');
  click('[data-page=TOOLS]');
  get('input[type=search]').value = 'Avanti';
  get('input[type=search]').dispatchEvent(new Event('input'));
  verify(count() === 1, 'instant search');
  const id = get('[data-edit]').dataset.edit;
  click('[data-page=SUPPLIES]');
  click('[data-dept^="Paint"]');
  const chip = [...root.querySelectorAll('[data-aisle]')].find(node => node.textContent.includes('Paint Guns'));
  chip.click();
  verify(count() === 1 && get('[data-edit]').dataset.edit === id && get('.sr-cross').textContent.includes('Tools'), 'cross listing');
  click('[data-intake]');
  let mode;
  root.addEventListener('inventory:intake', event => {
    event.preventDefault();
    mode = event.detail.mode;
  }, { once: true });
  click('dialog [data-mode=rapid]');
  verify(mode === 'rapid' && !get('dialog').open, 'camera hook');
  click('[data-new-aisle]');
  get('[name=subcategory]').value = 'Shelf ' + device;
  get('form').requestSubmit();
  verify(get('[data-aisle][aria-pressed=true]').textContent.includes(device), 'new aisle');
  click('[data-options]');
  click('.sr-options [data-mode=manual]');
  get('[name=name]').value = 'Sealant ' + device;
  get('[name=qty_on_hand]').value = 4;
  get('form').requestSubmit();
  verify(count() === 1 && get('.sr-step b').textContent === '4', 'manual entry');
  click('[data-edit]');
  click('[data-specs]');
  get('[name=storage_location]').value = 'Paint Shelf';
  get('[name=notes]').value = 'Waterproof';
  get('form').requestSubmit();
  verify(get('.sr-location').textContent.includes('Paint Shelf'), 'drawer save');
  verify(get('.sr-photo svg') && !get('.sr-photo img'), 'missing manual item fallback');
  verify(getComputedStyle(get('.sr-photo')).backgroundColor === 'rgb(36, 30, 32)', 'fallback pad');
  click('[data-options]');
  const action = get('[data-backfill]');
  verify(!action.disabled && action.textContent.includes('(1)'), 'one more manual photo missing');
  action.click();
  const message = 'Add OPENAI_API_KEY or GEMINI_API_KEY to .env and start the local server to auto-generate studio stock photos, or tap any item card to upload a photo.';
  verify(get('.sr-note').textContent === message, 'missing setup guidance');
}

export function projectChecks(device) {
  const root = document.querySelector('.stockroom');
  const get = selector => root.querySelector(selector);
  const click = selector => get(selector).click();
  const verify = (ok, label) => {
    if (!ok) throw Error('Project ' + device + ' ' + label);
  };
  const item = get('[data-edit]').dataset.edit;
  click('[data-page=PROJECTS]');
  click('[data-project]');
  get('[name=title]').value = 'Test shelf ' + device;
  get('form').requestSubmit();
  const project = [...root.querySelectorAll('.sr-project')].find(row => row.querySelector('h3').textContent.endsWith(device));
  const id = project.querySelector('[data-require]').dataset.require;
  click('[data-require="' + id + '"]');
  const select = get('[name=inventory_item_id]');
  select.value = item;
  select.dispatchEvent(new Event('change'));
  verify(get('[name=is_consumable]').checked, 'supply default');
  get('[name=required_qty]').value = 5;
  get('form').requestSubmit();
  verify(!get('[data-start]') && get('progress').value === 0, 'incomplete BOM');
  click('[data-page=SUPPLIES]');
  const card = '[data-id="' + item + '"]';
  click(card + ' [data-delta="1"]');
  verify(get('.sr-banner b')?.textContent.endsWith(device), 'missing banner');
  const tabs = get('.sr-pills');
  verify(tabs.scrollWidth <= tabs.clientWidth + 1, 'ready count clips navigation');
  for (const button of tabs.children) {
    verify(button.scrollWidth <= button.clientWidth + 1, 'clipped tab ' + button.dataset.page);
  }
  verify(get('.sr-banner>div').getBoundingClientRect().bottom <= get('.sr-bottom').getBoundingClientRect().top, 'overlapping banner');
  click(card + ' [data-delta="-1"]');
  verify(!get('[data-start]'), 'missing demotion');
  click(card + ' [data-delta="1"]');
  click('.sr-banner [data-start]');
  verify(get(card + ' b').textContent === '0' && !get('[data-start]'), 'stock deduction');
  click('[data-page=PROJECTS]');
  click('[data-complete="' + id + '"]');
  verify(!get('[data-complete]'), 'completion');
  click('[data-page=SUPPLIES]');
  verify(get(card + ' b').textContent === '0', 'completion balance');
  return item;
}

export function restoredItem(id) {
  const root = document.querySelector('.stockroom');
  root.querySelector('[data-page=SUPPLIES]').click();
  const row = root.querySelector('[data-id="' + id + '"]');
  if (row?.querySelector('.sr-step b').textContent !== '0') throw Error('Stock did not survive remount');
  row.querySelector('[data-edit]').click();
  root.querySelector('[data-id="' + id + '"] [data-specs]').click();
  if (root.querySelector('[name=notes]').value !== 'Waterproof') throw Error('Lost item specs');
  root.querySelector('[data-close]').click();
}
