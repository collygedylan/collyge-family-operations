import { visibleWorkspaces } from '../core/module-registry.js';
import { catalogFor, footage, format } from '../engine/inventory-catalog.js';
import { openStockroomAdapter } from './stockroom-catalog.js';

export function quickTabs() {
  return [
    { id: 'home', label: 'Home', icon: 'house' },
    { id: 'drive-mode', label: 'Drive', icon: 'sprout' },
    { id: 'que', label: 'Que', icon: 'calendar' },
    { id: 'map-zones', label: 'Map', icon: 'map' }
  ];
}

function workspaceLink({ id, icon, title }) {
  const link = document.createElement('a');
  link.href = '#' + id;
  link.innerHTML = '<span class="glyph"><svg aria-hidden="true"><use href="#' + icon
    + '"/></svg></span><span></span><svg aria-hidden="true"><use href="#next"/></svg>';
  link.children[1].textContent = title;
  if (id === 'farm-photos') {
    const stats = document.createElement('small');
    stats.dataset.photoStats = '';
    stats.style.cssText = 'display:block;font-size:12px;color:#f5a0aa;font-weight:600;margin-top:4px';
    link.children[1].append(stats);
  }
  return link;
}

const coreTiles = [
  ['map-zones', 'Map & Zones', 'map'],
  ['agronomy', 'Agronomy', 'sprout'],
  ['schedule', 'Monthly Plan', 'calendar'],
  ['smart-field', 'GDD Guard', 'shield'],
  ['profit-mulch', 'Profit & Tags', 'banknote'],
  ['farm-photos', 'Farm Photos', 'camera'],
  ['woodshop', 'Wood Shop', 'hammer', 'TOOLS'],
  ['materials-bom', 'Materials BOM', 'box', 'PROJECTS'],
  ['holiday-decor', 'Holidays', 'tree', 'HOLIDAY_DECOR'],
  ['map-zones/27.PH-POOL', 'Pool Hangout', 'waves'],
  ['finance', 'Cash & Labor', 'people'],
  ['table-management', 'Table Mgmt', 'table']
];

const symbols = {
  waves: 'M2 9q2-3 5 0t5 0 5 0 5 0M2 15q2-3 5 0t5 0 5 0 5 0M2 21q2-3 5 0t5 0 5 0 5 0',
  tree: 'M12 2 5 11h3l-5 7h18l-5-7h3zM12 18v4',
  camera: 'M3 7h4l2-3h6l2 3h4v13H3zM16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
  table: 'M3 4h18v16H3zM3 10h18M3 15h18M10 10v10'
};

export function describeHomeTiles() {
  const hints = {
    '#profit-mulch': 'Pricing & mulch',
    '#map-zones/27.PH-POOL': '27.PH-POOL',
    '#boston-tracker': 'Private log',
    '#table-management': 'Manage tables'
  };
  for (const tile of document.querySelectorAll('#workspaces a')) {
    const note = tile.querySelector('small');
    if (!note) continue;
    if (!tile.hasAttribute('href')) note.textContent = tile.title;
    else if (note.textContent.trim() === '—' && hints[tile.hash]) note.textContent = hints[tile.hash];
  }
}

function homeTile([id, title, icon, tab], ids) {
  const link = workspaceLink({ id, title, icon });
  link.dataset.module = id;
  if (symbols[icon]) {
    link.querySelector('.glyph').innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="' + symbols[icon] + '"/></svg>';
  }
  if (!ids.has(id.split('/')[0]) || (tab && !ids.has('stockroom'))) {
    link.removeAttribute('href');
    link.setAttribute('aria-disabled', 'true');
    link.title = id === 'table-management' ? 'Managers only' : 'Access required';
  } else if (tab) {
    link.href = '#stockroom?tab=' + tab;
    link.dataset.stockTab = tab;
    const badge = document.createElement('small');
    badge.textContent = 'Loading inventory…';
    link.children[1].append(badge);
  }
  return link;
}

export function homeStockLabels(data) {
  const tools = catalogFor(data, 'TOOLS');
  const supplies = catalogFor(data, 'SUPPLIES');
  const holiday = catalogFor(data, 'HOLIDAY_DECOR');
  const units = tools.items.reduce((sum, item) => sum + item.qty_on_hand, 0);
  const lights = footage(holiday.items, holiday.categories, 'Christmas Lights');
  const ready = supplies.ready.length;
  return {
    TOOLS: format(tools.items.length) + ' SKUs · ' + format(units) + (units === 1 ? ' unit' : ' units'),
    PROJECTS: 'Supplies ' + format(supplies.items.length) + ' · ' + format(ready) + (ready === 1 ? ' ready project' : ' ready projects'),
    HOLIDAY_DECOR: format(holiday.items.length) + ' SKUs · ' + lights + ' ft lights'
  };
}

async function watchHomeStock(home, signal) {
  const tiles = home.querySelectorAll('[data-stock-tab]');
  if (!tiles.length) return;
  const report = message => {
    for (const tile of tiles) tile.title = message;
  };
  function refresh() {
    if (signal.aborted) return;
    try {
      const labels = homeStockLabels(adapter.read());
      for (const tile of tiles) tile.querySelector('small').textContent = labels[tile.dataset.stockTab];
    } catch (error) {
      report(error.message);
      for (const tile of tiles) tile.querySelector('small').textContent = 'Inventory unavailable';
    }
  }
  const adapter = await openStockroomAdapter(signal, refresh, report);
  refresh();
}

function homeArrow(event, home) {
  if (event.defaultPrevented || event.isComposing || event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return;
  if (!home.clientWidth || event.target.isContentEditable || event.target.closest?.('input,textarea,select,[role=textbox]')) return;
  if (document.querySelector('dialog[open], [aria-modal=true]:not([hidden])')) return;
  if (event.key === 'ArrowLeft') return -1;
  if (event.key === 'ArrowRight') return 1;
}

function buildPages(home, visibleModules, ids) {
  const track = home.querySelector('#home-modules');
  const pager = home.querySelector('#home-pages');
  track.replaceChildren();
  pager.replaceChildren();
  const total = Math.ceil(visibleModules.length / 6);
  for (let i = 0; i < total; i++) {
    const page = document.createElement('div');
    page.className = 'home-page';
    page.setAttribute('role', 'group');
    const button = document.createElement('button');
    button.type = 'button';
    button.setAttribute('aria-controls', track.id);
    button.textContent = 'Page ' + (i + 1);
    page.setAttribute('aria-label', button.textContent + ' of ' + total);
    const tiles = visibleModules.slice(i * 6, i * 6 + 6);
    page.append(...tiles.map(tile => homeTile(tile, ids)));
    track.append(page);
    pager.append(button);
  }
}

function attachPager(home, signal) {
  const track = home.querySelector('#home-modules');
  const buttons = [...home.querySelectorAll('#home-pages button')];
  const pages = [...track.children];
  const key = 'collyge.home.page';
  const clamp = value => Math.max(0, Math.min(pages.length - 1, value));
  let current = clamp(parseInt(sessionStorage.getItem(key), 10) || 0);
  const mark = index => {
    current = index;
    sessionStorage.setItem(key, String(index));
    for (const [i, button] of buttons.entries()) {
      if (i === index) button.setAttribute('aria-current', 'page');
      else button.removeAttribute('aria-current');
      pages[i].inert = i !== index;
    }
  };
  const distance = () => (track.scrollWidth - track.clientWidth) / Math.max(1, pages.length - 1);
  const move = (index, behavior = 'auto') => {
    track.scrollTo({ left: index * distance(), behavior });
  };
  for (const [index, button] of buttons.entries()) button.onclick = () => move(index);
  window.addEventListener('keydown', event => {
    const delta = homeArrow(event, home);
    if (!delta) return;
    const index = clamp(current + delta);
    event.preventDefault();
    buttons[index].focus({ preventScroll: true });
    move(index);
  }, { signal });
  track.addEventListener('scroll', () => {
    if (!track.clientWidth) return;
    const index = clamp(Math.round(track.scrollLeft / distance()));
    if (current !== index) mark(index);
  }, { passive: true, signal });
  const resize = new ResizeObserver(() => {
    if (track.clientWidth) move(current, 'instant');
  });
  resize.observe(track);
  mark(current);
  signal.addEventListener('abort', () => resize.disconnect(), { once: true });
}

function wireHome(home) {
  let session;
  return (active, ids) => {
    session?.abort();
    session = new AbortController();
    const modules = coreTiles.slice();
    if (ids.has('boston-tracker')) modules.push(['boston-tracker', 'Boston Tracker', 'calendar']);
    buildPages(home, modules, ids);
    if (active !== 'home') return;
    attachPager(home, session.signal);
    watchHomeStock(home, session.signal);
  };
}

function quickLink({ id, label, icon }) {
  const link = document.createElement('a');
  link.href = '#' + id;
  link.title = label;
  link.innerHTML = '<svg aria-hidden="true"><use href="#' + icon + '"/></svg>';
  link.append(label);
  return link;
}

function commandRail(sheet) {
  const rail = document.createElement('nav');
  rail.id = 'command-rail';
  rail.setAttribute('aria-label', 'Operations');
  const more = document.getElementById('open-menu').cloneNode(true);
  more.removeAttribute('id');
  more.onclick = () => sheet.showModal();
  rail.append(more);
  document.querySelector('main').before(rail);
  const commands = [
    quickTabs()[0], { id: 'drive-mode', label: 'Drive Mode', icon: 'sprout' },
    { id: 'av', label: 'Crop & Stand AV', icon: 'basket' },
    { id: 'que', label: 'Action Que', icon: 'calendar' },
    { id: 'storefront', label: 'Docks & Orders', icon: 'store' },
    { id: 'map-zones', label: 'Map & Zones', icon: 'map' },
    { id: 'inventory', label: 'Container Par', icon: 'box' },
    { id: 'stockroom', label: 'Stockroom', icon: 'hammer' },
    { id: 'labor', label: 'Family Labor', icon: 'people' },
    { id: 'ops-equipment', label: 'Ops Equipment', icon: 'hammer' }
  ];
  const links = commands.map(quickLink);
  more.before(...links);
  rail.insertAdjacentHTML('beforeend', '<small><kbd>/</kbd> Search <kbd>Esc</kbd> Back</small>');
  return links;
}

function highlight(links, hash) {
  for (const link of links) {
    if (link.hash === hash) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
}

function navigationItems(username) {
  const visible = visibleWorkspaces(username);
  if (visible.some(item => item.id === 'drive-mode')) {
    visible.splice(1, 0, { id: 'av', title: 'Crop & Stand AV', icon: 'sprout' });
  }
  return visible;
}

function laptopKeys(event) {
  if (document.documentElement.dataset.device !== 'laptop' || event.defaultPrevented || event.isComposing) return;
  if (event.ctrlKey || event.altKey || event.metaKey || event.repeat) return;
  // Native dialogs own Escape, including cancel handlers for in-flight edits.
  if (document.querySelector('dialog[open], [aria-modal=true]:not([hidden])')) return;
  const back = document.getElementById('global-header-inline-back');
  if (event.key === 'Escape' && !back.disabled) return back.click();
  if (event.target.isContentEditable || event.target.closest?.('input, textarea, select, [role=textbox]')) return;
  if (event.key !== '/') return;
  const fields = document.getElementById('workspace').querySelectorAll('input:is([type=search], [placeholder*="search" i], [aria-label*="search" i])');
  const search = Array.from(fields).find(field => !field.disabled && field.checkVisibility());
  if (!search) return;
  event.preventDefault();
  search.focus();
}

export function wireNavigation() {
  window.addEventListener('keydown', laptopKeys);
  const home = document.getElementById('workspaces');
  const renderHome = wireHome(home);
  const sheet = document.getElementById('workspace-menu');
  const menu = document.getElementById('menu-links');
  const open = document.getElementById('open-menu');
  const tabs = quickTabs().map(quickLink);
  const rail = commandRail(sheet);
  open.before(...tabs);
  open.onclick = () => sheet.showModal();
  menu.onclick = event => {
    if (event.target.closest('a')) sheet.close();
  };
  let last;
  return (route, username) => {
    const visible = navigationItems(username);
    const ids = new Set(visible.map(item => item.id));
    const active = route?.id ?? 'home';
    const key = [username, active, route?.mode, ...ids].join('|');
    if (key === last) return;
    last = key;
    document.documentElement.dataset.route = active;
    document.documentElement.toggleAttribute('data-public', Boolean(route?.public));
    const pulses = document.querySelectorAll('#view-home .pulse');
    for (const link of [...pulses, ...tabs, ...rail]) {
      link.hidden = link.hash !== '#home' && !ids.has(link.hash.slice(1));
    }
    const count = tabs.filter(tab => !tab.hidden).length + 1;
    open.parentElement.style.setProperty('--tab-count', count);
    renderHome(active, ids);
    menu.replaceChildren(...visible.map(workspaceLink));
    const hash = '#' + active;
    highlight(tabs, hash);
    highlight([...rail, ...menu.children], route?.mode === 'av' ? '#av' : hash);
    open.classList.toggle('current', Boolean(route && !route.public && !tabs.some(link => link.hash === hash)));
  };
}
