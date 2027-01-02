import { launcherModules } from '../core/module-registry.js';
import { familySession } from '../services/family-session.js';
import { mountCommands, paintStock } from './home-dashboard.js';
import { arrangeHome } from './home-layout.js';
import { catalogFor, footage, format } from '../engine/inventory-catalog.js';

export function quickTabs() {
  return [
    { id: 'home', label: 'Home', icon: 'house' },
    { id: 'drive-mode', label: 'Drive', icon: 'sprout' },
    { id: 'stockroom', label: 'Stock', icon: 'box' },
    { id: 'que', label: 'Shop/Que', icon: 'basket' },
    { id: 'wall', label: 'Wall', icon: 'people' },
    { id: 'snap', label: 'Snap', icon: 'camera' },
    { id: 'personal-finance', label: 'Vault', icon: 'shield' }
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
    '#hub': 'Apps, Docs & Sheets',
    '#private-finance': 'Private balances',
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

async function watchHomeStock(home, signal, onStock) {
  const tiles = home.querySelectorAll('[data-stock-tab]');
  if (!tiles.length) return;
  const report = message => {
    for (const tile of tiles) tile.title = message;
  };
  function refresh() {
    if (signal.aborted) return;
    try {
      const data = adapter.read();
      const labels = homeStockLabels(data);
      onStock(data.items);
      for (const tile of tiles) {
        const badge = tile.querySelector('small');
        const value = labels[tile.dataset.stockTab];
        if (badge.textContent !== value) badge.textContent = value;
      }
    } catch (error) {
      report(error.message);
      onStock([]);
      for (const tile of tiles) tile.querySelector('small').textContent = 'Inventory unavailable';
    }
  }
  const { openStockroomAdapter } = await import('./stockroom-catalog.js');
  if (signal.aborted) return;
  const adapter = await openStockroomAdapter(signal, refresh, report);
  function reloadHome() {
    if (location.hash === '#home') adapter.reload().catch(error => report(error.message));
  }
  if (adapter?.reload) window.addEventListener('hashchange', reloadHome, { signal });
  refresh();
}

function mountLauncher(home, menu, items, username, signal, onStock) {
  const links = new Map(items.map(item => [item.id, workspaceLink(item)]));
  const tiles = new Map(items.map(item => [item.id, homeTile(item)]));
  const reorderMenu = ids => menu.replaceChildren(...ids.map(id => links.get(id)));
  arrangeHome(home, tiles, username, reorderMenu, true, signal);
  if (username) watchHomeStock(home, signal, onStock).catch(error => {
    if (signal.aborted) return;
    onStock([]);
    home.querySelector('#tile-feedback').textContent = error.message;
  });
}

function quickLink({ id, label, icon }) {
  const link = document.createElement('a');
  link.href = '#' + id;
  link.title = label;
  link.innerHTML = '<svg aria-hidden="true"><use href="#' + icon + '"/></svg>';
  if (symbols[icon]) link.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="' + symbols[icon] + '"/></svg>';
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

// A new filter or a detached workspace cancels unfinished work. Keep existing cards in
// place while reconciling the visible prefix, including focused controls and drafts.
const lists = new WeakMap();
function runBatches(host, draw) {
  lists.get(host)?.();
  let frame;
  const cancel = () => {
    cancelAnimationFrame(frame);
    window.removeEventListener('beforeprint', finish);
    lists.delete(host);
  };
  const finish = () => advance(Infinity);
  function advance(limit) {
    if (!host.isConnected || draw(limit)) return cancel();
    frame = requestAnimationFrame(() => advance(16));
  }
  lists.set(host, cancel);
  window.addEventListener('beforeprint', finish);
  frame = requestAnimationFrame(() => {
    frame = requestAnimationFrame(() => advance(16));
  });
}

export function renderRouteList(list, entries, immediate = false) {
  lists.get(list)?.();
  if (list.childElementCount !== entries.length) list.replaceChildren();
  let offset = 0;
  function draw(limit) {
    let rows = 0;
    while (offset < entries.length && rows < limit) {
      const entry = entries[offset];
      const lazy = typeof entry === 'function';
      const node = lazy ? entry() : entry;
      const current = list.children[offset++];
      if (lazy) rows++;
      if (node === current || (!lazy && node.isEqualNode(current ?? null))) continue;
      if (current) current.replaceWith(node);
      else list.append(node);
    }
    return offset === entries.length;
  }
  if (!draw(immediate ? Infinity : 40)) runBatches(list, draw);
}

// String-based views insert the returned markup in the same turn. Each tail belongs
// to its own marker, so a filter change can never append to the replacement list.
let sequence = 0;
export function progressiveMarkup(rows, render, appended) {
  let offset = 48;
  const first = rows.slice(0, offset).map(render).join('');
  if (rows.length <= offset) return first;
  const id = 'cfo-list-tail-' + ++sequence;
  queueMicrotask(() => {
    const marker = document.getElementById(id);
    if (!marker) return;
    runBatches(marker, limit => {
      const batch = rows.slice(offset, offset + limit);
      marker.insertAdjacentHTML('beforebegin', batch.map(render).join(''));
      appended?.(marker.parentElement);
      offset += batch.length;
      if (offset >= rows.length) marker.remove();
      return !marker.isConnected;
    });
  });
  return first + '<template id="' + id + '"></template>';
}

function listStyles() {
  const style = document.createElement('style');
  style.textContent = `@media screen {
    [data-route=drive-mode] body, [data-route=schedule] body { background-size:100% 525px; background-repeat:no-repeat }
    :root, #workspace :is(.stockroom,.drive,.bt), #app #workspace :is(.stockroom,.drive,.bt) :is(button,a,input,select,dd,dt) {
      font-family:"Segoe UI", "Segoe UI Emoji", "Segoe UI Symbol", system-ui, sans-serif;
    }
    #app #workspace :is(.stockroom,.drive,.bt) :is(button,small,span,label,dt,select) { font-weight:400 }
    #app #workspace :is(.stockroom,.drive,.bt) :is(b,strong,dd,.op-zone), header .stock-brand { font-weight:700 }
    #app #workspace .stockroom :is(.sr-pills button,.sr-step b,.sr-chips button,.sr-details,.sr-totals) { font-size:14px }
    #app #workspace .stockroom :is(.sr-crumb,.sr-ready) { font-size:12px }
    #app #workspace .stockroom :is(h2,h3,.sr-bottom a) { font-weight:700 }
    #home-modules { scroll-behavior:auto }
    #workspace :where(.farm-card, [data-job], .sr-product, .bt > article:nth-of-type(n+3), .sf-plan-grid label) {
      content-visibility: auto; contain-intrinsic-size: 112px;
    }
    /* Include the card's border and padding in the 112px estimate. */
    #workspace .farm-card { contain-intrinsic-height:98px }
  }`;
  document.head.append(style);
}

function navigate(event) {
  if (event.defaultPrevented || event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  const link = event.target.closest('#workspace-menu a, #view-home a, #mobile-nav a, .bar a, .sr-bottom a, .drive-switch a, .social nav a');
  if (!link?.matches('a[href^="#"]:not([target],[download])') || !link.hash || link.hash === location.hash) return;
  event.preventDefault();
  navigateTo(link.hash);
}

export function navigateTo(hash) {
  const oldURL = location.href;
  history.pushState({ previousView: location.hash || '#home' }, '', hash);
  window.dispatchEvent(new HashChangeEvent('hashchange', { oldURL, newURL: location.href }));
}

function dockLinks(nav, ids, session) {
  const links = quickTabs().filter(tab => tab.id === 'home' || ids.has(tab.id === 'snap' ? 'flash' : tab.id)).map(quickLink);
  const vault = links.find(link => link.hash === '#personal-finance');
  if (vault && session?.rights.vault) vault.href = '#hub?tab=household-finance';
  nav.replaceChildren(...links);
  nav.style.setProperty('--tab-count', links.length);
  return links;
}

export function wireNavigation(onStock) {
  listStyles();
  document.addEventListener('click', navigate);
  window.addEventListener('keydown', laptopKeys);
  const home = document.getElementById('workspaces');
  const menu = document.getElementById('menu-links');
  const dock = document.getElementById('mobile-nav');
  let tabs;
  wireDrawer(menu);
  let last, launcher;
  let session;
  return (route, username) => {
    const visible = launcherModules(username);
    const ids = new Set(visible.map(item => item.id));
    const active = route?.id ?? 'home';
    const hash = route?.mode === 'av' ? '#av' : '#' + active;
    const selected = ids.has(location.hash.slice(1)) ? location.hash : hash;
    const scope = familySession(username);
    const identity = [username, scope?.person.role, scope?.rights.vault, ...ids].join('|');
    const key = [identity, active, selected, location.hash].join('|');
    if (key === last) return;
    last = key;
    document.documentElement.dataset.route = active;
    document.documentElement.toggleAttribute('data-public', Boolean(route?.public));
    if (launcher !== identity) {
      launcher = identity;
      session?.abort();
      session = new AbortController();
      tabs = dockLinks(dock, ids, scope);
      mountCommands(ids, scope, session.signal);
      onStock();
      mountLauncher(home, menu, visible, username, session.signal, items => {
        onStock(items);
        paintStock(items);
      });
    }
    if (active !== 'home' && home.classList.contains('organizing')) home.querySelector('#organize').click();
    const related = { flash: '#snap', hub: '#que', 'household-banking': '#personal-finance', 'private-finance': '#personal-finance' };
    const selectedTab = location.hash === '#hub?tab=household-finance' ? location.hash : related[active] ?? '#' + active;
    highlight(tabs, selectedTab);
    highlight(menu.children, selected);
  };
}
