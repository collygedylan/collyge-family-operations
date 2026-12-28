// @ts-check
import { isPrivateFamilyAccount } from './boston-access.js';
import { newId } from './uuid.js';
import { central } from './boston-dates.js';
/** @import {Actor, Contact, Party, Pair, EventInput, Message, Status, Order} from './boston-contracts.ts' */

/** @type {Pair[]} */
export const pairs = ['FATHER_CHILD', 'CHILD_MOTHER', 'FATHER_MOTHER', 'STEPMOTHER_CHILD', 'STEPMOTHER_MOTHER', 'OTHER'];
/** @type {Status[]} */
export const callStates = ['ANSWERED', 'MISSED', 'NO_ANSWER_VOICEMAIL', 'DECLINED_OR_BLOCKED'];

/** @param {string} input */
export function digits(input) {
  const value = input.replace(/\D/g, '').replace(/^1(?=\d{10}$)/, '');
  if (!/^\d{10}$/.test(value)) throw Error('Enter a 10-digit phone number.');
  return value;
}

/** @param {string} number */
export function formatted(number) {
  return digits(number).replace(/(...)(...)(....)/, '$1-$2-$3');
}

/** @param {Contact[]} contacts */
export function directory(contacts) {
  const lookup = new Map();
  for (const contact of contacts) {
    if (!contact.numbers.length || !contact.name.trim()) throw Error('Complete each contact.');
    for (const value of contact.numbers) {
      const key = digits(value);
      if (lookup.has(key)) throw Error('Assign each number once.');
      lookup.set(key, contact.role);
    }
  }
  return /** @type {Map<string, Contact['role']>} */ (lookup);
}

/** @param {Party} a @param {Party} b */
export function pairOf(a, b) {
  return pairs.find(pair => pair === a + '_' + b || pair === b + '_' + a) ?? 'OTHER';
}

/** @param {Actor} actor @param {string} now */
export function stamp(actor, now) {
  if (!isPrivateFamilyAccount(actor)) throw Error('Unknown author.');
  return { id: newId(), logged_by: actor, created_at: now };
}

/** @param {EventInput} input @param {Actor} actor @param {string} now
 * @returns {Message} */
export function message(input, actor, now) {
  const { initiator, recipient, comm_type, status, duration_seconds } = input;
  if (initiator === recipient) throw Error('Choose two different participants.');
  if (comm_type === 'CALL' ? !callStates.includes(status) : !['SENT', 'RECEIVED'].includes(status)) {
    throw Error('Choose a matching call or text status.');
  }
  if (!Number.isSafeInteger(duration_seconds) || duration_seconds < 0) throw Error('Invalid duration.');
  const time = new Date(input.event_timestamp).toISOString();
  const key = [time.slice(0, 16), comm_type, initiator, recipient].join('|');
  return {
    ...input, ...stamp(actor, now), event_timestamp: time, pair: pairOf(initiator, recipient),
    duration_seconds: comm_type === 'TEXT' ? 0 : duration_seconds,
    dedupe_key: key, was_returned: null, response_delay_minutes: null
  };
}

/** @param {Message} row */
export function missed(row) {
  return row.comm_type === 'CALL' && row.status !== 'ANSWERED';
}

/** @param {Message} row @param {Order[]} orders */
function duringOrder(row, orders) {
  if (row.initiator !== 'MOTHER' || row.recipient !== 'FATHER') return false;
  const day = central(row.event_timestamp).slice(0, 10);
  return orders.some(order => order.doc_type === 'PROTECTIVE_ORDER' && order.effective_date &&
    order.status !== 'CONTESTED_PENDING' && order.effective_date <= day && (order.end_date ? order.end_date >= day : order.status === 'ACTIVE'));
}

/** @param {Message} item @param {number|undefined} next @param {number} now @param {Order[]} orders */
function response(item, next, now, orders) {
  const flags = item.flags.filter(flag => !['UNRETURNED_24H', 'PO_DATE_MATCH'].includes(flag));
  if (duringOrder(item, orders) && !flags.includes('MOTHER_INITIATED_DURING_PO')) flags.push('PO_DATE_MATCH');
  const row = { ...item, flags };
  if (item.status === 'ANSWERED' || (item.was_returned && item.response_delay_minutes == null)) return row;
  const start = Date.parse(item.event_timestamp);
  const delay = next == null ? Infinity : (next - start) / 60000;
  const late = delay > 1440 && now - start >= 86400000;
  if (late) flags.push('UNRETURNED_24H');
  const replied = Number.isFinite(delay) && (!missed(item) || delay <= 1440);
  row.was_returned = replied ? true : late ? false : null;
  row.response_delay_minutes = replied ? delay : null;
  return row;
}

/** Reconcile against the full history before filtering. Tied timestamps have no reliable order.
 * @param {Message[]} messages @param {Order[]} orders @param {number} now */
export function reconcile(messages, orders, now) {
  const next = new Map();
  const rows = [...messages].sort((a, b) => b.event_timestamp.localeCompare(a.event_timestamp));
  return rows.map(item => {
    const { comm_type, initiator, recipient } = item;
    const key = [comm_type, initiator, recipient].join();
    const reverse = next.get([comm_type, recipient, initiator].join());
    const time = Date.parse(item.event_timestamp);
    const prior = next.get(key);
    if (prior?.time !== time) next.set(key, { time, later: prior?.time });
    const reply = reverse?.time === time ? reverse.later : reverse?.time;
    return response(item, reply, now, orders);
  });
}
