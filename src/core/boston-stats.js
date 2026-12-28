// @ts-check
import { central, month, shift } from './boston-dates.js';
import { missed } from './boston-events.js';
/** @import {Tracker, Message, Order, Day, Expense, Incident} from './boston-contracts.ts' */

/** @param {string} label @param {string} today */
export function period(label, today) {
  if (label === 'YTD') return today.slice(0, 4) + '-01-01';
  if (label === 'Last 5 Months') return shift(month(today, -5), 1);
  return shift(today, -29);
}

/** @param {Order[]} orders @param {string} end */
export function baseline(orders, end) {
  const current = orders.filter(row => row.status === 'ACTIVE' && (!row.effective_date || row.effective_date <= end)
    && (!row.end_date || row.end_date >= end)).sort((a, b) =>
    (b.effective_date ?? '').localeCompare(a.effective_date ?? '') || b.created_at.localeCompare(a.created_at));
  const decree = current.find(row => ['DIVORCE_DECREE', 'MODIFICATION_FILING'].includes(row.doc_type));
  const support = current.find(row => row.doc_type === 'CHILD_SUPPORT_ORDER');
  return {
    pct: decree?.terms_json.ordered_father_overnight_pct ?? null,
    split: decree?.terms_json.mother_medical_school_split_pct ?? 0,
    support: (support ?? decree)?.terms_json.ordered_monthly_support ?? 600
  };
}

/** @param {Message} item */
export const dateOf = item => central(item.event_timestamp).slice(0, 10);

/** @param {Message[]} messages */
export function byDay(messages) {
  /** @type {Map<string, Message[]>} */
  const days = new Map();
  for (const item of messages) {
    const day = dateOf(item);
    if (!days.has(day)) days.set(day, []);
    days.get(day)?.push(item);
  }
  return days;
}

/** @param {Day} day @param {Message[]} messages */
export function noCall(day, messages) {
  if (day.overnight_with === 'OTHER') return '';
  const us = day.overnight_with === 'US';
  const pair = us ? 'CHILD_MOTHER' : 'FATHER_CHILD';
  if (messages.some(item => item.comm_type === 'CALL' && item.pair === pair)) return '';
  return us ? 'No Mom Call' : 'No Dad Call';
}

/** @param {number[]} values */
const sum = values => values.reduce((a, b) => a + b, 0);
/** @param {number[]} values */
const average = values => values.length ? sum(values) / values.length : null;
/** @param {number[]} values */
function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return average(sorted.slice(Math.max(0, middle - 1 + sorted.length % 2), middle + 1));
}

/** @param {Message[]} messages */
function delays(messages) {
  return messages.flatMap(row => row.response_delay_minutes == null ? [] : [row.response_delay_minutes]);
}

/** @param {Message[]} items @param {string} from @param {string} to */
function contact(items, from, to) {
  const rows = items.filter(row => row.initiator === from && row.recipient === to);
  const calls = rows.filter(row => row.comm_type === 'CALL');
  const misses = calls.filter(missed);
  const texts = rows.filter(row => row.comm_type === 'TEXT');
  const seconds = calls.map(row => row.duration_seconds);
  const callbacks = delays(misses);
  return {
    from, to, calls: calls.length, answered: calls.length - misses.length, missed: misses.length,
    seconds: sum(seconds), avgSeconds: average(seconds), avgCallback: average(callbacks), medianCallback: median(callbacks),
    unreturned: misses.filter(row => row.was_returned === false).length, texts: texts.length,
    reply: average(delays(texts)), unansweredTexts: texts.filter(row => row.was_returned === false).length
  };
}

/** @param {Day[]} days @param {Map<string,Message[]>} index @param {string} location */
function home(days, index, location) {
  const selected = days.filter(row => row.overnight_with === location);
  const silent = selected.filter(day => noCall(day, index.get(day.log_date) ?? []));
  const rows = selected.flatMap(day => index.get(day.log_date) ?? []);
  const people = location === 'US' ? ['MOTHER'] : ['FATHER', 'STEPMOTHER'];
  const stats = people.flatMap(person => [contact(rows, person, 'CHILD'), contact(rows, 'CHILD', person)]);
  return { total: selected.length, silent: silent.length, stats };
}

/** @param {Expense[]} expenses */
function money(expenses) {
  const totals = new Map();
  let balance = 0;
  let direct = 0;
  for (const item of expenses) {
    const cents = Math.round(item.amount * 100);
    totals.set(item.category, (totals.get(item.category) ?? 0) + cents);
    if (['CHILD_SUPPORT_PAID', 'LEGAL_DEFENSE'].includes(item.category)) continue;
    direct += cents;
    if (!item.is_shared_decree_expense) continue;
    balance += Math.round(cents * item.mother_owed_pct / 100) - Math.round(item.mother_reimbursed_amount * 100);
  }
  return { direct, balance, totals, support: totals.get('CHILD_SUPPORT_PAID') ?? 0, legal: totals.get('LEGAL_DEFENSE') ?? 0 };
}

/** @param {Day[]} days @param {Message[]} messages @param {Incident[]} incidents */
function changes(days, messages, incidents) {
  const dates = days.filter(row => ['MOM_CANCELLED_OR_LATE', 'MOM_SCHEDULE_CHANGE_WITHDRAWN'].includes(row.schedule_status));
  const flagged = messages.filter(row => row.flags.includes('SCHEDULE_CHANGE_WITHDRAWN'));
  const events = incidents.filter(row => row.entry_type === 'SCHEDULE_CHANGE_WITHDRAWN');
  const links = new Set(flagged.map(row => row.id));
  const recorded = new Set([...flagged.map(dateOf), ...events.map(row => row.event_date)]);
  return flagged.length + events.filter(row => !row.linked_comm_id || !links.has(row.linked_comm_id)).length
    + dates.filter(row => !recorded.has(row.log_date)).length;
}

/** @param {Tracker} data @param {string} start @param {string} end */
export function analyze(data, start, end) {
  const within = (/** @type {string} */ day) => start <= day && day <= end;
  const days = data.days.filter(row => within(row.log_date));
  const messages = data.messages.filter(row => within(dateOf(row)));
  const incidents = data.incidents.filter(row => within(row.event_date));
  const expenses = data.expenses.filter(row => within(row.expense_date));
  const terms = baseline(data.orders, end);
  const index = byDay(messages);
  const us = home(days, index, 'US');
  const mom = home(days, index, 'MOM');
  const actual = days.length ? us.total * 100 / days.length : null;
  const variance = actual != null && terms.pct != null ? actual - terms.pct : null;
  const po = messages.filter(row => row.initiator === 'MOTHER' && row.recipient === 'FATHER' &&
    row.flags.some(flag => ['MOTHER_INITIATED_DURING_PO', 'PO_DATE_MATCH'].includes(flag))).length;
  return {
    start, end, days, messages, incidents, expenses, us, mom, actual, terms, variance, po, money: money(expenses),
    parents: [contact(messages, 'MOTHER', 'FATHER'), contact(messages, 'FATHER', 'MOTHER')],
    changes: changes(days, messages, incidents),
    extra: days.filter(row => row.overnight_with === 'US' && row.schedule_status === 'EXTRA_TIME_COVERED_FOR_MOM').length,
    hours: [sum(days.map(row => row.hours_with_us)), sum(days.map(row => row.hours_at_school)), sum(days.map(row => row.hours_with_mom))]
  };
}
