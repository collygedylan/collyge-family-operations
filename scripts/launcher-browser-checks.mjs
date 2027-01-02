import assert from 'node:assert/strict';
import { setTimeout as wait } from 'node:timers/promises';

function compareModules() {
  const grid = [...document.querySelectorAll('#home-modules a')];
  const drawer = [...document.querySelectorAll('#menu-links a')];
  const ids = links => links.map(link => link.hash);
  if (ids(grid).join() !== ids(drawer).join() || new Set(ids(grid)).size !== grid.length) {
    throw Error('Grid and drawer destinations differ');
  }
  for (const name of ['Stock Room', 'Container Par', 'Ops Equipment', 'Family Labor']) {
    if (!grid.some(link => link.children[1].firstChild.textContent === name)) throw Error('Missing ' + name);
  }
  if (document.querySelector('#app').getBoundingClientRect().left !== 0) throw Error('Sidebar gutter');
  const bar = document.querySelector('.bar');
  if (bar.scrollWidth > bar.clientWidth + 1) throw Error('Clipped header');
  return ids(grid);
}

function openDrawer() {
  const toggle = document.querySelector('#workspace-toggle');
  const dialog = document.querySelector('#workspace-menu');
  if (dialog.open || dialog.offsetWidth || !toggle.offsetWidth) throw Error('Default drawer visibility');
  if (toggle.getBoundingClientRect().left > 50) throw Error('Menu toggle position');
  toggle.click();
  if (!dialog.open || toggle.getAttribute('aria-expanded') !== 'true') throw Error('Drawer did not open');
}

async function closed() {
  const drawer = document.querySelector('#workspace-menu');
  const toggle = document.querySelector('#workspace-toggle');
  for (let i = 0; i < 40; i++) {
    if (!drawer.open && toggle.getAttribute('aria-expanded') === 'false') return;
    await new Promise(resolve => requestAnimationFrame(resolve));
  }
  throw Error('Drawer did not close');
}

function stockRoomBack() {
  const dock = document.querySelector('#mobile-nav');
  const bottom = document.querySelector('.sr-bottom').getBoundingClientRect();
  const boundary = innerWidth <= 900 ? dock.getBoundingClientRect().top : innerHeight;
  if (bottom.bottom > boundary + 1) throw Error('Inventory navigation overlaps dock');
  if (Boolean(dock.offsetWidth) !== (innerWidth <= 900)) throw Error('Mobile dock breakpoint');
  const bar = document.querySelector('.bar');
  const back = bar.querySelector('#global-header-inline-back');
  const toggle = bar.querySelector('#workspace-toggle');
  if (!back?.offsetWidth || back.disabled || !toggle.offsetWidth) throw Error('Missing Stock Room header navigation');
  if (bar.scrollWidth > bar.clientWidth + 1) throw Error('Clipped Stock Room header');
  const width = document.documentElement.clientWidth;
  for (const node of [bar, document.querySelector('.sr-body')]) {
    const bounds = node.getBoundingClientRect();
    if (bounds.left > 1 || bounds.right < width - 1) throw Error('Stock Room side gutter');
  }
  back.click();
}

async function checkDrawer(send, run, settled) {
  await run(openDrawer);
  const x = await run(() => innerWidth - 4);
  for (const type of ['mousePressed', 'mouseReleased']) {
    await send('Input.dispatchMouseEvent', { type, x, y: 120, button: 'left', clickCount: 1 });
  }
  await run(closed);
  await run(openDrawer);
  for (const type of ['keyDown', 'keyUp']) {
    await send('Input.dispatchKeyEvent', { type, key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  }
  await run(closed);
  await run(openDrawer);
  await run(() => document.querySelector('#menu-links [href="#stockroom"]').click());
  await run(closed);
  await run(async () => {
    for (let i = 0; i < 120; i++) {
      if (document.querySelector('.sr-pills [data-page=ALL][aria-pressed=true]')) break;
      await new Promise(resolve => setTimeout(resolve, 25));
    }
    if (!document.querySelector('.sr-pills [data-page=ALL][aria-pressed=true]')) throw Error('Sidebar overview');
  });
  await run(stockRoomBack);
  await run(settled, 1);
  assert(await run(() => location.hash === '#home' && !document.querySelector('#global-header-inline-back').offsetWidth),
    'Back should return directly to Home and disappear');
}

function center(selector) {
  const box = document.querySelector(selector).getBoundingClientRect();
  return { x: Math.round(box.left + box.width / 2), y: Math.round(box.top + box.height / 2) };
}

async function drag(send, run, selector, destination) {
  const from = await run(center, selector);
  const to = await run(center, destination);
  const mouse = (type, at, buttons) => send('Input.dispatchMouseEvent', { type, ...at, button: 'left', buttons, clickCount: 1 });
  await mouse('mouseMoved', from, 0);
  await mouse('mousePressed', from, 1);
  for (let i = 1; i <= 8; i++) {
    const x = from.x + (to.x - from.x) * i / 8;
    const y = from.y + (to.y - from.y) * i / 8;
    await mouse('mouseMoved', { x, y }, 1);
  }
  await mouse('mouseMoved', to, 1);
  await mouse('mouseReleased', to, 0);
}

async function hold(send, run, tile) {
  const point = await run(center, tile);
  await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] });
  await wait(600);
  await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  assert(await run(() => document.querySelector('#organize').textContent === 'Done'), 'Long press failed');
}

function checkEditing() {
  const root = document.querySelector('#workspaces');
  const link = root.querySelector('[data-module=stockroom]');
  const hash = location.hash;
  link.click();
  if (location.hash !== hash) throw Error('Tile opened during editing');
  for (const slot of root.querySelectorAll('.home-slot')) {
    if (slot.scrollWidth > slot.clientWidth + 1 || slot.scrollHeight > slot.clientHeight + 1) throw Error('Clipped tile controls');
    if (slot.querySelectorAll('[data-jump]').length !== root.querySelectorAll('.home-page').length) throw Error('Missing jump');
  }
  if (root.scrollWidth > root.clientWidth + 1) throw Error('Toolbar overflow');
}

export async function checkOrganizer(device, send, run, settled, reload) {
  const before = await run(compareModules);
  await checkDrawer(send, run, settled);
  const tile = '[data-slot=stockroom]';
  if (device === 'laptop') {
    await drag(send, run, tile, '[data-slot=finance]');
    assert.equal((await run(compareModules))[10], '#stockroom', 'Slot drag');
    await run(() => document.querySelector('#organize').click());
  } else await hold(send, run, tile);
  await run(checkEditing);
  if (device === 'laptop') await drag(send, run, tile, '#home-pages button');
  else await run(() => document.querySelector('[data-slot=stockroom] [data-jump="0"]').click());
  await run(settled, 0);
  assert.equal((await run(compareModules))[0], '#stockroom', 'Move to page one');
  await run(() => document.querySelector('[data-slot=stockroom] [data-step="1"]').click());
  assert.equal((await run(compareModules))[1], '#stockroom', 'Slot nudge');
  await run(() => document.querySelector('#organize').click());
  await reload(send, run, 0);
  assert.equal((await run(compareModules))[1], '#stockroom', 'Restored order');
  await run(() => {
    document.querySelector('#organize').click();
    document.querySelector('#reset-tiles').click();
    document.querySelector('#organize').click();
  });
  assert.deepEqual(await run(compareModules), before);
}

export async function signedInOrder(run) {
  const before = await run(compareModules);
  assert(before.includes('#boston-tracker'));
  await run(() => document.querySelector('#organize').click());
  await run(checkEditing);
  await run(() => document.querySelector('[data-slot=boston-tracker] [data-jump="0"]').click());
  assert.equal((await run(compareModules))[0], '#boston-tracker');
  assert(await run(() => JSON.parse(localStorage.getItem('cfo_home_module_order_v1:dylan_collyge'))[0] === 'boston-tracker'));
  await run(() => {
    document.querySelector('#reset-tiles').click();
    document.querySelector('#organize').click();
  });
  assert.deepEqual(await run(compareModules), before);
}

export async function checkOverview() {
  const root = document.querySelector('.stockroom');
  const labels = selector => [...root.querySelector(selector).children].map(node => node.textContent.trim());
  const top = labels('.sr-pills');
  const bottom = labels('.sr-bottom');
  if (top.slice(0, 5).join() !== 'Stock Room,Tools,Supplies,Equipment,Holiday Decor' || !/^Projects\s*• \d+ Ready$/.test(top[5])) {
    throw Error('Top tabs ' + top.join());
  }
  if (bottom.join() !== 'Dashboard,All,Tools,Supplies,Equip.,Holiday,Projects') throw Error('Bottom tabs ' + bottom.join());
  for (const tab of root.querySelectorAll('.sr-pills,.sr-pills button,.sr-bottom,.sr-bottom>*')) {
    if (tab.scrollWidth > tab.clientWidth + 1 || tab.scrollHeight > tab.clientHeight + 1) throw Error('Tab overflow ' + tab.textContent);
  }
  async function verifyCatalog() {
    for (let frame = 0; frame < 60 && root.querySelector('.sr-grid template'); frame++) {
      await new Promise(resolve => requestAnimationFrame(resolve));
    }
    const items = [...root.querySelectorAll('.sr-product')];
    if (items.length !== 111 || new Set(items.map(row => row.dataset.id)).size !== 111) throw Error('Expected 111 distinct SKUs');
  }
  await verifyCatalog();
  if (!root.querySelector('.sr-pills [data-page=ALL][aria-pressed=true]')) throw Error('Wrong default overview');
  if (!root.querySelector('[data-intake]').offsetWidth) throw Error('Missing Add / Audit');
  root.querySelector('[data-dept^=Paint]').click();
  const search = root.querySelector('[type=search]');
  search.value = 'Avanti';
  search.dispatchEvent(new Event('input'));
  if (root.querySelectorAll('.sr-product').length !== 1) throw Error('All-items department search');
  root.querySelector('.sr-bottom [data-page=TOOLS]').click();
  root.querySelector('.sr-bottom [data-page=ALL]').click();
  await verifyCatalog();
}
