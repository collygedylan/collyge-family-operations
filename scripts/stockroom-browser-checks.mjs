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
  items[0].id = crypto.randomUUID();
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
  const prefix = 'stockroom_inventory_items_';
  const rows = getSnapshot().App_Settings.filter(row => row.key.startsWith(prefix));
  const saved = JSON.parse(rows.find(row => row.key === prefix + catalog[1].id).value);
  if (saved.qty_on_hand !== 78 || saved.storage_location !== 'Legacy rack') throw Error('Lost legacy edits');
  if (reads[0] !== 63 || reads.at(-1) !== 90 || rows.length !== 90) throw Error('Unexpected sync reads ' + reads);
  if (writes.length !== 1 || writes[0].length !== 27 || !added.every(item => writes[0].includes(prefix + item.id))) {
    throw Error('Expected one missing-only batch of 27');
  }
  for (let i = 0; i < 100; i++) {
    const cards = document.querySelectorAll('.sr-grid .sr-product');
    const ids = new Set([...cards].map(node => node.dataset.id));
    const total = document.querySelector('.sr-totals')?.textContent;
    const home = document.querySelector('[data-stock-tab=ALL] small')?.textContent;
    const spade = catalog.find(row => row.model_number === 'TRS-5CF-K 35251');
    if (home === '90 SKUs' && total?.includes('90 Items') && cards.length === 90 && ids.size === 90 &&
        ids.has(spade.id) && added.every(item => ids.has(item.id))) return true;
    await new Promise(resolve => requestAnimationFrame(resolve));
  }
  throw Error('Missing upgraded Dashboard count, Stock Room total or Batch 2 cards');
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
    await run(openRoute, 'home');
    console.log(device + ' | persisted 63 -> 90 cards, Dashboard and Sheets sync verified');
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
    background(selector + ' [aria-pressed=true]', 'rgb(200, 30, 43)');
  }
  background('[data-intake]', 'rgb(200, 30, 43)');
  background('.sr-product', 'rgb(26, 20, 22)');
  background('.sr-photo', 'rgb(248, 250, 252)');
  const photos = () => [...root.querySelectorAll('.sr-grid .sr-photo img')];
  for (let n = 0; n < 60 && root.querySelector('.sr-grid template'); n++) await new Promise(resolve => requestAnimationFrame(resolve));
  const images = photos();
  if (root.querySelectorAll('.sr-grid .sr-product').length !== 90 ||
      root.querySelectorAll('.sr-photo:not(:has(img)) svg').length !== 11) throw Error('Missing category fallbacks');
  if (images.length !== 79 || new Set(images.map(img => img.src)).size !== 79 || get('.sr-photo:has(img) svg')) {
    throw Error('Expected 79 distinct studio photos');
  }
  for (const [i, img] of images.entries()) {
    const style = getComputedStyle(img);
    if (style.objectFit !== 'contain' || style.padding !== '5px') throw Error('Bad studio pad');
    if (img.loading !== (i < 8 ? 'eager' : 'lazy') || img.decoding !== 'async') throw Error('Bad photo priority');
    if (!img.src.endsWith('.webp')) throw Error('Expected WebP');
    img.scrollIntoView({ block: 'center' });
    await new Promise(resolve => requestAnimationFrame(resolve));
    await img.decode();
    if (!img.complete || img.naturalWidth !== 480 || img.naturalHeight !== 480) throw Error('Invalid studio raster');
  }
  images[0].scrollIntoView({ block: 'center' });
  background('.sr-search', 'rgb(34, 25, 28)');
  background('.sr-bottom', 'rgb(26, 20, 22)');
  const border = getComputedStyle(get('.sr-step button'));
  if (!parseInt(border.borderWidth) || border.borderColor !== 'rgb(200, 30, 43)') throw Error('Quantity button border');
  get('[data-options]').click();
  const button = get('[data-backfill]');
  if (!button.offsetWidth || !button.textContent.includes('Generate Missing Photos (')) throw Error('Missing photo action');
  if (button.disabled || !button.textContent.includes('(11)')) throw Error('Unexpected missing photos');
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
  verify(!document.querySelector('#workspace-menu').offsetWidth && !document.querySelector('#mobile-nav').offsetWidth, 'shell overlap');
  verify(get('.sr-bottom').children.length === 6 && get('.sr-bottom').offsetHeight > 0, 'bottom navigation');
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
  get('[name=storage_location]').value = 'Paint Shelf';
  get('[name=notes]').value = 'Waterproof';
  get('form').requestSubmit();
  verify(get('.sr-location').textContent.includes('Paint Shelf'), 'drawer save');
  verify(get('.sr-photo svg') && !get('.sr-photo img'), 'missing manual item fallback');
  verify(getComputedStyle(get('.sr-photo')).backgroundColor === 'rgb(36, 30, 32)', 'fallback pad');
  click('[data-options]');
  const action = get('[data-backfill]');
  verify(!action.disabled && action.textContent.includes('(12)'), 'one more manual photo missing');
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
  if (root.querySelector('[name=notes]').value !== 'Waterproof') throw Error('Lost item specs');
  root.querySelector('[data-close]').click();
}
