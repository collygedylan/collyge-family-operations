import { connectBrain } from '../views/farm-brain-assistant.js';
import { accountName, accounts, moduleAccess, canAccessBostonTracker, isHouseholdFinanceAuthorized, isManager } from './family-auth.js';
import { point, resolveZone } from './zone-code-registry.js';

const storefront = () => import('../views/storefront-view.js');
const tracker = Object.freeze({
  id: 'boston-tracker', title: 'Boston Tracker', icon: 'calendar',
  load: () => import('../views/boston-tracker-view.js')
});
const personal = Object.freeze({
  id: 'personal-finance', title: 'Personal Finance', icon: 'banknote',
  load: () => import('../views/personal-finance-view.js')
});
const banking = Object.freeze({
  id: 'household-banking', title: 'Household Banking & Bills', icon: 'shield',
  load: () => import('../views/household-banking-view.js')
});
const privateFinance = Object.freeze({
  id: 'private-finance', title: 'Finance', icon: 'banknote',
  load: () => import('../views/private-finance-view.js')
});

export const workspaces = Object.freeze([
  { id: 'drive-mode', title: 'Drive Mode & AV', icon: 'sprout', refreshOnOpen: true,
    load: () => import('../views/drive-av-view.js') },
  { id: 'que', title: 'Que · Requests & Holds', icon: 'calendar', refreshOnOpen: true,
    load: () => import('../views/que-workspace-view.js') },
  { id: 'smart-field', title: 'Smart Field & GDD Guard', icon: 'sprout', refreshOnOpen: true,
    load: () => import('../views/smart-field-guard-view.js') },
  { id: 'map-zones', title: 'Map, Zones & Irrigation', icon: 'map', refreshOnOpen: true,
    load: () => import('../views/map-zones-view.js') },
  { id: 'schedule', title: '5-Yr Planting & Field Schedule', icon: 'calendar',
    load: () => import('../views/schedule-view.js') },
  { id: 'inventory', title: 'Picking & Container Par', icon: 'basket',
    load: () => import('../views/inventory-containers-view.js') },
  { id: 'stockroom', title: 'Stock Room', icon: 'box',
    load: () => import('../views/stockroom-view.js') },
  { id: 'woodshop', title: 'Wood Shop & QR Manuals', icon: 'hammer',
    load: () => import('../views/woodshop-view.js') },
  { id: 'labor', title: 'Family Labor Tracker', icon: 'people',
    load: () => import('../views/labor-view.js') },
  { id: 'finance', title: 'Cash Guard & Tax Vault', icon: 'shield',
    load: () => import('../views/finance-tax-view.js') },
  { id: 'storefront', title: 'Docks & Orders', icon: 'store', refreshOnOpen: true, load: storefront },
  { id: 'agronomy', title: 'Crops, Landscape & Agronomy', icon: 'sprout',
    load: () => import('../views/crop-agronomy-view.js') },
  { id: 'ops-equipment', title: 'Equipment & Ops Log', icon: 'hammer', refreshOnOpen: true,
    load: () => import('../views/ops-equipment-view.js') },
  { id: 'materials-bom', title: 'Materials, Solar & Irrigation BOM', icon: 'basket',
    load: () => import('../views/materials-bom-view.js') },
  { id: 'holiday-decor', title: '🎄 Holiday Decorating', icon: 'calendar', refreshOnOpen: true,
    load: () => import('../views/holiday-decor-view.js') },
  { id: 'farm-photos', title: '📸 Farm Photos', icon: 'map', refreshOnOpen: true,
    load: () => import('../views/farm-photos-view.js') },
  { id: 'profit-mulch', title: '💰 Plant Profit, Timers & Mulch', icon: 'sprout', refreshOnOpen: true,
    load: () => import('../views/plant-profit-mulch-view.js') },
  { id: 'farm-brain', title: '🧠 COL-BRAIN · Farm AI', icon: 'sprout',
    load: () => import('../views/farm-brain-assistant.js') },
  { id: 'comms', title: '📻 PTT, Chat & Call', icon: 'people',
    load: () => import('../views/family-comms-view.js') },
  { id: 'kitchen', title: 'Kitchen & Meals', icon: 'basket',
    load: () => import('../views/kitchen-view.js') },
  { id: 'wall', title: 'The Collyge Wall', icon: 'people',
    load: () => import('../views/wall-view.js') },
  { id: 'flash', title: 'Collyge Flash', icon: 'sprout',
    load: () => import('../views/flash-view.js') },
  { id: 'hub', title: 'Hub', icon: 'house', refreshOnOpen: true,
    load: () => import('../views/hub-view.js') }
]);

const manager = Object.freeze({
  id: 'table-management', title: 'Managers · Table Management', icon: 'people', refreshOnOpen: true,
  load: () => import('../views/table-management-view.js')
});

function allowed(id, username) {
  if (moduleAccess(username, id) === 'HIDDEN') return false;
  if (id === privateFinance.id) return isManager(username) && isHouseholdFinanceAuthorized(username);
  if (id === personal.id) return isHouseholdFinanceAuthorized(username);
  if (id === tracker.id) return canAccessBostonTracker(username);
  if (id === 'household-banking') return isHouseholdFinanceAuthorized(username);
  if (id === 'table-management') return isManager(username);
  if (!username) return true;
  return accounts.some(account => accountName(account.username) === accountName(username));
}

export function visibleWorkspaces(username) {
  const visible = workspaces.filter(item => allowed(item.id, username));
  if (allowed(manager.id, username)) visible.push(manager);
  if (allowed(personal.id, username)) visible.push(personal);
  if (allowed(banking.id, username)) visible.push(banking);
  if (allowed(privateFinance.id, username)) visible.push(privateFinance);
  if (allowed(tracker.id, username)) visible.push(tracker);
  return visible;
}

const launchLabels = new Map([
  ['map-zones', 'Map & Zones'], ['agronomy', 'Agronomy'], ['schedule', 'Monthly Plan'],
  ['smart-field', 'GDD Guard'], ['profit-mulch', 'Profit & Tags'], ['farm-photos', 'Farm Photos'],
  ['finance', 'Cash & Labor'], ['inventory', 'Container Par'], ['ops-equipment', 'Ops Equipment'],
  ['labor', 'Family Labor'], ['table-management', 'Table Mgmt'], ['household-banking', 'Household Vault'],
  ['farm-brain', 'Farm AI'], ['comms', 'Family Comms'], ['que', 'Action Que'],
  ['woodshop', 'Workshop & QR Manuals'], ['materials-bom', 'Solar & Irrigation BOM'], ['holiday-decor', 'Holiday Planner']
]);

const shortcuts = [
  { id: 'stockroom?tab=TOOLS', title: 'Wood Shop', icon: 'hammer', tab: 'TOOLS' },
  { id: 'stockroom?tab=SUPPLIES', title: 'Materials BOM', icon: 'box', tab: 'SUPPLIES' },
  { id: 'stockroom?tab=HOLIDAY_DECOR', title: 'Holidays', icon: 'tree', tab: 'HOLIDAY_DECOR' }
];

const firstPages = [
  'map-zones', 'agronomy', 'schedule', 'smart-field', 'profit-mulch', 'farm-photos',
  ...shortcuts.map(item => item.id), 'map-zones/27.PH-POOL', 'finance', 'stockroom'
];

export function launcherModules(username) {
  const icons = { flash: 'camera', 'farm-photos': 'camera', 'profit-mulch': 'banknote', 'table-management': 'table' };
  const entries = new Map();
  for (const route of visibleWorkspaces(username)) {
    const { id, icon } = route;
    const title = launchLabels.get(id) ?? route.title;
    entries.set(id, { id, title, icon: icons[id] ?? icon, tab: id === 'stockroom' ? 'ALL' : null });
  }
  if (allowed('av', username)) entries.set('av', { id: 'av', title: 'Crop & Stand AV', icon: 'basket' });
  if (entries.has('map-zones')) {
    const id = 'map-zones/27.PH-POOL';
    entries.set(id, { id, title: 'Pool Hangout', icon: 'waves' });
  }
  if (entries.has('stockroom')) {
    for (const link of shortcuts) entries.set(link.id, link);
  }
  const sequence = new Set([...firstPages, ...entries.keys()]);
  return [...sequence].filter(id => entries.has(id)).map(id => entries.get(id));
}

function mapRoute(id, params) {
  const match = /^map-zones\/([\w.-]{1,64})$/.exec(id);
  if (!match) return null;
  const zoneCode = match[1] === '27.PH-HSE' ? '27.LS-HSE' : match[1];
  if (zoneCode !== 'ALL' && !resolveZone(zoneCode)) return null;
  let camera;
  if (params.has('lat') || params.has('lng')) {
    const coords = [params.get('lat'), params.get('lng')];
    if (!coords.every(value => /^-?\d+(?:\.\d+)?$/.test(value))) return null;
    camera = coords.map(Number);
    if (!point(camera)) return null;
  }
  return { ...workspaces.find(item => item.id === 'map-zones'), zoneCode, camera };
}

function routeFor(hash) {
  const raw = hash.replace(/^#/, '');
  const id = raw.split('?', 1)[0];
  const params = new URLSearchParams(raw.slice(id.length + 1));
  if (id === 'drive-mode' && params.has('tag')) {
    return { ...workspaces[0], tagId: params.get('tag')?.trim() ?? '' };
  }
  if (id === 'av' || id === 'crop-stand-av') return { ...workspaces[0], mode: 'av' };
  if (id === 'action-que') return workspaces.find(item => item.id === 'que');
  if (id === 'snap') return { ...workspaces.find(item => item.id === 'flash'), title: 'Collyge Snap' };
  if (id === 'docks' || id === 'docks-orders') {
    return { ...workspaces.find(item => item.id === 'storefront'), title: 'Docks · Stand & Orders', refreshOnOpen: true };
  }
  if (id === 'shop') return { id, title: 'Shop', public: true, load: storefront };
  if (id.startsWith('map-zones/')) return mapRoute(id, params);
  const plant = /^agronomy\/([A-Z0-9_]{1,48})$/.exec(id);
  if (plant) return { ...workspaces.find(item => item.id === 'agronomy'), plantId: plant[1] };
  const manual = /^manual\/([\w-]{1,128})$/.exec(id);
  if (manual) {
    return { id: 'manual', title: 'Assembly Manual', public: true, sku: manual[1],
      load: () => import('../views/manual-reader-view.js') };
  }
  if (id === manager.id) return manager;
  if (id === tracker.id) return tracker;
  if (id === personal.id) return personal;
  if (id === banking.id) return banking;
  if (id === privateFinance.id) return privateFinance;
  return workspaces.find(item => item.id === id) ?? null;
}

export function resolveRoute(hash, username) {
  const route = routeFor(hash);
  if (!route || route.public) return route;
  if (!allowed(route.mode === 'av' ? 'av' : route.id, username)) return null;
  return username ? { ...route, viewer: username } : route;
}

export async function loadView(route) {
  try {
    const module = await route.load();
    if (typeof module.mountView !== 'function') throw new Error('Missing mountView');
    if (route.public || [banking.id, tracker.id, personal.id, privateFinance.id].includes(route.id)) return module.mountView;
    const render = typeof document === 'undefined' ? module.mountView : (el, ctx) => {
      connectBrain(ctx.state);
      return module.mountView(el, ctx);
    };
    if (!route.viewer || route.id === manager.id) return render;
    const { mountAuthorized } = await import('../views/user-role-access-panel.js');
    return (el, ctx) => mountAuthorized(el, ctx, render, actor => allowed(route.mode === 'av' ? 'av' : route.id, actor));
  } catch (error) {
    if (error.code === 'ERR_MODULE_NOT_FOUND' || /failed to fetch dynamically imported module|importing a module script failed|error loading dynamically imported module/i.test(error.message)) {
      return null;
    }
    throw error;
  }
}
