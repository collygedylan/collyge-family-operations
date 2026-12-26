import { batchUpsert, fetchPublicCatalog, getSnapshot, upsertRow } from '../core/cfo-data-client.js';
import { designs, shopData } from './woodshop-bom-engine.js';

const extras = {
  'FARM-BERRIES': 'Seasonal berry box',
  'FARM-ORCHARD': 'Orchard harvest box',
  'RESERVE-TREES': 'Choose-and-Cut Christmas Tree',
  'RESERVE-UPICK': 'U-Pick reservation'
};
export const headers = ['Name', 'Company', 'Address 1', 'Address 2', 'City', 'State', 'Zip', 'Country',
  'Email', 'Phone', 'Weight (oz)', 'Length', 'Width', 'Height', 'Order ID', 'SKU'];
export const dimensions = headers.slice(10, 14);
export const required = ['Name', 'Address 1', 'City', 'State', 'Zip', 'Country', ...dimensions];
const marker = /(?:^|\n)\[Store (ON|OFF)\] ([^\n]*)/;
const stripe = /^https:\/\/buy\.stripe\.com\/[a-zA-Z0-9_-]+$/;
const idPattern = /^[A-Za-z0-9][A-Za-z0-9_-]{0,159}$/;
const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });

export function dollars(value) {
  return value == null || value === '' ? 'Price pending' : usd.format(value);
}

export function storeLive(snapshot) {
  const setting = snapshot.App_Settings.find(row => row.key === 'store_live');
  return /^(true|on|1)$/i.test(String(setting?.value));
}

function known(id) {
  return Object.hasOwn(designs, id) || Object.hasOwn(extras, id);
}

function product(row) {
  const text = String(row.description ?? '');
  const metadata = marker.exec(text);
  const url = metadata?.[2]?.trim() ?? '';
  const kit = Object.hasOwn(designs, row.id);
  const group = kit ? 'Wood shop kits' : row.id.startsWith('RESERVE-') ? 'Reservations' : 'Farm goods';
  return {
    id: row.id, name: row.name, price: row.price ?? '', kit, group,
    description: text.replace(marker, '').replace(/(?:^|\n)Assembly PDF: [^\n]*/g, '').trim(),
    published: String(row.published).toLowerCase() === 'true',
    enabled: metadata?.[1] === 'ON', link: stripe.test(url) ? url : '',
    photo: /^https:\/\/drive\.google\.com\/thumbnail\?id=[\w-]+(?:&sz=w\d+)?$/.test(row.photo_url) ? row.photo_url : ''
  };
}

function listings(snapshot) {
  const rows = new Map(snapshot.Woodshop_SKUs.filter(row => known(row.id)).map(row => [row.id, row]));
  for (const [id, name] of Object.entries(extras)) {
    if (!rows.has(id)) rows.set(id, { id, name, published: false });
  }
  return [...rows.values()];
}

export function products(snapshot) {
  return listings(snapshot).map(product);
}

// The public endpoint returns published items, without the private App_Settings table.
export async function customerCatalog() {
  const data = await fetchPublicCatalog();
  if (!Array.isArray(data.items)) throw Error('Catalog unavailable.');
  if (/^(false|off|0)$/i.test(String(data.store_live))) return [];
  return data.items.filter(row => known(row.id) && String(row.published ?? true).toLowerCase() === 'true')
    .map(product).filter(item => item.enabled && item.link && Number(item.price) > 0);
}

function marked(row, live, link) {
  const original = String(row.description ?? '').replace(marker, '').trim();
  const stamp = '[Store ' + (live ? 'ON' : 'OFF') + '] ' + link;
  return { ...row, description: [original, stamp].filter(Boolean).join('\n') };
}

export function saveListing(input) {
  const snapshot = getSnapshot();
  const row = listings(snapshot).find(item => item.id === input.sku);
  if (!row) throw Error('Choose a product.');
  const link = input.link.trim();
  if (link && !stripe.test(link)) throw Error('Use a direct https://buy.stripe.com/ Payment Link without parameters.');
  const price = Number(input.price);
  if (input.published && (!link || !(price > 0))) throw Error('Add a positive price and Stripe link before listing.');
  if (!Number.isFinite(price) || price < 0) throw Error('Check the price.');
  const detail = input.description.trim();
  if (/\[Store |Assembly PDF:/i.test(detail)) throw Error('Use plain product copy.');
  const pdf = row.description?.match(/(?:^|\n)(Assembly PDF: [^\n]*)/)?.[1];
  const description = [detail, pdf].filter(Boolean).join('\n');
  const updated = { ...row, description, published: Boolean(input.published), price: input.price === '' ? '' : price };
  upsertRow('Woodshop_SKUs', marked(updated, storeLive(snapshot), link));
}

export function toggleStore() {
  const snapshot = getSnapshot();
  const next = !storeLive(snapshot);
  const rows = snapshot.Woodshop_SKUs.filter(row => known(row.id));
  const eligible = rows.map(product).some(item => item.published && item.link && Number(item.price) > 0);
  if (next && !eligible) throw Error('Publish a priced product with a Stripe link first.');
  const changes = rows.map(row => marked(row, next, product(row).link));
  if (changes.length) batchUpsert('Woodshop_SKUs', changes);
  try {
    upsertRow('App_Settings', { key: 'store_live', value: String(next) });
  } catch (error) {
    if (rows.length) batchUpsert('Woodshop_SKUs', rows);
    throw error;
  }
  return next;
}

function positive(value, label, whole = false) {
  const number = Number(value);
  if (!Number.isFinite(number) || number <= 0 || (whole && !Number.isSafeInteger(number))) throw Error('Check ' + label + '.');
  return number;
}

function orderInfo(row) {
  if (!String(row.notes ?? '').startsWith('{')) return {};
  const info = JSON.parse(row.notes);
  if (!info || typeof info !== 'object') throw Error('Invalid order record.');
  return info;
}

export function openOrders(snapshot) {
  return snapshot.Store_Orders.filter(row => /^(paid|open|to_pack)$/i.test(row.status))
    .map(row => ({ row, info: orderInfo(row) }));
}

export function parcelDefaults(snapshot, sku) {
  const row = snapshot.Woodshop_SKUs.find(item => item.id === sku);
  if (!row || !Object.hasOwn(designs, sku)) return [];
  const [length, width, height, pounds] = shopData(row).parcel;
  return [Math.ceil(pounds * 16), length, width, height];
}

function shippingFields(input) {
  const values = Object.fromEntries(headers.slice(0, 14).map(key => [key, String(input[key] ?? '').trim()]));
  for (const key of required) {
    if (!values[key]) throw Error('Missing ' + key + '.');
  }
  for (const key of dimensions) values[key] = positive(values[key], key);
  return values;
}

export function addPaidOrder(input) {
  const snapshot = getSnapshot();
  const id = input.id.trim();
  const customer = input.Name.trim();
  if (!input.confirmed || !idPattern.test(id) || !customer || !known(input.sku)) throw Error('Check payment, order ID, name and SKU.');
  if (snapshot.Store_Orders.some(row => row.id === id)) throw Error('Order ID already recorded.');
  const quantity = positive(input.quantity, 'quantity', true);
  const total = positive(input.total, 'payment total');
  const pickup = input.mode === 'pickup';
  if (!pickup && !Object.hasOwn(designs, input.sku)) throw Error('Farm goods and reservations are pickup only.');
  const address = pickup ? { Email: input.Email, Phone: input.Phone } : shippingFields(input);
  const notes = JSON.stringify({ pickup, address, slot: pickup ? input.slot : '', recorded: new Date().toISOString() });
  upsertRow('Store_Orders', { id, customer, sku_id: input.sku, quantity, total, status: 'Paid', notes });
}

function cell(value) {
  const raw = String(value ?? '');
  const safe = /^[\s\u0000-\u001f]*[=+@-]/.test(raw) ? "'" + raw : raw;
  return '"' + safe.replaceAll('"', '""') + '"';
}

export function pirateShipCsv(snapshot) {
  const lines = [headers.join(',')];
  for (const { row, info } of openOrders(snapshot)) {
    if (info.pickup) continue;
    const address = shippingFields({ ...info.address, Name: row.customer });
    const fields = { ...address, 'Order ID': row.id, SKU: row.sku_id };
    lines.push(headers.map(key => cell(fields[key])).join(','));
  }
  if (lines.length === 1) throw Error('There are no open shipments.');
  return lines.join('\r\n');
}

function kitDeduction(snapshot, order) {
  const row = snapshot.Woodshop_SKUs.find(entry => entry.id === order.sku_id);
  if (!row) throw Error('Missing wood shop kit.');
  const info = shopData(row);
  const qty = positive(order.quantity, 'quantity', true);
  const left = info.on_hand_finished_qty - qty;
  if (!Number.isSafeInteger(left) || left < 0) throw Error('Not enough finished kits. Check the wood shop.');
  const key = /"on_hand_finished_qty":\d+/g;
  const notes = String(row.notes ?? '');
  if (notes.match(key)?.length !== 1) throw Error('Check the finished count in the wood shop.');
  const updated = { ...row, notes: notes.replace(key, '"on_hand_finished_qty":' + left) };
  if (shopData(updated).on_hand_finished_qty !== left) throw Error('The finished count could not be updated.');
  return { tab: 'Woodshop_SKUs', row, updated };
}

function cartonDeduction(snapshot) {
  const row = snapshot.Containers_Supplies.find(entry => entry.id === 'CARTON');
  if (!String(row?.quantity ?? '').trim()) throw Error('Set carton stock in Inventory first.');
  const quantity = positive(row.quantity, 'available cartons', true) - 1;
  return { tab: 'Containers_Supplies', row, updated: { ...row, quantity } };
}

function applyShipment(changes) {
  const applied = [];
  try {
    for (const change of changes) {
      upsertRow(change.tab, change.updated);
      applied.push(change);
    }
  } catch (error) {
    for (const change of applied.reverse()) upsertRow(change.tab, change.row);
    throw error;
  }
}

export function fulfill(id, tracking, alreadyBoxed = false) {
  const snapshot = getSnapshot();
  const order = openOrders(snapshot).find(entry => entry.row.id === id);
  if (!order) throw Error('This order is no longer open.');
  const { row, info } = order;
  const code = tracking.trim();
  if (!info.pickup && !/^[a-zA-Z0-9][a-zA-Z0-9 -]{2,99}$/.test(code)) throw Error('Enter the carrier tracking number.');
  const changes = [];
  if (Object.hasOwn(designs, row.sku_id)) changes.push(kitDeduction(snapshot, row));
  if (!info.pickup && !alreadyBoxed) changes.push(cartonDeduction(snapshot));
  const status = info.pickup ? 'Collected' : 'Shipped';
  const notes = JSON.stringify({ ...info, tracking: code, completed: new Date().toISOString(), alreadyBoxed });
  changes.push({ tab: 'Store_Orders', row, updated: { ...row, notes, status } });
  applyShipment(changes);
}

export function closedOrders(snapshot) {
  return snapshot.Store_Orders.filter(row => ['Shipped', 'Collected'].includes(row.status))
    .map(row => ({ row, info: orderInfo(row) })).sort((a, b) => String(b.info.completed).localeCompare(a.info.completed));
}
