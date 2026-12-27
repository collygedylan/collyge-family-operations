import { getSnapshot, syncNow, upsertRow } from './cfo-data-client.js';
import { savedLogin } from './family-auth.js';
import { state } from './state.js';
import { areas, plantTotals, point, resolveZone } from './zone-code-registry.js';

export const photoKey = 'farm_photos_approvals_json';
export const canReview = name => name === 'dylan_collyge' || name === 'clarissa_collyge';
export const plans = {
  'pool-hangout-render.jpg': 'Pool terrace concept',
  'homestead-blueprint.jpg': 'Master planting blueprint',
  'google-earth-zones.jpg': 'Aerial zone diagram'
};

function entry(id, file, title, description, targetSlot, codes, lat, lng) {
  const src = './assets/' + file;
  return Object.freeze({ id: 'PHOTO-' + id, src, title, description, targetSlot, hasBundledAsset: true,
    blockCodes: Object.freeze(codes.split(' ')), lat, lng, status: 'APPROVED', approvedSource: src,
    approvedBy: 'dylan_collyge', approvedAt: '2026-12-27T00:06:35Z' });
}

export const photoCatalog = Object.freeze([
  entry('AERIAL', 'homestead-vision.jpg', 'Homestead vision', 'Black and white homestead with the sunken lumber terrace · Westville, Oklahoma',
    'HOME_HERO', 'ALL', 36.02255, -94.60875),
  entry('DRV', 'farm-driveway.jpg', 'Driveway & cherry loop', 'Grey asphalt S-curve, frameless pine-bark native beds and dwarf bush cherries.',
    'ZONE_DRAWER', '27.LS-DRV 27.CH-Z2', 36.02218, -94.60968),
  entry('GATE', 'entrance-solar-gate.jpg', '24-Ft Dual Black Solar Gate & S 4725 Rd Fence',
    'Two 12 ft matte-black swing gates between black 6×6 posts and 2×6 rails.',
    'ZONE_DRAWER', '27.LS-DRV 27.LS-RD', 36.02218, -94.60968),
  entry('XMAS', 'fence-solar-christmas.jpg', 'Solar Fence Christmas Lights & Year-Round Driveway Bollards',
    'Dusk lighting on both sides of the gate and solar bollards along the drive.',
    'ZONE_DRAWER', '27.LS-RD 27.LS-DRV', 36.02218, -94.60968),
  entry('HSE', 'farmhouse-front.jpg', '472620 · Farmhouse front', 'White brick, matte-black metal roof, hydrangeas and lawn sprinklers.',
    'ZONE_DRAWER', '27.LS-HSE 27.PH-HSE', 36.02186, -94.61034),
  entry('POOL', 'sunken-terrace.jpg', 'Sunken pool terrace', 'Stacked 6×6 lumber retaining wall & wide lumber steps, fire pit, waterfall and 42 × 16 pavilion with crisp white siding and a matte-black 26-ga metal roof.',
    'POOL_BUILD', '27.PH-POOL 27.LS-POOL', 36.02171, -94.61038),
  entry('GH', 'greenhouse-berries.jpg', 'Greenhouse & berries', 'Gothic greenhouse, white and black well house, three-bay shed and bush cherry loop.',
    'AGRONOMY_BLOCK', '27.BR-1B 27.CIT-GH 27.LS-RD', 36.02262, -94.60978),
  entry('NW', 'north-wedge-trees.jpg', 'Upper North Wedge', 'Leyland Cypress and Carolina Sapphire rows with 8 ft BigDog alleys.',
    'AGRONOMY_BLOCK', '27.CT-NW1 28.CT-NW2', 36.02338, -94.61042),
  entry('SHOP', 'wood-shop.jpg', 'Wood shop', '32×30 Wood Shop and paved asphalt loop at the south oak treeline.',
    'ZONE_DRAWER', 'BLD-SHP', 36.02182, -94.61003),
  entry('SE', 'orchard-southeast.jpg', 'Southeast orchard & trees', 'Southeast fence, 20 ft pickup headland and perpendicular Wave-2 tree rows.',
    'AGRONOMY_BLOCK', '28.OR-3A 28.CT-SE1 29.CT-SE2 30.CT-SE3 31.CT-SE4', 36.02158, -94.60762),
  entry('HEADLAND', 'road-fence-headland.jpg', 'S 4725 Rd · 20 ft grass headland',
    'Black 6×6 posts and 2×6 rails along Dad’s open lawn. The driveway pin is a reference for the roadside view.',
    'ZONE_DRAWER', '27.LS-RD', 36.02218, -94.60968),
  entry('BLUEPRINT', 'homestead-blueprint.jpg', plans['homestead-blueprint.jpg'], 'Master site plan and landscape beds.',
    'VISION_HUB', 'ALL', 36.02255, -94.60875),
  entry('ZONES', 'google-earth-zones.jpg', plans['google-earth-zones.jpg'], 'Google Earth red-line reference aerial.',
    'VISION_HUB', 'ALL', 36.02255, -94.60875)
]);

export const assignable = areas.flatMap(area => [area.code, ...area.lots.map(lot => lot.code)]);

export function badge(code) {
  if (code === 'ALL') return 'ALL ZONES · ' + plantTotals.all.toLocaleString('en-US') + ' plants';
  if (code === 'BLD-SHP') return 'BLD-SHP · 32×30';
  const match = resolveZone(code);
  const item = match?.lot ?? match?.areas[0];
  return item?.quantity ? code + ' · ' + item.quantity.toLocaleString('en-US') : code;
}

export function driveId(url) {
  if (typeof url !== 'string' || !url.startsWith('https://drive.google.com/')) return;
  const link = new URL(url);
  const id = /^\/file\/d\/([\w-]+)(?:\/|$)/.exec(link.pathname)?.[1] ?? link.searchParams.get('id');
  if (id && /^[\w-]+$/.test(id)) return id;
}

function setting(snapshot, key) {
  const raw = snapshot?.App_Settings?.find(row => row.key === key)?.value;
  const data = raw ? JSON.parse(raw) : {};
  if (!data || Array.isArray(data) || typeof data !== 'object') throw Error('Invalid photo setting.');
  return data;
}

export function source(photo) {
  return photo.driveUrl || photo.src || '';
}

function staged(base, record, legacy) {
  if (!record && !legacy) return base;
  record ??= {};
  const driveUrl = record.driveUrl || legacy;
  if (driveUrl && !driveId(driveUrl)) throw Error('Invalid Drive photo.');
  const lat = record.lat ?? base.lat;
  const lng = record.lng ?? base.lng;
  if (!point([lat, lng])) throw Error('Invalid camera pin.');
  const photo = { ...base, driveUrl, lat, lng, status: 'PENDING',
    approvedAt: undefined, approvedBy: undefined, approvedSource: undefined };
  if (record.status === 'APPROVED' && canReview(record.approvedBy) && Number.isFinite(Date.parse(record.approvedAt))
    && source(photo) && record.approvedSource === source(photo)) {
    return { ...photo, status: 'APPROVED', approvedBy: record.approvedBy, approvedAt: record.approvedAt, approvedSource: source(photo) };
  }
  return photo;
}

function extra(id, record) {
  const code = record.code;
  if (!assignable.includes(code) || (!record.driveUrl && !Object.hasOwn(plans, record.file))) throw Error('Invalid area photo.');
  const src = record.file && Object.hasOwn(plans, record.file) ? './assets/' + record.file : '';
  const area = resolveZone(code).areas[0];
  const targetSlot = ['27.PH-POOL', '27.LS-POOL'].includes(code) ? 'POOL_BUILD' : area.quantity ? 'AGRONOMY_BLOCK' : 'ZONE_DRAWER';
  return { id, src, title: plans[record.file] ?? area.name, description: 'Added to ' + code, targetSlot,
    blockCodes: [code], hasBundledAsset: Boolean(src), status: 'PENDING' };
}

const previousSlots = { AERIAL: 'vision', POOL: 'pool', GH: 'greenhouse', SHOP: 'woodshop' };

export function farmPhotos(snapshot) {
  const records = setting(snapshot, photoKey);
  const old = setting(snapshot, 'property_media_json');
  const list = photoCatalog.map(item => staged(item, records[item.id], old[previousSlots[item.id.slice(6)]]));
  for (const [slot, code] of [['stand', 'BLD-STD'], ['blueprint', 'ALL'], ['zones', 'ALL']]) {
    if (!old[slot] && !records['LEGACY-' + slot]) continue;
    const item = { id: 'LEGACY-' + slot, title: 'Previous Drive ' + slot, description: 'Previously pinned in Vision Hub',
      blockCodes: [code], targetSlot: code === 'ALL' ? 'VISION_HUB' : 'ZONE_DRAWER', status: 'PENDING',
      lat: photoCatalog[0].lat, lng: photoCatalog[0].lng };
    list.push(staged(item, records[item.id], old[slot]));
  }
  for (const [id, record] of Object.entries(records)) {
    if (/^AREA-[a-f0-9-]{36}$/.test(id)) list.push(staged(extra(id, record), record));
  }
  return list;
}

export function getApprovedPhotoForSlotOrBlock(photos, target) {
  const parent = resolveZone(target)?.areas[0].code;
  const live = photos.filter(photo => photo.status === 'APPROVED' && canReview(photo.approvedBy) && photo.approvedAt);
  live.sort((a, b) => b.approvedAt.localeCompare(a.approvedAt));
  return live.find(photo => photo.targetSlot === target || photo.blockCodes.includes(target))
    ?? live.find(photo => photo.blockCodes.includes(parent))
    ?? live.find(photo => photo.blockCodes.some(code => resolveZone(code)?.areas[0].code === target));
}

export function photoStats(photos) {
  const approved = photos.filter(photo => photo.status === 'APPROVED').length;
  return { total: photos.length, pending: photos.length - approved, approved, custom: photos.filter(photo => photo.driveUrl).length };
}

function actor() {
  const name = state.username;
  if (!canReview(name) || state.preview || savedLogin()?.username !== name) throw Error('Dylan or Clarissa must sign in to review.');
  return name;
}

export function review(photo, action, username) {
  if (!canReview(username)) throw Error('Photo review is restricted.');
  const next = { status: 'PENDING', lat: photo.lat, lng: photo.lng, driveUrl: photo.driveUrl };
  if (photo.id.startsWith('AREA-')) {
    next.code = photo.blockCodes[0];
    next.file = photo.src?.split('/').pop();
  }
  if (action.type === 'approve') {
    if (!source(photo)) throw Error('Upload a photo first.');
    return { ...next, status: 'APPROVED', approvedBy: username, approvedAt: new Date().toISOString(), approvedSource: source(photo) };
  }
  if (action.type === 'unpublish') return next;
  if (action.type === 'pin' && point([action.lat, action.lng])) return { ...next, lat: action.lat, lng: action.lng };
  if (action.type === 'replace' && driveId(action.driveUrl)) return { ...next, driveUrl: action.driveUrl };
  throw Error('Invalid photo change.');
}

function samePhoto(current, expected) {
  return current && source(current) === source(expected) && current.lat === expected.lat && current.lng === expected.lng
    && current.approvedAt === expected.approvedAt;
}

function changeRecord(snapshot, action, name) {
  const records = setting(snapshot, photoKey);
  if (action.type === 'add') {
    const id = 'AREA-' + crypto.randomUUID();
    const { code, file, lat, lng, driveUrl } = action;
    const row = { code, file, lat, lng, driveUrl, status: 'PENDING' };
    staged(extra(id, row), row);
    return { ...records, [id]: row };
  }
  const photo = farmPhotos(snapshot).find(item => item.id === action.photo.id);
  if (!samePhoto(photo, action.photo)) throw Error('This photo changed. Review the latest version first.');
  return { ...records, [photo.id]: review(photo, action, name) };
}

export async function savePhoto(action, signal) {
  const name = actor();
  signal?.throwIfAborted();
  await syncNow();
  signal?.throwIfAborted();
  if (actor() !== name) throw Error('Session changed.');
  const value = JSON.stringify(changeRecord(getSnapshot(), action, name));
  if (value.length > 49000) throw Error('The photo setting is full. Archive records before adding more.');
  upsertRow('App_Settings', { key: photoKey, value });
  await syncNow();
  if (state.pending || state.syncError) throw Error('Saved on this device. Check Sheets sync.');
}
