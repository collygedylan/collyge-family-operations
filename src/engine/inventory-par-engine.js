import { batchUpsert, getSnapshot, upsertRow } from '../core/cfo-data-client.js';

export const picking = ['Ready in Field', 'Picked Today', 'On 52x58 Stand', 'Sold/U-Pick', 'Cull'];
export const pipeline = ['Mist', 'Plug', '#1', '#3', 'Field/Sale'];
const stageKeys = ['MIST', 'PLUG', 'ONE', 'THREE', 'OUT'];
const potIds = { 2: 'POT_1', 3: 'POT_3' };
const prefix = 'GH_LINER_';
const counts = ['on_hand_qty', 'min_par_qty', 'allocated_21d_qty'];
const balance = 'operating_balance_usd';
const floor = 'minimum_cash_floor_usd';
const price = 'unit_cost_usd';
const dollars = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
const calendar = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Chicago' });
const harvest = /^Pick (\d{4}-\d{2}-\d{2}) (\d+\/\d+\/\d+\/\d+\/\d+) · /;

export function today() {
  return calendar.format(new Date());
}

export function money(cents) {
  return cents === null ? 'Unknown' : dollars.format(cents / 100);
}

function blank(value) {
  return value == null || String(value).trim() === '';
}

function quantity(value) {
  if (blank(value)) return null;
  const number = Number(value);
  if (!/^\d+$/.test(String(value).trim()) || !Number.isSafeInteger(number)) throw Error('Enter a whole count of 0 or more.');
  return number;
}

function cents(value, signed = false) {
  if (blank(value)) return null;
  const text = String(value).trim();
  const amount = Math.round(Number(text) * 100);
  if (!/^-?(?:\d+|\d*\.\d{1,2})$/.test(text) || !Number.isSafeInteger(amount) || (!signed && amount < 0)) {
    throw Error('Enter a dollar amount with up to two decimal places.');
  }
  return amount;
}

export function cashRoom(settings) {
  const available = cents(settings[balance], true);
  const reserve = cents(settings[floor]);
  return available === null || reserve === null ? null : available - reserve;
}

function product(units, unitCents) {
  if (unitCents === null) return null;
  const total = units * unitCents;
  if (!Number.isSafeInteger(total)) throw Error('Amount exceeds the supported range.');
  return total;
}

export function evaluatePar(row, settings = row) {
  const stock = quantity('on_hand_qty' in row ? row.on_hand_qty : row.quantity);
  const par = quantity('min_par_qty' in row ? row.min_par_qty : row.par);
  const base = { status: 'UNSET', orderQty: 0, costCents: null, affordable: null };
  if (stock === null || par === null) return base;
  const allocated = quantity(row.allocated_21d_qty) ?? 0;
  const unit = cents(row[price]);
  const net = stock - allocated;
  if (stock > par) {
    const status = net <= par ? 'WATCH' : 'HOLD';
    return { ...base, status, net, tiedCents: product(stock, unit), excessCents: product(Math.max(0, net - par), unit) };
  }
  // One unit above the threshold after committed use is the smallest non-alerting stock level.
  const orderQty = par - net + 1;
  if (!Number.isSafeInteger(orderQty)) throw Error('Order exceeds the supported range.');
  const costCents = product(orderQty, unit);
  const room = cashRoom(settings);
  const affordable = costCents === null || room === null ? null : costCents <= room;
  return { status: 'REORDER', orderQty, costCents, affordable, net };
}

function supplyKey(id, field) {
  return 'inventory_' + id + '_' + field;
}

function supply(row, settings) {
  const key = field => supplyKey(row.id, field);
  const parKey = key('min_par_qty');
  return {
    id: row.id, name: row.name.replace(/ · Par (?:unset|\d+)$/, ''), unit: row.unit,
    on_hand_qty: row.quantity ?? '',
    min_par_qty: Object.hasOwn(settings, parKey) ? settings[parKey] : row.par ?? '',
    allocated_21d_qty: settings[key('allocated_21d_qty')] ?? '',
    unit_cost_usd: settings[key(price)] ?? ''
  };
}

function orderTotal(items) {
  let sum = 0;
  for (const item of items) {
    if (item.costCents === null) return null;
    sum += item.costCents;
    if (!Number.isSafeInteger(sum)) throw Error('Shopping total exceeds the supported range.');
  }
  return sum;
}

export function parReport(snapshot) {
  const settings = Object.fromEntries(snapshot.App_Settings.map(row => [row.key, row.value]));
  const items = snapshot.Containers_Supplies.filter(row => !row.id.startsWith(prefix)).map(row => {
    const fields = supply(row, settings);
    return { ...fields, ...evaluatePar(fields, settings) };
  });
  const orders = items.filter(item => item.status === 'REORDER');
  const room = cashRoom(settings);
  const total = orderTotal(orders);
  const cash = { [balance]: settings[balance] ?? '', [floor]: settings[floor] ?? '' };
  return { cash, items, orders, room, total };
}

export function cashSummary({ room, total, orders }) {
  const headroom = 'Balance less floor · ' + money(room);
  if (!orders.length) return headroom + ' · No reorders';
  const summary = headroom + ' · List total ' + money(total);
  if (room === null || total === null) return summary + ' · Verify cash and prices before buying.';
  if (total > room) return summary + ' · Hold purchase. Short by ' + money(total - room) + '.';
  return summary + ' · ' + money(room - total) + ' above floor after purchase.';
}

export function shoppingList(report) {
  if (!report.orders.length) return '';
  const lines = report.orders.map(item => `${item.name} × ${item.orderQty} ${item.unit} · ${money(item.costCents)}`);
  return [...lines, cashSummary(report)].join('\n');
}

function findSupply(snapshot, id) {
  const row = snapshot.Containers_Supplies.find(item => item.id === id && !id.startsWith(prefix));
  if (!row) throw Error('Unknown supply.');
  return row;
}

export function saveField(id, field, input) {
  const value = blank(input) ? '' : String(input).trim();
  if (counts.includes(field)) quantity(value);
  else if ([price, balance, floor].includes(field)) cents(value, field === balance);
  else throw Error('Unknown inventory field.');
  if (!id && [balance, floor].includes(field)) return upsertRow('App_Settings', { key: field, value });
  const row = findSupply(getSnapshot(), id);
  if (field === 'on_hand_qty') {
    const stock = value === '' ? '' : Number(value);
    return upsertRow('Containers_Supplies', { ...row, quantity: stock });
  }
  if (![price, 'min_par_qty', 'allocated_21d_qty'].includes(field)) throw Error('Unknown supply field.');
  upsertRow('App_Settings', { key: supplyKey(id, field), value });
}

export function cropChoices(snapshot, greenhouse) {
  const zones = ['ZONE_1B', 'ZONE_2', 'ZONE_3A', 'GH_30X84'];
  return snapshot.Crop_Blocks.filter(row => row.zone_id !== 'DAD_EXCLUSION' && (greenhouse || zones.includes(row.zone_id)));
}

function crop(snapshot, id, greenhouse) {
  const row = cropChoices(snapshot, greenhouse).find(item => item.id === id);
  if (!row) throw Error('Choose a crop first.');
  return row;
}

export function harvestCounts(row, date = today()) {
  const data = harvest.exec(row.status);
  if (!data) return picking.map(() => 0);
  const values = data[2].split('/').map(Number);
  if (date !== data[1]) return [values[0], 0, values[2], 0, 0];
  return values;
}

export function savePicking(id, index, value) {
  const row = crop(getSnapshot(), id, false);
  const date = today();
  const values = harvestCounts(row, date);
  const count = quantity(value);
  if (!Number.isInteger(index) || !picking[index] || count === null) throw Error('Choose a counter and enter a count.');
  if (values[index] === count) return;
  values[index] = count;
  // The field map owns the trailing planting record. Preserve it and the original crop status.
  const original = (row.status ?? '').replace(harvest, '');
  const status = `Pick ${date} ${values.join('/')} · ${original}`;
  upsertRow('Crop_Blocks', { ...row, status });
}

function linerRows(snapshot, block) {
  const rows = snapshot.Containers_Supplies;
  return stageKeys.map((key, index) => {
    const id = prefix + block.id + '_' + key;
    const name = block.crop + ' · ' + block.id + ' · ' + pipeline[index];
    return rows.find(row => row.id === id) ?? { id, name, unit: 'liners', quantity: 0 };
  });
}

export function linerCounts(snapshot, id) {
  return linerRows(snapshot, crop(snapshot, id, true)).map(row => quantity(row.quantity) ?? 0);
}

function deduct(row, amount) {
  const available = quantity(row.quantity);
  if (available === null) throw Error('Set On Hand for ' + row.name.split(' · ')[0] + ' first.');
  if (available < amount) throw Error('Only ' + available + ' ' + row.unit + ' available.');
  return { ...row, quantity: available - amount };
}

export function moveLiners(id, destination, value) {
  const amount = quantity(value);
  if (!amount || !Number.isInteger(destination) || !pipeline[destination]) throw Error('Choose a stage and a positive count.');
  const snapshot = getSnapshot();
  const rows = linerRows(snapshot, crop(snapshot, id, true));
  const target = rows[destination];
  const updated = quantity((quantity(target.quantity) ?? 0) + amount);
  const changes = [{ ...target, quantity: updated }];
  if (destination > 0) changes.push(deduct(rows[destination - 1], amount));
  if (potIds[destination]) changes.push(deduct(findSupply(snapshot, potIds[destination]), amount));
  batchUpsert('Containers_Supplies', changes);
}
