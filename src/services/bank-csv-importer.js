import { householdRequest } from './household-banking-client.js';
import { autoMatch, cents, dueDate, enabled, paid, todayChicago, validDate } from '../engine/bill-auto-matcher.js';
import { projectLedger } from '../engine/cashflow-ledger-engine.js';

const tabs = {
  accounts: 'Household_Accounts', bills: 'Household_Bills', transfers: 'Household_Transfers',
  envelopes: 'Household_Envelopes', catchup: 'Household_Catchup', transactions: 'Household_Transactions'
};
const fields = {
  accounts: 'account_id label last4 owner linked_card monthly_fee min_safe_floor starting_balance base_monthly_payroll_in paydays_json live_balance available_balance balance_updated_at simplefin_account_id',
  bills: 'bill_id name category event_type due_day expected_amount tolerance_pct expected_account_last4 match_keywords autopay_method active paid_cycle_ym paid_status paid_by_last4 paid_amount paid_date matched_tx_id mismatch_note',
  transfers: 'transfer_id due_day from_last4 to_last4 amount label transfer_type completed_cycle_ym completed_tx_id',
  envelopes: 'envelope_id name account_last4 weekly_cap match_keywords active',
  catchup: 'queue_id due_date biller amount account_last4 status required_action paid_by_last4 paid_date matched_tx_id'
};
const groups = Object.keys(fields);
const envelopeType = 'WEEKLY_ENVELOPE';
const prefix = 'weekly_';
const check = (condition, message) => {
  if (!condition) throw Error(message);
};

function csvRows(text) {
  const rows = [];
  let quoted = false, field = '', row = [];
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (char === '"' && quoted && text[i + 1] === '"') {
      field += '"';
      i++;
    } else if (char === '"') quoted = !quoted;
    else if (!quoted && (char === ',' || char === '\n')) {
      row.push(field.trim());
      field = '';
      if (char === '\n') {
        rows.push(row);
        row = [];
      }
    } else field += char;
  }
  check(!quoted, 'Unclosed quote in CSV.');
  return rows.filter(line => line.some(Boolean));
}

function bankDate(raw) {
  const parts = /^(\d{1,2})[/-](\d{1,2})[/-](\d{2}|\d{4})$/.exec(raw);
  if (!parts) return raw;
  const year = parts[3].length === 2 ? '20' + parts[3] : parts[3];
  return [year, parts[1].padStart(2, '0'), parts[2].padStart(2, '0')].join('-');
}

function csvAmount(text) {
  const raw = text.replace(/[$,\s]/g, '').replace(/^\((.+)\)$/, '-$1');
  check(/^[+-]?(?:\d+|\d*\.\d{1,2})$/.test(raw), 'Check CSV amounts.');
  return cents(raw) / 100;
}

function bankAmount(get) {
  const amount = get('amount', 'transactionamount');
  if (amount) {
    const type = get('type', 'transactiontype', 'debitcredit', 'creditdebit', 'creditordebit');
    const value = csvAmount(amount);
    return /^(d|dr|debit|withdrawal)$/i.test(type) ? -Math.abs(value) : value;
  }
  const debit = get('debit', 'debitamount', 'withdrawal', 'withdrawals');
  const credit = get('credit', 'creditamount', 'deposit', 'deposits');
  const outgoing = debit && csvAmount(debit);
  const incoming = credit && csvAmount(credit);
  check((debit || credit) && !(outgoing && incoming), 'Check debit and credit columns.');
  return outgoing ? -Math.abs(outgoing) : Number(incoming);
}

async function csvId(key) {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(key)));
  return 'csv_' + Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('');
}

async function transaction(header, row, last4) {
  check(row.length === header.length, 'CSV columns do not line up.');
  const get = (...names) => row[header.findIndex(key => names.includes(key))] || '';
  const posted_date = bankDate(get('posteddate', 'postingdate', 'dateposted', 'postdate') || get('date', 'transactiondate'));
  const description = get('description', 'transactiondescription', 'memo', 'details') || get('payee');
  const amount = bankAmount(get);
  const reference = get('transactionid', 'reference', 'referencenumber', 'checknumber', 'check');
  const payee = get('payee', 'merchant');
  const pending = /pending/i.test(get('status', 'transactionstatus'));
  check(validDate(posted_date) && description && !/^\s*=/.test(description) && !/^\s*=/.test(payee), 'Check CSV date and description.');
  const tx_id = await csvId([last4, posted_date, amount, description.toLowerCase(), payee.toLowerCase(), reference]);
  return { tx_id, account_last4: last4, posted_date, amount, payee, description, pending, source: 'Arvest CSV', imported_at: new Date().toISOString() };
}

export async function parseArvestCsv(text, last4) {
  check(typeof last4 === 'string' && /^\d{4}$/.test(last4), 'Select an account.');
  const rows = csvRows(text.replace(/\r\n?/g, '\n') + '\n');
  const index = rows.findIndex(row => row.some(cell => /date/i.test(cell)) && row.some(cell => /amount|debit|withdrawal/i.test(cell)));
  check(index >= 0 && rows.length > index + 1, 'Include the CSV header and transactions.');
  const header = rows[index].map(cell => cell.toLowerCase().replace(/[^a-z]/g, ''));
  const parsed = await Promise.all(rows.slice(index + 1).map(row => transaction(header, row, last4)));
  return [...new Map(parsed.map(tx => [tx.tx_id, tx])).values()];
}

function encodeEnvelope(row) {
  return {
    bill_id: prefix + row.envelope_id, event_type: envelopeType, name: row.name,
    expected_account_last4: row.account_last4, expected_amount: row.weekly_cap,
    match_keywords: row.match_keywords ?? '', active: row.active ?? true
  };
}

function decodeEnvelope(row) {
  return {
    envelope_id: row.bill_id.slice(prefix.length), name: row.name, account_last4: row.expected_account_last4,
    weekly_cap: row.expected_amount, match_keywords: row.match_keywords, active: row.active
  };
}

function unpack(tables) {
  const plan = {};
  for (const [key, tab] of Object.entries(tabs)) {
    if (key === 'envelopes') continue;
    check(Array.isArray(tables?.[tab]), 'Incomplete vault snapshot.');
    plan[key] = tables[tab];
  }
  plan.envelopes = plan.bills.filter(row => row.event_type === envelopeType).map(decodeEnvelope);
  plan.bills = plan.bills.filter(row => row.event_type !== envelopeType);
  return plan;
}

export function exportPlan(plan) {
  return JSON.stringify(Object.fromEntries(groups.map(group => [tabs[group], plan[group]])), null, 2);
}

function planRow(row, group, seen) {
  const columns = fields[group].split(' ');
  const id = row?.[columns[0]];
  const limit = group === 'envelopes' ? 128 - prefix.length : 128;
  check(typeof id === 'string' && /^[\w-]+$/.test(id) && id.length <= limit && !seen.has(id), 'Check unique IDs in ' + tabs[group]);
  seen.add(id);
  if (group === 'bills') check(!id.startsWith(prefix) && row.event_type !== envelopeType, 'Reserved weekly envelope ID or event type.');
  if (Array.isArray(row.paydays_json)) row.paydays_json = JSON.stringify(row.paydays_json);
  if (Array.isArray(row.match_keywords)) row.match_keywords = row.match_keywords.join('|');
  for (const [field, value] of Object.entries(row)) {
    check(columns.includes(field), 'Unexpected field in ' + tabs[group]);
    const text = typeof value === 'string' && value.length <= 49000 && !/^\s*=/.test(value);
    check(text || Number.isFinite(value) || typeof value === 'boolean', 'Invalid cell in ' + tabs[group]);
    if (field.endsWith('_date') && value) check(validDate(value), 'Use YYYY-MM-DD dates.');
    if (field.endsWith('_ym') && value) check(validDate(value + '-01'), 'Use YYYY-MM cycles.');
  }
  return row;
}

function validateLinks(plan) {
  const suffixes = new Set(plan.accounts.map(a => a.last4));
  check(plan.accounts.length === 3 && suffixes.size === 3, 'Use three distinct checking accounts.');
  for (const last of suffixes) check(typeof last === 'string' && /^\d{4}$/.test(last), 'Use four-digit account suffixes as text.');
  for (const bill of plan.bills) {
    check(bill.name && suffixes.has(bill.expected_account_last4) && cents(bill.expected_amount) > 0, 'Check bill amount, name and account.');
    const tolerance = Number(bill.tolerance_pct ?? 0);
    check(Number.isFinite(tolerance) && tolerance >= 0, 'Check bill tolerance.');
    dueDate('2000-01', bill.due_day);
  }
  for (const row of plan.transfers) {
    check(row.from_last4 !== row.to_last4 && suffixes.has(row.from_last4) && suffixes.has(row.to_last4), 'Check transfer accounts.');
    dueDate('2000-01', row.due_day);
    check(cents(row.amount) > 0, 'Check transfer amount.');
  }
  for (const row of plan.catchup) {
    check(row.biller && validDate(row.due_date) && suffixes.has(row.account_last4) && cents(row.amount) > 0, 'Check catch-up entries.');
  }
  for (const row of plan.envelopes) check(row.name && suffixes.has(row.account_last4) && cents(row.weekly_cap) >= 0, 'Check weekly caps.');
  projectLedger(plan);
}

export function parsePlan(text) {
  const input = JSON.parse(text);
  check(input && Object.keys(input).every(tab => groups.some(group => tabs[group] === tab)), 'Unexpected plan table.');
  const plan = {};
  for (const group of groups) {
    const rows = input[tabs[group]] ?? [];
    check(Array.isArray(rows), 'Use an array for ' + tabs[group]);
    const seen = new Set();
    plan[group] = rows.map(row => planRow(row, group, seen));
  }
  validateLinks(plan);
  return plan;
}

async function write(group, rows, signal) {
  for (let start = 0; start < rows.length; start += 200) {
    signal.throwIfAborted();
    const batch = rows.slice(start, start + 200);
    const receipt = await householdRequest('household_batch_upsert', { tab: tabs[group], rows: batch });
    check(receipt.written === batch.length, 'Incomplete write. Refresh and retry.');
  }
}

async function savePlan(text, current, signal) {
  const plan = parsePlan(text);
  const existing = new Map(current.accounts.map(a => [a.account_id, a.last4]));
  for (const account of plan.accounts) {
    const last = existing.get(account.account_id);
    check(!last || account.last4 === last, 'Keep the original account IDs and suffixes.');
    if (last) {
      delete account.available_balance;
      delete account.live_balance;
      delete account.balance_updated_at;
    }
  }
  check([...existing.keys()].every(id => plan.accounts.some(row => row.account_id === id)), 'Use the existing account IDs.');
  for (const group of ['bills', 'transfers', 'catchup']) preservePayments(group, plan, current);
  plan.bills.push(...plan.envelopes.map(encodeEnvelope));
  for (const group of ['accounts', 'bills', 'transfers', 'catchup']) await write(group, plan[group], signal);
}

function preservePayments(group, plan, current) {
  const key = fields[group].split(' ')[0];
  const existing = new Map(current[group].map(row => [row[key], row]));
  for (const row of plan[group]) {
    const prior = existing.get(row[key]);
    if (!prior || !(prior.paid_status || prior.completed_cycle_ym || paid(prior))) continue;
    for (const field of Object.keys(row)) {
      if (/^(paid_|completed_|matched_tx_id|mismatch_note|status)/.test(field)) delete row[field];
    }
  }
}

async function saveCsv({ text, last4 }, current, signal) {
  check(current.accounts.some(a => a.last4 === last4), 'Unknown checking account.');
  const entries = await parseArvestCsv(text, last4);
  const known = new Map(current.transactions.map(tx => [tx.tx_id, tx]));
  const fresh = entries.filter(tx => !known.has(tx.tx_id) || (/^(true|1)$/i.test(known.get(tx.tx_id).pending) && !tx.pending));
  await write('transactions', fresh, signal);
  return fresh.length + ' CSV transactions imported.';
}

async function snapshot(signal, vaultPin) {
  signal.throwIfAborted();
  const result = await householdRequest('household_bootstrap', { vaultPin });
  signal.throwIfAborted();
  return unpack(result.tables);
}

async function matchPlan(plan, cycle, signal) {
  const changes = autoMatch(plan, cycle);
  const count = Object.values(changes).reduce((sum, rows) => sum + rows.length, 0);
  if (!count) return plan;
  for (const [group, rows] of Object.entries(changes)) await write(group, rows, signal);
  return snapshot(signal);
}

async function markPaid(input, current, signal) {
  const group = input.group;
  check(['bills', 'catchup', 'transfers'].includes(group), 'Invalid payment.');
  const key = fields[group].split(' ')[0];
  const row = current[group].find(item => item[key] === input.id);
  const date = todayChicago();
  const cycle = date.slice(0, 7);
  check(row && enabled(row) && !paid(row, cycle), 'Payment changed. Refresh the vault.');
  const receipt = { [key]: input.id, paid_date: date, paid_by_last4: input.last4, matched_tx_id: '' };
  if (group === 'transfers') return write(group, [{ transfer_id: input.id, completed_cycle_ym: cycle, completed_tx_id: '' }], signal);
  check(current.accounts.some(a => a.last4 === input.last4), 'Select the paying account.');
  if (group === 'catchup') receipt.status = 'MANUAL_PAID';
  else Object.assign(receipt, { paid_cycle_ym: cycle, paid_status: 'MANUAL_PAID', paid_amount: row.expected_amount, mismatch_note: '' });
  await write(group, [receipt], signal);
}

async function mutate(action, input, signal) {
  signal.throwIfAborted();
  if (action === 'connect') {
    await householdRequest('household_connect_simplefin', { setupToken: input.token.trim() });
    return 'Bridge connected. Sync to read balances.';
  }
  if (action === 'sync') {
    const result = await householdRequest('household_sync_banks');
    return result.accounts + ' accounts synced · ' + result.imported + ' new transactions.';
  }
  if (action === 'rotate') {
    check(input.next === input.confirmation, 'The new PINs differ.');
    await householdRequest('household_set_pin', { vaultPin: input.current, newVaultPin: input.next });
    return 'Vault PIN changed.';
  }
  const current = await snapshot(signal);
  if (action === 'csv') return saveCsv(input, current, signal);
  if (action === 'plan') await savePlan(input.text, current, signal);
  else if (action === 'paid') await markPaid(input, current, signal);
  else throw Error('Unknown vault command.');
  return 'Saved to the private spreadsheet.';
}

export async function vaultCommand(action, input, signal) {
  const reading = ['unlock', 'refresh'].includes(action);
  const message = reading ? '' : await mutate(action, input, signal);
  const current = await snapshot(signal, input.pin);
  const start = todayChicago();
  const cycle = start.slice(0, 7);
  const plan = await matchPlan(current, cycle, signal);
  signal.throwIfAborted();
  const { connected } = await householdRequest('household_status');
  return { plan, connected, cycle, ledger: projectLedger(plan, start), message };
}
