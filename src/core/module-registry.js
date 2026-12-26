import { isHouseholdFinanceAuthorized } from './family-auth.js';
import { point, resolveZone } from './zone-code-registry.js';

const storefront = () => import('../views/storefront-view.js');
const banking = Object.freeze({
  id: 'household-banking', title: 'Household Banking & Bills', icon: 'shield',
  load: () => import('../views/household-banking-view.js')
});

export const workspaces = Object.freeze([
  { id: 'map-zones', title: 'Map, Zones & Irrigation', icon: 'map', refreshOnOpen: true,
    load: () => import('../views/map-zones-view.js') },
  { id: 'schedule', title: '5-Yr Planting & Field Schedule', icon: 'calendar',
    load: () => import('../views/schedule-view.js') },
  { id: 'inventory', title: 'Picking & Container Par', icon: 'basket',
    load: () => import('../views/inventory-containers-view.js') },
  { id: 'woodshop', title: 'Wood Shop & QR Manuals', icon: 'hammer',
    load: () => import('../views/woodshop-view.js') },
  { id: 'labor', title: 'Family Labor Tracker', icon: 'people',
    load: () => import('../views/labor-view.js') },
  { id: 'finance', title: 'Cash Guard & Tax Vault', icon: 'shield',
    load: () => import('../views/finance-tax-view.js') },
  { id: 'storefront', title: 'Online Store & Shipping', icon: 'store', load: storefront },
  { id: 'agronomy', title: 'Crops, Landscape & Agronomy', icon: 'sprout',
    load: () => import('../views/crop-agronomy-view.js') },
  { id: 'ops-equipment', title: 'Equipment & Ops Log', icon: 'hammer', refreshOnOpen: true,
    load: () => import('../views/ops-equipment-view.js') },
  { id: 'materials-bom', title: 'Materials, Solar, Irrigation & Holidays BOM', icon: 'basket',
    load: () => import('../views/materials-bom-view.js') },
  { id: 'farm-photos', title: '📸 Farm Photos', icon: 'map', refreshOnOpen: true,
    load: () => import('../views/farm-photos-view.js') }
]);

export function visibleWorkspaces(username) {
  return isHouseholdFinanceAuthorized(username) ? [...workspaces, banking] : workspaces;
}

function mapRoute(id) {
  const match = /^map-zones\/([\w.-]{1,64})(?:\?lat=(-?\d+(?:\.\d+)?)&lng=(-?\d+(?:\.\d+)?))?$/.exec(id);
  if (!match) return null;
  const zoneCode = match[1] === '27.PH-HSE' ? '27.LS-HSE' : match[1];
  if (zoneCode !== 'ALL' && !resolveZone(zoneCode)) return null;
  const camera = match[2] && [Number(match[2]), Number(match[3])];
  if (camera && !point(camera)) return null;
  return { ...workspaces.find(item => item.id === 'map-zones'), zoneCode, camera };
}

export function resolveRoute(hash, username) {
  const id = hash.replace(/^#/, '');
  if (id === 'shop') return { id, title: 'Shop', public: true, load: storefront };
  if (id.startsWith('map-zones/')) return mapRoute(id);
  const plant = /^agronomy\/([A-Z0-9_]{1,48})$/.exec(id);
  if (plant) return { ...workspaces.find(item => item.id === 'agronomy'), plantId: plant[1] };
  const manual = /^manual\/([\w-]{1,128})$/.exec(id);
  if (manual) {
    return { id: 'manual', title: 'Assembly Manual', public: true, sku: manual[1],
      load: () => import('../views/manual-reader-view.js') };
  }
  return visibleWorkspaces(username).find(item => item.id === id) ?? null;
}

export async function loadView(route) {
  try {
    const module = await route.load();
    if (typeof module.mountView !== 'function') throw new Error('Missing mountView');
    return module.mountView;
  } catch (error) {
    if (error.code === 'ERR_MODULE_NOT_FOUND' || /failed to fetch dynamically imported module|importing a module script failed|error loading dynamically imported module/i.test(error.message)) {
      return null;
    }
    throw error;
  }
}
