const dayMs = 86400000;
const paidStates = new Set(['MANUAL_PAID', 'AUTO_MATCHED', 'PAID', 'DONE', 'COMPLETED']);
const ignore = new Set(['the', 'inc', 'llc', 'and', 'bill', 'payment', 'online', 'autopay', 'ach', 'debit', 'card', 'monthly']);
const normalize = text => String(text ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

export function todayChicago() {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Chicago' }).format(new Date());
}

export function dateAt(date, days) {
  return new Date(Date.parse(date) + days * dayMs).toISOString().slice(0, 10);
}

export function validDate(date) {
  return /^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isFinite(Date.parse(date)) && dateAt(date, 0) === date;
}

export function dueDate(cycle, day) {
  const [year, month] = cycle.split('-').map(Number);
  if (!validDate(cycle + '-01') || !Number.isInteger(+day) || +day < 1 || +day > 31) throw Error('invalid_due_day');
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return cycle + '-' + String(Math.min(+day, last)).padStart(2, '0');
}

export function cents(value) {
  if (!['string', 'number'].includes(typeof value) || String(value).trim() === '') throw Error('invalid_amount');
  const number = Number(value);
  if (!Number.isFinite(number) || !Number.isSafeInteger(Math.round(number * 100))) throw Error('invalid_amount');
  return Math.round(number * 100);
}

export function enabled(row) {
  return !/^(false|0|no|inactive)$/i.test(String(row.active));
}

export function paid(row, cycle, activeCycle = cycle) {
  if (row.queue_id) return paidStates.has(row.status);
  if (row.transfer_id) return row.completed_cycle_ym === cycle;
  const recorded = row.paid_cycle_ym || row.paid_date?.slice(0, 7) || activeCycle;
  return paidStates.has(row.paid_status) && recorded === cycle;
}

export function postedDebit(tx) {
  return tx.tx_id && !/^(true|1|yes)$/i.test(tx.pending) && validDate(tx.posted_date) && cents(tx.amount) < 0;
}

function phrases(row) {
  const raw = row.match_keywords || '';
  const keywords = Array.isArray(raw) ? raw : String(raw).split(/[,;|\n]+/);
  const name = normalize(row.name || row.biller || row.label);
  const tokens = name.split(' ').filter(word => word.length >= 3 && !ignore.has(word));
  return { keywords: keywords.map(normalize).filter(Boolean), tokens, name };
}

function affinity({ keywords, tokens, name }, text) {
  if (keywords.some(key => text.includes(key))) return 4;
  if (name && text.includes(' ' + name + ' ')) return 3;
  const hits = tokens.filter(word => text.includes(' ' + word + ' '));
  return hits.length && (hits.length === tokens.length || hits.some(word => word.length >= 5)) ? 2 : 0;
}

function candidates(plan, cycle) {
  const bills = plan.bills.filter(enabled).map(row => ({ row, group: 'bills', amount: row.expected_amount }));
  const transfers = plan.transfers.map(row => ({ row, group: 'transfers', amount: row.amount }));
  const catchup = plan.catchup.filter(row => row.due_date.startsWith(cycle)).map(row => ({ row, group: 'catchup', amount: row.amount }));
  return [...catchup, ...bills, ...transfers].filter(({ row }) => !paid(row, cycle)).map(item => ({
    ...item, terms: phrases(item.row), target: cents(item.amount),
    due: item.row.due_date || dueDate(cycle, item.row.due_day)
  }));
}

function score(item, tx) {
  const { row, due, target, terms } = item;
  const distance = Math.abs(Date.parse(tx.posted_date) - Date.parse(due)) / dayMs;
  const diff = Math.abs(-cents(tx.amount) - target);
  const tolerance = row.tolerance_pct === '' ? 0 : Number(row.tolerance_pct ?? 0);
  if (distance > 8 || target <= 0 || !(diff <= Math.round(target * tolerance / 100))) return 0;
  if (row.transfer_id && row.from_last4 !== tx.account_last4) return 0;
  const text = ' ' + normalize([tx.payee, tx.description].join(' ')) + ' ';
  let quality = affinity(terms, text);
  if (!quality && row.transfer_id && /transfer|xfer/.test(text) && text.includes(row.to_last4)) quality = 2;
  if (!quality) return 0;
  const preferred = (row.expected_account_last4 || row.account_last4) === tx.account_last4;
  return quality * 100 + Number(preferred) * 10 - distance - diff / target;
}

function payment(item, tx, cycle) {
  const { row, target } = item;
  if (row.transfer_id) return { transfer_id: row.transfer_id, completed_cycle_ym: cycle, completed_tx_id: tx.tx_id };
  const receipt = { paid_date: tx.posted_date, paid_by_last4: tx.account_last4, matched_tx_id: tx.tx_id };
  if (row.queue_id) return { queue_id: row.queue_id, status: 'AUTO_MATCHED', ...receipt };
  const notes = [];
  if (row.expected_account_last4 && row.expected_account_last4 !== tx.account_last4) {
    notes.push('Wrong account · expected •' + row.expected_account_last4 + ', paid by •' + tx.account_last4);
  }
  const amount = -cents(tx.amount);
  if (amount - target > 500) notes.push('$' + ((amount - target) / 100).toFixed(2) + ' over expected');
  return { bill_id: row.bill_id, paid_cycle_ym: cycle, paid_status: 'AUTO_MATCHED',
    paid_amount: amount / 100, mismatch_note: notes.join(' · '), ...receipt };
}

function rank(items, transactions) {
  const pairs = [];
  for (const item of items) {
    for (const tx of transactions) {
      const points = score(item, tx);
      if (points > 0) pairs.push({ tx, item, points });
    }
  }
  return pairs.sort((a, b) => b.points - a.points || a.tx.tx_id.localeCompare(b.tx.tx_id));
}

function assignBuckets(envelopes, available, used, cycle) {
  const buckets = envelopes.filter(enabled).map(row => ({ row, terms: phrases(row) }));
  const patches = [];
  const earliest = dateAt(cycle + '-01', -6);
  for (const tx of available) {
    if (used.has(tx.tx_id) || tx.posted_date < earliest || tx.posted_date.slice(0, 7) > cycle) continue;
    const text = ' ' + normalize([tx.payee, tx.description].join(' ')) + ' ';
    const bucket = buckets.find(({ row, terms }) => row.account_last4 === tx.account_last4 && affinity(terms, text));
    if (bucket) patches.push({ tx_id: tx.tx_id, envelope_bucket: bucket.row.envelope_id });
  }
  return patches;
}

// Return only schema-safe changes. Reserve receipts from earlier cycles before considering new pairs.
export function autoMatch({ bills = [], transactions = [], transfers = [], envelopes = [], catchup = [] }, cycle) {
  const used = new Set();
  const unique = new Map(transactions.map(tx => [tx.tx_id, tx]));
  const changes = { bills: [], transfers: [], catchup: [], transactions: [] };
  for (const row of [...bills, ...catchup, ...transfers]) {
    const id = row.matched_tx_id || row.completed_tx_id;
    if (!id || used.has(id)) continue;
    used.add(id);
    // Complete a missing transaction link if the previous batch stopped after the payment receipt.
    if (unique.has(id) && !unique.get(id).matched_bill_id) {
      changes.transactions.push({ tx_id: id, matched_bill_id: row.bill_id || row.queue_id || row.transfer_id });
    }
  }
  const available = [...unique.values()].filter(tx =>
    postedDebit(tx) && !used.has(tx.tx_id) && !tx.matched_bill_id && !tx.envelope_bucket);
  const items = candidates({ bills, transfers, catchup }, cycle);
  const taken = new Set();
  for (const { item, tx } of rank(items, available)) {
    if (taken.has(item) || used.has(tx.tx_id)) continue;
    changes[item.group].push(payment(item, tx, cycle));
    changes.transactions.push({ tx_id: tx.tx_id, matched_bill_id: item.row.bill_id || item.row.queue_id || item.row.transfer_id });
    taken.add(item);
    used.add(tx.tx_id);
  }
  changes.transactions.push(...assignBuckets(envelopes, available, used, cycle));
  return changes;
}
