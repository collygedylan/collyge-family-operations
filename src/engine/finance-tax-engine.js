import { batchUpsert, getSnapshot, upsertRow } from '../core/cfo-data-client.js';

export const farm = 'FARM_SCHEDULE_F';
export const shop = 'WOOD_SHOP_COGS';
export const personal = 'PERSONAL_HOMESTEAD';
export const tracks = { [farm]: 'Farm · Schedule F', [shop]: 'Wood shop · COGS', [personal]: 'Personal homestead' };
export const projects = ['64×32 wood-wall pool pit', '42×16 hangout / office', 'Waterfall', 'House paint', 'Other personal'];
export const lines = {
  10: 'Car and truck', 11: 'Chemicals', 12: 'Conservation', 13: 'Custom machine work',
  14: 'Depreciation / Section 179', 15: 'Employee benefits', 16: 'Feed', 17: 'Fertilizer and lime',
  18: 'Freight', 19: 'Fuel and oil', 20: 'Insurance', '21a': 'Mortgage interest',
  '21b': 'Vehicle loan interest', '21c': 'Other interest', 22: 'Hired labor', 23: 'Pension plans',
  '24a': 'Equipment leases', '24b': 'Other rent', 25: 'Repairs', 26: 'Seeds and plants',
  27: 'Storage', 28: 'Supplies', 29: 'Taxes', 30: 'Utilities'
};
export const workTypes = ['Farm', 'Shop', 'Irrigation', 'Mowing', 'Brush-clearing', 'Personal homestead'];
export const cashFields = {
  operating_balance_usd: 'Operating Cash Balance',
  minimum_cash_floor_usd: 'Minimum Cash Floor',
  biweekly_bootstrap_usd: 'Biweekly Bootstrap Set-Aside'
};
const calendar = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Chicago' });
const currency = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
const privateTerms = /personal|homestead|\bpool\b|pool[_-]|hangout|water[\s_-]*fall|house.*paint|paint.*house|64\s*[x×]\s*32|42\s*[x×]\s*16/i;

export function today() {
  return calendar.format(new Date());
}

export function money(cents) {
  return cents == null ? 'Unset' : currency.format(cents / 100);
}

function validDate(date) {
  if (!/^\d{4}-\d\d-\d\d$/.test(date)) return false;
  const time = Date.parse(date);
  return Number.isFinite(time) && new Date(time).toISOString().startsWith(date);
}

function cents(value, signed = false) {
  const text = String(value ?? '').trim();
  if (!text) return null;
  const n = Math.round(Number(text) * 100);
  if (!/^-?(?:\d+|\d*\.\d{1,2})$/.test(text) || !Number.isSafeInteger(n) || (!signed && n < 0)) {
    throw Error('Check the dollar amount. Use at most two decimal places.');
  }
  return n;
}

function decode(value) {
  if (!String(value ?? '').startsWith('{')) return null;
  try {
    return JSON.parse(value);
  } catch {
    return null; // Malformed or legacy records have no verified tax classification.
  }
}

export function cashGuard(settings) {
  const values = Object.fromEntries(settings.map(row => [row.key, row.value]));
  const balance = cents(values.operating_balance_usd, true);
  const floor = cents(values.minimum_cash_floor_usd);
  const room = balance === null || floor === null ? null : balance - floor;
  const phases = settings.filter(row => row.key.startsWith('funding_phase_')).map(row => {
    const phase = decode(row.value);
    if (!phase) throw Error('Unreadable funding phase.');
    return { ...phase, key: row.key };
  });
  return { values, phases, room, buffer: room === null ? null : Math.max(0, room) };
}

export function saveCash(input) {
  const edits = Object.keys(cashFields).map(key => {
    const amount = cents(input[key], key === 'operating_balance_usd');
    return { key, value: amount === null ? '' : (amount / 100).toFixed(2) };
  });
  batchUpsert('App_Settings', edits);
}

export function savePhase({ key, name, goal, funded }) {
  const phase = { name: name.trim(), goal: cents(goal), funded: cents(funded) };
  if (!phase.name || !phase.goal || phase.funded === null) throw Error('Enter a name, positive goal and funding amount.');
  if (key && !key.startsWith('funding_phase_')) throw Error('Invalid phase.');
  upsertRow('App_Settings', { key: key || 'funding_phase_' + crypto.randomUUID(), value: JSON.stringify(phase) });
}

export function farmWork(category) {
  return workTypes.includes(category) && !['Shop', 'Personal homestead'].includes(category);
}

export function laborEntries(snapshot) {
  return snapshot.Labor_Logs.map(row => {
    const info = decode(row.notes);
    if (info?.kind !== 'labor-v1' || !workTypes.includes(info.category)) return null;
    return { ...row, category: info.category, paid: info.paid === true && farmWork(info.category), started: info.started };
  }).filter(Boolean);
}

function workerData(username) {
  const snapshot = getSnapshot();
  if (!snapshot?.Family_Users.some(member => member.username === username)) throw Error('Choose a family member.');
  return laborEntries(snapshot).find(row => row.username === username && row.started);
}

function laborRow(input, hours, started) {
  const { username, category, paid } = input;
  const date = started ? today() : input.date;
  if (!validDate(date) || !workTypes.includes(category)) throw Error('Choose a date and job.');
  if (paid && !farmWork(category)) throw Error('Line 22 applies to farm work only.');
  const notes = JSON.stringify({ kind: 'labor-v1', category, paid: Boolean(paid), started });
  return { id: crypto.randomUUID(), username, date, notes, hours };
}

export function logHours(input) {
  workerData(input.username);
  const hours = Number(input.hours);
  if (!(hours > 0 && hours <= 24 && Number.isInteger(hours * 4))) throw Error('Use quarter hours up to 24.');
  upsertRow('Labor_Logs', laborRow(input, hours, null));
}

export function toggleTimer(input) {
  const running = workerData(input.username);
  const now = Date.now();
  if (!running) {
    upsertRow('Labor_Logs', laborRow(input, 0, now));
    return;
  }
  if (now < running.started) throw Error('Check the device clock before stopping.');
  const { id, username, date, notes } = running;
  const hours = Number(((now - running.started) / 3600000).toFixed(6));
  const finished = { ...decode(notes), started: null, startTime: running.started, stopTime: now };
  upsertRow('Labor_Logs', { id, username, date, hours, notes: JSON.stringify(finished) });
}

// Rates are date-specific. Require an explicit IRS rate for years outside this table.
export function businessRate(date) {
  if (date.startsWith('2025-')) return 70;
  if (!date.startsWith('2026-')) return '';
  return date < '2026-07-01' ? 72.5 : 76;
}

function trip(input) {
  const miles = Number(input.miles);
  const rate = Number(input.rate);
  const amount = Math.round(miles * rate);
  if (!(miles > 0 && rate > 0 && Number.isSafeInteger(amount) && amount > 0)) throw Error('Check miles and the IRS rate in cents.');
  return { miles, rate, amount };
}

function quarantine(row, data) {
  if (row.category !== data.bucket || ![farm, shop].includes(data.bucket)) return true;
  if (data.project || privateTerms.test(JSON.stringify([row, data]))) return true;
  if (data.bucket === farm) return !Object.hasOwn(lines, data.line);
  return Boolean(data.line || data.miles || data.review);
}

export function prepareExpense(input) {
  const { date, bucket } = input;
  const detail = String(input.detail ?? '').trim();
  if (!validDate(date) || !detail || !Object.hasOwn(tracks, bucket)) throw Error('Enter a date, track and description.');
  const line = bucket === farm ? String(input.line) : '';
  const mileage = line === '10' && input.mileage;
  const charge = mileage ? trip(input) : { amount: cents(input.amount) };
  if (!charge.amount) throw Error('Enter a positive expense.');
  const project = input.project ?? '';
  if (bucket === personal && !projects.includes(project)) throw Error('Choose a personal project.');
  const review = Boolean(bucket === farm && !mileage && input.review);
  const data = { kind: 'expense-v1', bucket, detail, project, line, review, ...charge };
  const row = { id: crypto.randomUUID(), date, category: bucket, amount: charge.amount / 100 };
  if (bucket !== personal && quarantine(row, data)) throw Error('Check the farm line or move personal costs to Personal homestead.');
  return { row, data };
}

export function saveExpense({ row, data }, receipt) {
  if (receipt && (receipt.bucket !== row.category || receipt.date !== row.date)) throw Error('Receipt track or date changed.');
  const receipt_drive_file_id = receipt?.receipt_drive_file_id ?? '';
  const receipt_drive_url = receipt?.receipt_drive_url ?? '';
  const description = JSON.stringify({ ...data, receipt_drive_file_id, receipt_drive_url });
  upsertRow('Finance_Ledger', { ...row, description, photo_url: receipt_drive_url });
}

function expense(row) {
  const data = decode(row.description);
  if (!validDate(row.date) || data?.kind !== 'expense-v1' || !data.detail) return null;
  if (!Number.isSafeInteger(data.amount) || data.amount <= 0 || data.amount / 100 !== Number(row.amount)) return null;
  const id = data.receipt_drive_file_id;
  const url = id ? 'https://drive.google.com/file/d/' + id + '/view' : '';
  if (id && !/^[\w-]+$/.test(id)) return null;
  if (url !== data.receipt_drive_url || url !== (row.photo_url ?? '')) return null;
  return { ...data, date: row.date, eligible: !quarantine(row, data) };
}

export function reviewNote(entry) {
  if (!entry.review) return '';
  return entry.amount <= 250000 ? 'De minimis candidate · CPA review' : 'Over $2,500 · CPA review';
}

export function taxReport(snapshot, year) {
  const inYear = row => typeof row.date === 'string' && row.date.slice(0, 4) === String(year);
  const raw = snapshot.Finance_Ledger.filter(inYear);
  const records = raw.map(expense).filter(Boolean);
  const privateLinks = new Set(snapshot.Finance_Ledger
    .filter(row => row.photo_url && privateTerms.test(JSON.stringify(row))).map(row => row.photo_url));
  const business = records.filter(entry => entry.eligible && !privateLinks.has(entry.receipt_drive_url));
  const household = records.filter(entry => entry.bucket === personal);
  const total = bucket => business.filter(entry => entry.bucket === bucket).reduce((sum, entry) => sum + entry.amount, 0);
  const wages = laborEntries(snapshot).filter(entry => inYear(entry) && validDate(entry.date)
    && entry.paid && !entry.started && Number(entry.hours) > 0 && !privateTerms.test(JSON.stringify(entry)));
  return {
    business, household, wages, farmCents: total(farm), shopCents: total(shop),
    excluded: raw.length - business.length - household.length
  };
}

function csvCell(value) {
  const text = String(value ?? '');
  const safe = /^[\s\u0000-\u001f]*[=+@-]/.test(text) ? "'" + text : text;
  return '"' + safe.replaceAll('"', '""') + '"';
}

export function cpaCsv(snapshot, year) {
  const { business, wages } = taxReport(snapshot, year);
  const rows = [['Date', 'Track', 'Line', 'Description', 'USD', 'Miles', 'Cents per mile', 'Review',
    'Receipt file ID', 'Drive receipt', 'Worker', 'Paid hours (support only)']];
  for (const entry of business) {
    rows.push([entry.date, entry.bucket, entry.line, entry.detail, (entry.amount / 100).toFixed(2),
      entry.miles, entry.rate, reviewNote(entry), entry.receipt_drive_file_id, entry.receipt_drive_url, '', '']);
  }
  for (const row of wages) {
    rows.push([row.date, farm, '22', row.category + ' labor support', '', '', '', '', '', '', row.username, row.hours]);
  }
  return rows.map(row => row.map(csvCell).join(',')).join('\r\n');
}
