// @ts-check
import { shift, range, instant } from './boston-dates.js';
import { digits, directory, message, reconcile, stamp } from './boston-events.js';
/** @import {Actor, Category, Contact, DocumentType, Expense, IncidentType, Message,
 * Order, Party, Schedule, Seed, Status, Tracker} from './boston-contracts.ts' */

/** @type {Category[]} */
export const categories = ['CLOTHES_SHOES', 'SCHOOL_SUPPLIES', 'CELL_PHONE', 'MEDICAL_DENTAL',
  'FOOD_ACTIVITIES', 'CHILD_SUPPORT_PAID', 'LEGAL_DEFENSE', 'OTHER'];
/** @type {IncidentType[]} */
export const types = ['SCHEDULE_CHANGE_WITHDRAWN', 'EXCHANGE_ISSUE', 'PO_PETITIONER_INITIATED_CONTACT',
  'PO_COMPLIANCE_PROOF', 'COMMUNICATION_DENIAL', 'SCHOOL_ACTIVITY', 'MEDICAL_DENTAL', 'POSITIVE_MILESTONE', 'OTHER'];
/** @type {Schedule[]} */
export const schedules = ['NORMAL', 'EXTRA_TIME_COVERED_FOR_MOM', 'MOM_CANCELLED_OR_LATE',
  'MOM_SCHEDULE_CHANGE_WITHDRAWN', 'FATHER_TIME_DENIED', 'HOLIDAY_SWAP'];
/** @type {DocumentType[]} */
export const documents = ['DIVORCE_DECREE', 'PROTECTIVE_ORDER', 'CHILD_SUPPORT_ORDER', 'MODIFICATION_FILING', 'OTHER'];
/** @type {Contact['role'][]} */
export const roles = ['FATHER', 'CHILD', 'MOTHER', 'STEPMOTHER'];

/** @param {Seed} seed @param {Actor} actor @param {string} now @param {Tracker} [previous] @returns {Tracker} */
export function initialize(seed, actor, now, previous) {
  if (previous) return previous;
  if (seed.contacts?.length !== 4 || !seed.title?.trim() || !seed.summary?.trim()) throw Error('Invalid setup file.');
  const contacts = roles.map(role => {
    const entry = seed.contacts.find(row => row.role === role);
    if (!entry) throw Error('Incomplete directory.');
    return { role, name: entry.name, numbers: entry.numbers.map(digits), ...stamp(actor, now) };
  });
  directory(contacts);
  const event_timestamp = instant(seed.date + 'T' + seed.time);
  const item = message({
    event_timestamp, comm_type: 'TEXT', initiator: 'MOTHER', recipient: 'FATHER', status: 'RECEIVED',
    source: 'MANUAL', duration_seconds: 0, direction: 'INCOMING', summary_notes: seed.summary,
    attachment_url: null, flags: ['MOTHER_INITIATED_DURING_PO', 'SCHEDULE_CHANGE_WITHDRAWN']
  }, actor, now);
  item.was_returned = true;
  const incident = {
    ...stamp(actor, now), event_date: seed.date, event_time: seed.time, title: seed.title,
    factual_details: seed.summary, witnesses: null, linked_comm_id: item.id, attachment_url: null
  };
  return { contacts, days: [], expenses: [], orders: [], messages: [item],
    incidents: [{ ...incident, who_handled: 'FATHER', entry_type: 'SCHEDULE_CHANGE_WITHDRAWN' }] };
}

/** @param {FormData} form */
function fields(form) {
  const get = (/** @type {string} */ key) => String(form.get(key) ?? '').trim();
  const optional = (/** @type {string} */ key) => get(key) || null;
  const required = (/** @type {string} */ key) => {
    const value = get(key);
    if (!value) throw Error('Complete ' + key.replaceAll('_', ' ') + '.');
    return value;
  };
  const num = (/** @type {string} */ key, max = 99999999) => {
    const value = Number(get(key));
    if (!Number.isFinite(value) || value < 0 || value > max) throw Error('Check ' + key.replaceAll('_', ' '));
    return value;
  };
  /** @template {string} T @param {string} key @param {T[]} list @returns {T} */
  function pick(key, list) {
    const value = list.find(item => item === get(key));
    if (!value) throw Error('Choose ' + key.replaceAll('_', ' '));
    return value;
  }
  return { get, optional, required, num, pick };
}

/** @typedef {ReturnType<typeof fields>} Fields */
/** @typedef {{actor:Actor, now:string, file:string|null, name:string|null, rows:Message[]}} Context */

/** @param {Tracker} data @param {Fields} f @param {Context} ctx */
function days(data, f, ctx) {
  const rows = new Map(data.days.map(row => [row.log_date, row]));
  const start = f.required('log_date');
  const hours_with_us = f.num('hours_with_us', 24);
  const hours_at_school = f.num('hours_at_school', 24);
  const hours_with_mom = f.num('hours_with_mom', 24);
  if (hours_with_us + hours_at_school + hours_with_mom > 24) throw Error('Total hours cannot exceed 24.');
  for (const log_date of range(start, f.get('to') || start)) {
    const old = rows.get(log_date);
    if (old && f.get('to')) continue;
    rows.set(log_date, {
      ...old ?? stamp(ctx.actor, ctx.now), log_date, updated_at: ctx.now,
      overnight_with: f.pick('overnight_with', ['US', 'MOM', 'OTHER']),
      hours_with_us, hours_at_school, hours_with_mom, schedule_status: f.pick('schedule_status', schedules),
      handoff_notes: f.optional('handoff_notes')
    });
  }
  data.days = [...rows.values()];
}

/** @param {Tracker} data @param {Fields} f @param {Context} ctx */
function spending(data, f, ctx) {
  const category = f.pick('category', categories);
  const shared = !!f.get('shared');
  const from = f.required('expense_date');
  const recurring = category === 'CHILD_SUPPORT_PAID' && f.get('to');
  const amount = f.num('amount');
  if (amount <= 0) throw Error('Enter a positive amount.');
  for (const expense_date of range(from, recurring || from, true)) {
    const sameMonth = (/** @type {Expense} */ e) => e.category === category && e.expense_date.slice(0, 7) === expense_date.slice(0, 7);
    if (recurring && data.expenses.some(sameMonth)) continue;
    data.expenses.push({
      ...stamp(ctx.actor, ctx.now), category, expense_date, amount, description: f.required('description'),
      vendor: f.optional('vendor'), notes: f.optional('notes'), receipt_photo_url: ctx.file,
      is_shared_decree_expense: shared, mother_owed_pct: shared ? f.num('pct', 100) : 0,
      mother_reimbursed_amount: shared ? f.num('paid') : 0
    });
  }
}

/** @param {Tracker} data @param {Fields} f @param {Context} ctx */
function order(data, f, ctx) {
  const old = data.orders.find(item => item.id === f.get('id'));
  const effective_date = f.optional('effective_date');
  const end_date = f.optional('end_date');
  if (effective_date && end_date && shift(effective_date) > shift(end_date)) throw Error('Check order dates.');
  /** @type {Order} */
  const row = {
    ...old ?? stamp(ctx.actor, ctx.now), effective_date, end_date,
    doc_type: f.pick('doc_type', documents), title: f.required('title'), case_number: f.optional('case_number'),
    status: f.pick('status', ['ACTIVE', 'CONTESTED_PENDING', 'DISMISSED_OR_EXPIRED']),
    document_text: f.optional('document_text'), file_data_url: ctx.file ?? old?.file_data_url ?? null,
    file_name: ctx.name ?? old?.file_name ?? null,
    terms_json: {
      ordered_father_overnight_pct: f.get('pct') ? f.num('pct', 100) : null,
      ordered_monthly_support: f.get('support') ? f.num('support') : 600,
      mother_medical_school_split_pct: f.num('split', 100),
      phone_access_clause: f.optional('phone'), po_communication_carveout_notes: f.optional('rules'),
      exchange_rules: f.optional('exchange')
    }
  };
  data.orders = [...data.orders.filter(item => item !== old), row];
}

/** @param {Tracker} data @param {Fields} f @param {Context} ctx */
function incident(data, f, ctx) {
  const linked_comm_id = f.optional('linked_comm_id');
  if (linked_comm_id && !data.messages.some(item => item.id === linked_comm_id)) throw Error('Missing communication.');
  data.incidents.push({
    ...stamp(ctx.actor, ctx.now), event_date: shift(f.get('event_date')), event_time: f.optional('event_time'),
    entry_type: f.pick('entry_type', types), who_handled: f.pick('who_handled', ['FATHER', 'MOTHER', 'BOTH', 'STEPMOTHER']),
    title: f.required('title'), factual_details: f.required('factual_details'), witnesses: f.optional('witnesses'),
    linked_comm_id, attachment_url: ctx.file
  });
}

/** @param {Tracker} data @param {Fields} f @param {Context} ctx */
function manual(data, f, ctx) {
  const people = /** @type {Party[]} */ ([...roles, 'OTHER']);
  const status = /** @type {Status} */ (f.required('status'));
  const flags = f.get('flags').split(',').map(flag => flag.trim()).filter(Boolean);
  const input = {
    event_timestamp: instant(f.get('time')), status, flags, summary_notes: f.optional('summary_notes'),
    initiator: f.pick('initiator', people), recipient: f.pick('recipient', people), duration_seconds: f.num('seconds'),
    attachment_url: ctx.file
  };
  const item = message({ ...input, source: 'MANUAL', comm_type: f.pick('comm_type', ['CALL', 'TEXT']),
    direction: f.pick('direction', ['INCOMING', 'OUTGOING']) }, ctx.actor, ctx.now);
  if (data.messages.some(row => row.dedupe_key === item.dedupe_key)) throw Error('Already logged in this minute.');
  data.messages.push(item);
}

/** @param {Tracker} data @param {Fields} f @param {Context} ctx */
function confirm(data, f, ctx) {
  const known = new Set(data.messages.map(item => item.dedupe_key));
  for (const item of ctx.rows) {
    if (!f.get(item.id) || known.has(item.dedupe_key)) continue;
    const status = /** @type {Status} */ (f.required('status-' + item.id));
    data.messages.push(message({ ...item, status }, ctx.actor, ctx.now));
    known.add(item.dedupe_key);
  }
}

/** @param {Tracker} current @param {string} action @param {FormData} form @param {Context} ctx */
export function command(current, action, form, ctx) {
  const data = structuredClone(current);
  const f = fields(form);
  if (action === 'contact') {
    const row = data.contacts.find(item => item.role === f.get('role'));
    if (!row) throw Error('Unknown contact.');
    row.name = f.required('name');
    row.numbers = form.getAll('number').map(String).filter(Boolean).map(digits);
    directory(data.contacts);
  } else if (action === 'reimburse') {
    const expense = data.expenses.find(row => row.id === f.get('id'));
    if (!expense?.is_shared_decree_expense) throw Error('Select a shared expense.');
    expense.mother_reimbursed_amount = f.num('paid');
  } else if (action === 'attach') {
    const item = data.incidents.find(row => row.id === f.get('id'));
    if (!item || !ctx.file) throw Error('Choose a screenshot.');
    item.attachment_url = ctx.file;
  } else if (action === 'days') days(data, f, ctx);
  else if (action === 'expense') spending(data, f, ctx);
  else if (action === 'order') order(data, f, ctx);
  else if (action === 'incident') incident(data, f, ctx);
  else if (action === 'message') manual(data, f, ctx);
  else if (action === 'confirm') confirm(data, f, ctx);
  else throw Error('Unknown command.');
  data.messages = reconcile(data.messages, data.orders, Date.parse(ctx.now));
  return data;
}
