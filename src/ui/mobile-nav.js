import { visibleWorkspaces, workspaces } from '../core/module-registry.js';

export function quickTabs(workspaces) {
  const crops = workspaces.find(route => route.id === 'agronomy');
  return [
    { id: 'home', label: 'Home', icon: 'house' },
    { id: 'map-zones', label: 'Map', icon: 'map' },
    crops ? { id: crops.id, label: 'Crops', icon: crops.icon }
      : { id: 'schedule', label: 'Schedule', icon: 'calendar' },
    { id: 'inventory', label: 'Stock', icon: 'box' }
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
  const tabs = quickTabs(workspaces).map(quickLink);
  open.before(...tabs);
  open.onclick = () => sheet.showModal();
  menu.onclick = event => {
    if (event.target.closest('a')) sheet.close();
  };
  return (route, username) => {
    const links = visibleWorkspaces(username).map(workspaceLink);
    document.querySelector('#view-home .section-title span').textContent = links.length;
    home.replaceChildren(...links);
    menu.replaceChildren(...links.map(link => link.cloneNode(true)));
    const hash = '#' + (route?.id ?? 'home');
    for (const link of [...tabs, ...menu.children]) {
      if (link.hash === hash) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    }
    open.classList.toggle('current', Boolean(route && !route.public && !tabs.some(link => link.hash === hash)));
  };
}
