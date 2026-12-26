import { cents, dateAt, dueDate, enabled, paid, postedDebit, todayChicago, validDate } from './bill-auto-matcher.js';

const present = value => value !== '' && value != null;
const dollars = amount => amount / 100;

function requireAmount(value) {
  if (!present(value) || cents(value) < 0) throw Error('invalid_amount');
  return cents(value);
}

export function openingBalance(account) {
  const { available_balance, live_balance, starting_balance } = account;
  const balances = [live_balance, available_balance].filter(present).map(cents);
  if (balances.length) return dollars(Math.min(...balances));
  if (!present(starting_balance)) throw Error('missing_balance');
  return dollars(cents(starting_balance));
}

export function paydays(account) {
  const raw = account.paydays_json || [];
  const days = typeof raw === 'string' ? JSON.parse(raw) : raw;
  if (!Array.isArray(days)) throw Error('invalid_paydays');
  const base = requireAmount(account.base_monthly_payroll_in || 0);
  return days.map((value, index) => {
    if (value == null) throw Error('invalid_paydays');
    const entry = typeof value === 'object' ? value : { day: value, date: validDate(value) ? value : null };
    const split = Math.floor(base / days.length) + Number(index < base % days.length);
    const amount = present(entry.amount) ? requireAmount(entry.amount) : split;
    if (entry.date && !validDate(entry.date)) throw Error('invalid_paydays');
    return { date: entry.date, day: entry.day, amount };
  });
}

function monday(date) {
  return dateAt(date, -((new Date(date).getUTCDay() + 6) % 7));
}

function envelopeSummary(plan, start) {
  const debits = plan.transactions.filter(tx =>
    postedDebit(tx) && tx.posted_date >= monday(start) && tx.posted_date <= start);
  return plan.envelopes.filter(enabled).map(row => {
    const matches = debits.filter(tx => tx.envelope_bucket === row.envelope_id && tx.account_last4 === row.account_last4);
    const spent = matches.reduce((sum, tx) => sum - cents(tx.amount), 0);
    const cap = requireAmount(row.weekly_cap);
    return { ...row, spent: dollars(spent), remaining: dollars(cap - spent) };
  });
}

function book(calendar, date, last4, amount, label, priority) {
  if (calendar.has(date) && amount) calendar.get(date).push({ last4, amount, label, priority });
}

function addPaydays(calendar, account, cycles, start) {
  const entries = paydays(account);
  for (const entry of entries) {
    const dates = entry.date ? [entry.date] : cycles.map(cycle => dueDate(cycle, entry.day));
    for (const date of dates) {
      if (date === start && present(account.live_balance)) continue;
      book(calendar, date, account.last4, entry.amount, 'Payday', 1);
    }
  }
}

function addTransfers(calendar, rows, cycle, start) {
  for (const row of rows) {
    if (paid(row, cycle)) continue;
    const due = dueDate(cycle, row.due_day);
    const date = due < start ? start : due;
    const amount = requireAmount(row.amount);
    const label = 'Pre-8:30 AM · ' + (row.label || 'Transfer');
    book(calendar, date, row.from_last4, -amount, label + ' → •' + row.to_last4, 0);
    book(calendar, date, row.to_last4, amount, label + ' from •' + row.from_last4, 0);
  }
}

function addBills(calendar, bills, cycle, start) {
  for (const row of bills) {
    if (!enabled(row) || paid(row, cycle, start.slice(0, 7))) continue;
    const due = dueDate(cycle, row.due_day);
    const date = due < start ? start : due;
    const label = due < start ? 'Overdue · ' + row.name : row.name;
    book(calendar, date, row.expected_account_last4, -requireAmount(row.expected_amount), label, 2);
  }
}

function schedule(plan, start, envelopes) {
  const dates = Array.from({ length: 31 }, (_, index) => dateAt(start, index));
  const calendar = new Map(dates.map(date => [date, []]));
  const cycles = [...new Set(dates.map(date => date.slice(0, 7)))];
  for (const cycle of cycles) {
    addTransfers(calendar, plan.transfers, cycle, start);
    addBills(calendar, plan.bills, cycle, start);
  }
  for (const account of plan.accounts) addPaydays(calendar, account, cycles, start);
  for (const row of plan.catchup) {
    if (paid(row)) continue;
    const date = row.due_date < start ? start : row.due_date;
    book(calendar, date, row.account_last4, -requireAmount(row.amount), 'Catch-up · ' + row.biller, 2);
  }
  for (const row of envelopes) {
    for (const date of dates) {
      if (date !== start && monday(date) !== date) continue;
      const reserve = date === start ? Math.max(0, cents(row.remaining)) : cents(row.weekly_cap);
      book(calendar, date, row.account_last4, -reserve, 'Weekly reserve · ' + row.name, 3);
    }
  }
  return calendar;
}

function balancesFor(account, calendar) {
  const floor = requireAmount(account.min_safe_floor || 0);
  let balance = cents(openingBalance(account));
  let minimum = balance;
  const days = [];
  for (const [date, events] of calendar) {
    const entries = events.filter(event => event.last4 === account.last4).sort((a, b) => a.priority - b.priority);
    let low = balance;
    const movements = [];
    for (const event of entries) {
      balance += event.amount;
      low = Math.min(low, balance);
      movements.push({ label: event.label, amount: dollars(event.amount) });
    }
    minimum = Math.min(minimum, low);
    days.push({ date, balance: dollars(balance), low: dollars(low), below: low < floor, movements });
  }
  return {
    ...account, days, min31DayBalance: dollars(minimum), endingBalance: dollars(balance),
    availableToSpend: dollars(Math.max(0, minimum - floor)), shortfall: dollars(Math.max(0, floor - minimum)),
    status: minimum < floor ? '⚠️ BELOW FLOOR' : 'SAFE', firstRisk: days.find(day => day.below)?.date
  };
}

export function projectLedger({ accounts, bills = [], transfers = [], envelopes = [], catchup = [], transactions = [] }, start = todayChicago()) {
  if (!validDate(start)) throw Error('invalid_date');
  const plan = { accounts, bills, transfers, envelopes, catchup, transactions };
  const weekly = envelopeSummary(plan, start);
  const calendar = schedule(plan, start, weekly);
  const ids = new Set(accounts.map(account => account.last4));
  for (const events of calendar.values()) {
    if (events.some(entry => !ids.has(entry.last4))) throw Error('unknown_account');
  }
  return { accounts: accounts.map(row => balancesFor(row, calendar)), envelopes: weekly };
}
