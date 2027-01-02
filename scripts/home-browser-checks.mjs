import { checkOrganizer } from './launcher-browser-checks.mjs';
import assert from 'node:assert/strict';
import { setTimeout as wait } from 'node:timers/promises';

export function signedInHome(device) {
  const home = document.querySelector('#view-home');
  const manager = home.querySelector('[data-module=table-management]');
  if (manager.hash !== '#table-management') throw Error('Missing manager route');
  const pulses = [...home.querySelectorAll('.command-link')].map(link => link.hash);
  if (pulses.join() !== '#drive-mode,#stockroom,#hub?find=shopping,#wall') throw Error('KPI links changed');
  const vault = home.querySelector('.finance-bar [aria-label=Vault]');
  if (!vault?.offsetWidth || !document.querySelector('#mobile-nav a[href="#personal-finance"]')) throw Error('Missing Vault');
  if (device !== 'laptop' && document.querySelector('#mobile-nav').children.length !== 7) throw Error('Admin dock');
  const hero = home.querySelector('.hero');
  if (hero.querySelector('[href="#stockroom"]')) throw Error('Redundant Inventory header button');
  for (const selector of ['h1', '#sync-note', '#sync', '#print']) {
    const control = hero.querySelector(selector);
    if (!control?.offsetWidth || control.getBoundingClientRect().right > hero.getBoundingClientRect().right) {
      throw Error('Missing or clipped Home control ' + selector);
    }
  }
}

function geometry(device) {
  const home = document.querySelector('#view-home');
  const track = home.querySelector('#home-modules');
  const pager = home.querySelector('#home-pages');
  const rect = node => node.getBoundingClientRect();
  const bounds = rect(track);
  const buttons = [...pager.children];
  const check = (ok, label) => {
    if (!ok) throw Error(device + ' home ' + label);
  };
  const footer = document.querySelector('#mobile-nav');
  const cards = [...home.querySelectorAll('.metrics .pulse')];
  check(cards.length === 4 && cards.every(card => rect(card).height && rect(card).bottom <= bounds.top), 'KPI ribbon');
  if (device === 'laptop') {
    check(cards.every(card => rect(card).top === rect(cards[0]).top), 'KPI alignment');
    check(home.querySelector('.hero h1').offsetWidth && home.querySelector('#sync').offsetWidth, 'header');
  }
  if (device !== 'laptop') {
    check(footer.offsetHeight && footer.children.length === 6, 'family dock');
    check(cards.every((card, i) => rect(card).top === rect(cards[i < 2 ? 0 : 2]).top), 'KPI rows');
    check(rect(cards[2]).top > rect(cards[0]).bottom, 'KPI spacing');
    const targets = [...footer.children];
    check(targets.every(tab => rect(tab).width >= 44 && rect(tab).height >= 44), 'dock touch targets');
    check(targets.every(tab => rect(tab.querySelector('svg')).width === 18), 'dock icons');
  }
  const bottom = device !== 'laptop' ? rect(footer).top : innerHeight;
  check(rect(pager).top >= bounds.bottom && rect(pager).bottom <= bottom + 1, 'pager placement');
  check(home.scrollHeight <= home.clientHeight + 1 && track.scrollHeight <= track.clientHeight + 1, 'vertical scroll');
  check(buttons.length === 5 && track.children.length === 5, 'page count');
  const names = [];
  for (const page of track.children) {
    const size = page === track.lastElementChild ? 4 : 6;
    check(page.children.length === size && Math.abs(rect(page).width - bounds.width) < 1, 'page width or size');
    const boxes = [...page.children].map(rect);
    check(new Set(boxes.map(box => box.left)).size === 2, 'column count');
    check(new Set(boxes.map(box => box.top)).size === Math.ceil(size / 2), 'row count');
    for (const [index, tile] of [...page.children].entries()) {
      const box = boxes[index];
      check(box.width > 0 && box.height > 0 && box.top >= bounds.top && box.bottom <= bounds.bottom + 1, 'card bounds');
      check(tile.scrollWidth <= tile.clientWidth + 1 && tile.scrollHeight <= tile.clientHeight + 1, 'card overflow');
      check(box.left === boxes[index % 2].left && box.top === boxes[index - index % 2].top, 'row order');
      names.push(tile.querySelector("a").children[1].firstChild.textContent);
    }
  }
  return { names, x: Math.floor(bounds.left + bounds.width * .85), y: Math.floor(bounds.top + bounds.height / 2),
    distance: Math.floor(bounds.width * .7) };
}

async function settled(index) {
  const track = document.querySelector('#home-modules');
  const button = document.querySelector('#home-pages').children[index];
  const page = track.children[index];
  for (let i = 0; i < 130; i++) {
    const offset = Math.abs(page.getBoundingClientRect().left - track.getBoundingClientRect().left);
    if (track.clientWidth && offset < 1 && !page.inert && button.getAttribute('aria-current') === 'page') {
      if (sessionStorage.getItem('collyge.home.page') !== String(index)) throw Error('Page was not persisted');
      return;
    }
    await new Promise(resolve => setTimeout(resolve, 20));
  }
  throw Error('Home page ' + index + ' did not settle at ' + track.scrollLeft);
}

async function swipe(device, send, { x, y, distance }) {
  if (device === 'laptop') {
    await send('Input.dispatchMouseEvent', { type: 'mouseWheel', x, y, deltaX: distance, deltaY: 0 });
    return;
  }
  const touch = (type, touchPoints) => send('Input.dispatchTouchEvent', { type, touchPoints });
  await touch('touchStart', [{ x, y }]);
  for (let n = 1; n <= 6; n++) {
    await touch('touchMove', [{ x: x - Math.round(distance * n / 6), y }]);
    await wait(16);
  }
  await touch('touchEnd', []);
}

async function activateTab(tab) {
  const tile = document.querySelector('#workspaces [data-stock-tab="' + tab + '"]');
  tile.click();
  for (let i = 0; i < 100; i++) {
    const selected = document.querySelector('.sr-pills [aria-pressed=true]');
    if (selected?.dataset.page === tab && document.querySelector('[data-mounted=stockroom]')) return;
    await new Promise(resolve => setTimeout(resolve, 25));
  }
  throw Error('Failed home deep link ' + tab);
}

async function verifyReturn(run, units) {
  await run(() => document.querySelector('.sr-bottom a').click());
  await run(settled, 1);
  const text = await run(() => document.querySelector('[data-stock-tab=TOOLS] small').textContent);
  assert.equal(text, '43 SKUs · ' + units + ' units');
}

async function testLinks(run) {
  const holiday = await run(() => document.querySelector('[data-stock-tab=HOLIDAY_DECOR] small').textContent);
  assert.equal(holiday, '16 SKUs · 606.8 ft lights');
  for (const delta of [1, -1]) {
    await run(activateTab, 'TOOLS');
    await run(change => document.querySelector('.sr-grid [data-delta="' + change + '"]').click(), delta);
    await verifyReturn(run, delta === 1 ? 53 : 52);
  }
  for (const tab of ['SUPPLIES', 'HOLIDAY_DECOR', 'ALL']) {
    await run(activateTab, tab);
    await verifyReturn(run, 52);
  }
  assert.equal(await run(() => document.querySelector('[data-module="map-zones/27.PH-POOL"]').hash), '#map-zones/27.PH-POOL');
  assert(await run(() => !document.querySelector('[data-module=table-management]')));
}

async function verifyReload(send, run, index) {
  const url = await run(() => location.origin + location.pathname + location.search + '&restore=1#home');
  await send('Page.navigate', { url });
  for (let i = 0; i < 100; i++) {
    const latency = await run(target => {
      if (location.href !== target || document.readyState !== 'complete' ||
          !performance.getEntriesByType('navigation')[0]?.loadEventEnd) return null;
      const { started, finished } = window.cachedBoot ?? {};
      if (finished) throw Error('Server reply arrived before cached Home was verified');
      // Home can paint before the first background request starts. Observe
      // both in one browser task while the delayed response is outstanding.
      if (!started || !document.querySelector('#workspaces a')) return null;
      if (document.querySelector('#signin').open) throw Error('Cached session returned to sign-in');
      return performance.now();
    }, url);
    if (latency === null) {
      await wait(40);
      continue;
    }
    assert(latency <= 1200, 'Cached Home was blocked for ' + latency + 'ms');
    return run(settled, index);
  }
  throw Error('Cached Home and its background request did not start');
}

async function checkCommands() {
  const get = selector => document.querySelector(selector);
  if (get('.bar').offsetHeight !== 56 || get('#global-header-inline-back').offsetWidth) throw Error('Home header');
  if (get('#sync').offsetHeight !== 36 || get('#print svg').getBoundingClientRect().width !== 16) throw Error('Action geometry');
  if (get('#refresh-briefing').offsetWidth) throw Error('Admin refresh leaked');
  const shortcut = new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true });
  document.dispatchEvent(shortcut);
  const dialog = get('#quick-find[open]');
  if (!dialog || document.activeElement !== dialog.querySelector('input')) throw Error('Shortcut or focus failed');
  const search = text => {
    const field = dialog.querySelector('input');
    field.value = text;
    const start = performance.now();
    field.dispatchEvent(new Event('input'));
    if (performance.now() - start >= 50) throw Error('Slow in-memory search');
    return dialog.querySelector('.find-results').textContent;
  };
  if (!search('Avanti').includes('Avanti')) throw Error('Quick Find inventory');
  if (!search('B1-R01').includes('B1-R01')) throw Error('Quick Find row');
  if (!search('lemon').includes('Lemon')) throw Error('Quick Find variety');
  if (search('missing tool').length) throw Error('Stale results');
  dialog.close();
  get('#print').click();
  const sheet = get('.cut-sheet[open]');
  if (!sheet?.querySelector('tbody tr') || getComputedStyle(sheet).colorScheme !== 'dark') throw Error('Dark cut sheets');
  sheet.querySelector('select').click();
  if (!get('.cfo-picker[open] button')) throw Error('Custom print area picker');
  get('.cfo-picker').close();
  sheet.close();
}

export async function checkHome(device, send, run) {
  await run(checkCommands);
  const page = index => run(n => document.querySelector('#home-pages').children[n].click(), index);
  await page(0);
  await run(settled, 0);
  const layout = await run(geometry, device);
  assert.deepEqual(layout.names, ['Map & Zones', 'Agronomy', 'Monthly Plan', 'GDD Guard', 'Profit & Tags', 'Farm Photos',
    'Wood Shop', 'Materials BOM', 'Holidays', 'Pool Hangout', 'Cash & Labor', 'Stock Room',
    'Drive Mode & AV', 'Action Que', 'Container Par', 'Workshop & QR Manuals', 'Family Labor', 'Docks & Orders',
    'Ops Equipment', 'Solar & Irrigation BOM', 'Holiday Planner', 'Farm AI', 'Family Comms',
    'Kitchen & Meals', 'The Collyge Wall', 'Collyge Flash', 'Hub', 'Crop & Stand AV']);
  await swipe(device, send, layout);
  await run(settled, 1);
  await testLinks(run);
  for (const [index, key] of ['ArrowLeft', 'ArrowRight'].entries()) {
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key });
    await run(settled, index);
  }
  for (const index of [0, 1]) {
    await page(index);
    await run(settled, index);
  }
  await verifyReload(send, run, 1);
  await checkOrganizer(device, send, run, settled, verifyReload);
  console.log(device + ' home | 28 cards, drawer, organizing, swipe, arrows, reload and live links passed');
}
