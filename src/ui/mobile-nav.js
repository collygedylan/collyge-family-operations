import { visibleWorkspaces } from '../core/module-registry.js';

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

function quickLink({ id, label, icon }) {
  const link = document.createElement('a');
  link.href = '#' + id;
  link.innerHTML = '<svg aria-hidden="true"><use href="#' + icon + '"/></svg>';
  link.append(label);
  return link;
}

export function wireNavigation() {
  const home = document.getElementById('workspaces');
  const sheet = document.getElementById('workspace-menu');
  const menu = document.getElementById('menu-links');
  const open = document.getElementById('open-menu');
  const tabs = quickTabs().map(quickLink);
  open.before(...tabs);
  open.onclick = () => sheet.showModal();
  menu.onclick = event => {
    if (event.target.closest('a')) sheet.close();
  };
  let last;
  return (route, username) => {
    const visible = visibleWorkspaces(username);
    const ids = new Set(visible.map(item => item.id));
    const active = route?.id ?? 'home';
    const key = [username, active, route?.mode, ...ids].join('|');
    if (key === last) return;
    last = key;
    if (ids.has('drive-mode')) {
      ids.add('av');
      visible.splice(1, 0, { id: 'av', title: 'Crop & Stand AV', icon: 'sprout' });
    }
    const links = visible.map(workspaceLink);
    const pulses = document.querySelectorAll('#view-home .pulse');
    const pulseRoutes = new Set(Array.from(pulses, link => link.hash));
    for (const link of pulses) link.hidden = !ids.has(link.hash.slice(1));
    for (const link of tabs) link.hidden = link.hash !== '#home' && !ids.has(link.hash.slice(1));
    const count = tabs.filter(tab => !tab.hidden).length + 1;
    open.parentElement.style.setProperty('--tab-count', count);
    document.querySelector('.pool-shortcut').hidden = !ids.has('map-zones');
    const tiles = links.filter(link => !pulseRoutes.has(link.hash));
    document.querySelector('#view-home .section-title span').textContent = tiles.length;
    home.replaceChildren(...tiles);
    menu.replaceChildren(...links.map(link => link.cloneNode(true)));
    const hash = '#' + active;
    const menuHash = route?.mode === 'av' ? '#av' : hash;
    for (const link of [...tabs, ...menu.children]) {
      const selected = tabs.includes(link) ? hash : menuHash;
      if (link.hash === selected) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    }
    open.classList.toggle('current', Boolean(route && !route.public && !tabs.some(link => link.hash === hash)));
  };
}
