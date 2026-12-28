import { launcherModules } from '../core/module-registry.js';
import { arrangeHome } from './home-layout.js';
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
  link.dataset.module = id;
  const symbol = symbols[icon];
  if (symbol) {
    link.querySelector('.glyph').innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="' + symbol + '"/></svg>';
  }
  if (id === 'farm-photos') {
    const stats = document.createElement('small');
    stats.dataset.photoStats = '';
    stats.style.cssText = 'display:block;font-size:12px;color:#f5a0aa;font-weight:600;margin-top:4px';
    link.children[1].append(stats);
  }
  return link;
}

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
    '#personal-finance': 'Accounts & bills',
    '#boston-tracker': 'Private log',
    '#table-management': 'Manage tables',
    '#woodshop': 'Builds & manuals',
    '#farm-brain': 'Ask about the farm',
    '#comms': 'Voice & messages',
    '#av': 'Crop & stand',
    '#materials-bom': 'Project materials',
    '#holiday-decor': 'Decorating plan'
  };
  for (const tile of document.querySelectorAll('#workspaces a')) {
    const note = tile.querySelector('small');
    if (!note) continue;
    if (note.textContent.trim() === '—' && hints[tile.hash]) note.textContent = hints[tile.hash];
  }
}

function homeTile(item) {
  const link = workspaceLink(item);
  if (item.tab) {
    link.dataset.stockTab = item.tab;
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
    ALL: format(data.items.length) + ' SKUs',
    TOOLS: format(tools.items.length) + ' SKUs · ' + format(units) + (units === 1 ? ' unit' : ' units'),
    SUPPLIES: 'Supplies ' + format(supplies.items.length) + ' · ' + format(ready) + (ready === 1 ? ' ready project' : ' ready projects'),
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

function mountLauncher(home, menu, items, username, active, signal) {
  const links = new Map(items.map(item => [item.id, workspaceLink(item)]));
  const tiles = new Map(items.map(item => [item.id, homeTile(item)]));
  const reorderMenu = ids => menu.replaceChildren(...ids.map(id => links.get(id)));
  arrangeHome(home, tiles, username, reorderMenu, active === 'home', signal);
  if (active === 'home') watchHomeStock(home, signal);
}

function quickLink({ id, label, icon }) {
  const link = document.createElement('a');
  link.href = '#' + id;
  link.title = label;
  link.innerHTML = '<svg aria-hidden="true"><use href="#' + icon + '"/></svg>';
  link.append(label);
  return link;
}

function wireDrawer(menu) {
  const sheet = menu.closest('dialog');
  const triggers = document.querySelectorAll('[aria-controls="workspace-menu"]');
  const expanded = flag => {
    for (const button of triggers) button.setAttribute('aria-expanded', String(flag));
  };
  const open = () => {
    sheet.showModal();
    sheet.scrollTop = 0;
    expanded(true);
  };
  for (const button of triggers) button.onclick = open;
  sheet.onclose = () => expanded(false);
  sheet.onclick = event => {
    if (event.target.closest('a')) return sheet.close();
    if (event.target !== sheet) return;
    const bounds = sheet.getBoundingClientRect();
    if (event.clientX < bounds.left || event.clientX >= bounds.right) sheet.close();
  };
}

function highlight(links, hash) {
  for (const link of links) {
    if (link.hash === hash) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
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
  const menu = document.getElementById('menu-links');
  const open = document.getElementById('open-menu');
  const tabs = quickTabs().map(quickLink);
  open.before(...tabs);
  wireDrawer(menu);
  let last;
  let session;
  return (route, username) => {
    const visible = launcherModules(username);
    const ids = new Set(visible.map(item => item.id));
    const active = route?.id ?? 'home';
    const hash = route?.mode === 'av' ? '#av' : '#' + active;
    const selected = ids.has(location.hash.slice(1)) ? location.hash : hash;
    const key = [username, active, selected, ...ids].join('|');
    if (key === last) return;
    last = key;
    document.documentElement.dataset.route = active;
    document.documentElement.toggleAttribute('data-public', Boolean(route?.public));
    const pulses = document.querySelectorAll('#view-home .pulse');
    for (const link of [...pulses, ...tabs]) {
      link.hidden = link.hash !== '#home' && !ids.has(link.hash.slice(1));
    }
    const count = tabs.filter(tab => !tab.hidden).length + 1;
    open.parentElement.style.setProperty('--tab-count', count);
    session?.abort();
    session = new AbortController();
    mountLauncher(home, menu, visible, username, active, session.signal);
    highlight(tabs, hash);
    highlight(menu.children, selected);
    open.classList.toggle('current', Boolean(route && !route.public && !tabs.some(link => link.hash === hash)));
  };
}
