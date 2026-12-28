// @ts-check
import { digits, directory, message, pairOf } from './boston-events.js';
import { instant } from './boston-dates.js';
/** @import {Actor, Contact, Message, Role, Status} from './boston-contracts.ts' */

const columns = {
  owner: /^(wireless(number|#)|mobile(number|#)|line(number)?|subscriber(number)?|mdn|yournumber)$/,
  phone: /^(number|phonenumber|numbercalled|callednumber|other(number|party)|destinationnumber|contact|tofrom|fromto|messagingnumber)$/,
  from: /^(from|callingnumber|originatingnumber|sender)$/,
  to: /^(to|recipient)$/,
  date: /^(usage|call|message)?date(time)?$/,
  time: /^(usage|call|message)?time(\w{2,3})?$/,
  type: /^(type|usage(type)?|messagetype|calltype|service|feature|description)$/,
  duration: /^(minutes|mins?|duration.*|airtimeminutes|seconds|billableminutes)$/,
  direction: /^(direction|inout|destination|origination|inboundoutbound|calldirection)$/,
  status: /^status$/
};
const phones = /(?:\+?1[ .-]?)?\(?\d{3}\)?[ .-]?\d{3}[ .-]?\d{4}/g;
const datePattern = /\b(\d{1,4})[./-](\d{1,2})[./-](\d{2,4})\b/;
const timePattern = /\b(\d{1,2}):(\d{2})(?::(\d{2}))?\s*([ap](?:\.?m\.?)?)?\b/i;

/** @param {string} text */
function fields(text) {
  if (text.includes('\t')) return text.split('\t').map(s => s.trim().replace(/^"|"$/g, ''));
  const result = [];
  let value = '';
  let quoted = false;
  for (const char of text) {
    if (char === '"') quoted = !quoted;
    else if (!quoted && char === ',') {
      result.push(value.trim());
      value = '';
    } else value += char;
  }
  if (quoted) throw Error('Incomplete quoted field.');
  return [...result, value.trim()];
}

/** @param {string[]} labels */
function header(labels) {
  const normalized = labels.map(x => x.toLowerCase().replace(/[^a-z#]/g, ''));
  const indexes = Object.entries(columns).map(([key, regex]) => [key, normalized.findIndex(label => regex.test(label))]);
  const positions = Object.fromEntries(indexes);
  const isMessaging = normalized.some(label => ['messagetype', 'messagedate', 'messagingnumber'].includes(label));
  if (positions.date < 0) return null;
  return (/** @type {string[]} */ cells) => {
    const entries = Object.entries(positions).map(([key, index]) => [key, cells[index] ?? '']);
    const row = /** @type {ReturnType<typeof plain>} */ (Object.fromEntries(entries));
    if (isMessaging) row.type += ' Message';
    row.seconds = normalized[positions.duration]?.includes('sec');
    return row;
  };
}

/** @param {string} text */
function timestamp(text) {
  const d = text.match(datePattern);
  const t = text.match(timePattern);
  if (!d || !t) throw Error('Include date, year and time.');
  const [year, month, day] = d[1].length === 4 ? [d[1], d[2], d[3]] : [d[3], d[1], d[2]];
  const hour = Number(t[1]);
  if (t[4] && (hour < 1 || hour > 12)) throw Error('Invalid hour.');
  const h = t[4] ? hour % 12 + (/p/i.test(t[4]) ? 12 : 0) : hour;
  const date = [year.padStart(4, '20'), month.padStart(2, '0'), day.padStart(2, '0')].join('-');
  return instant(date + 'T' + String(h).padStart(2, '0') + ':' + t[2] + ':' + (t[3] || '00'));
}

/** @param {string} raw @param {boolean} seconds */
function duration(raw, seconds) {
  const value = raw.replace(/\s*(?:mins?|minutes?|seconds?|secs?)$/i, '');
  if (/^\d+:\d\d(:\d\d)?$/.test(value)) return value.split(':').reduce((a, n) => a * 60 + Number(n), 0);
  if (!/^\d+(\.\d+)?$/.test(value)) throw Error('Missing call length.');
  return Math.round(Number(value) * (seconds || /sec/i.test(raw) ? 1 : 60));
}

/** @param {string} text @param {boolean} incoming @param {boolean} sms @param {number} length
 * @returns {Status} */
function disposition(text, incoming, sms, length) {
  if (sms) return incoming ? 'RECEIVED' : 'SENT';
  if (/declin|block/i.test(text)) return 'DECLINED_OR_BLOCKED';
  if (/voicemail|no.?answer|unanswered/i.test(text)) return 'NO_ANSWER_VOICEMAIL';
  return !length || /missed/i.test(text) ? 'MISSED' : 'ANSWERED';
}

/** @param {string} text @param {boolean} auto */
function plain(text, auto) {
  const numbers = text.match(phones) ?? [];
  const rest = text.replace(phones, '').replace(datePattern, '').replace(timePattern, '').trim();
  return {
    owner: auto || numbers.length > 1 ? numbers[0] : '', phone: numbers.at(-1),
    date: text, time: '', from: '', to: '', type: rest, status: '', direction: rest,
    duration: rest.match(/(?:^|\s)(\d+(?::\d\d){0,2}(?:\s*(?:min|sec)s?)?)\s*$/i)?.[1] ?? '', seconds: false
  };
}

/** @param {Map<string,Role>} lookup @param {string} raw */
function identify(lookup, raw) {
  return raw && raw.match(phones) ? lookup.get(digits(raw)) : undefined;
}

/** @param {ReturnType<typeof plain>} data @param {Map<string,Role>} lookup @param {Role|''} line */
function participants(data, lookup, line) {
  const owner = data.owner ? identify(lookup, data.owner) : line;
  const from = identify(lookup, data.from);
  const to = identify(lookup, data.to);
  if (from && to) return { initiator: from, recipient: to, incoming: to === owner };
  const other = identify(lookup, data.phone || '') || from || to;
  if (!owner || !other || other === owner) throw Error('Check source line or directory.');
  const hint = [data.direction, data.type, data.status, data.from, data.to].join(' ');
  const incoming = /\b(in|inc|incoming|inbound|received|rcvd|recv|mt|terminating)\b/i.test(hint) || from === other;
  const outgoing = /\b(out|outgoing|outbound|sent|send|mo|originating)\b/i.test(hint) || to === other;
  if (incoming === outgoing) throw Error('Specify incoming or outgoing.');
  return { initiator: incoming ? other : owner, recipient: incoming ? owner : other, incoming };
}

/** @param {ReturnType<typeof plain>} data @param {Map<string,Role>} lookup @param {Role|''} line
 * @param {Actor} actor @param {string} now */
function parse(data, lookup, line, actor, now) {
  const { initiator, recipient, incoming } = participants(data, lookup, line);
  if (pairOf(initiator, recipient) === 'OTHER') return null;
  const text = [data.type, data.direction, data.status].join(' ');
  const sms = /text|sms|mms|messag|picture|sent|received/i.test(text) && !/voice|call/i.test(text);
  const unanswered = /missed|declin|block|voicemail|no.?answer|unanswered/i.test(text);
  const length = sms || (!data.duration && unanswered) ? 0 : duration(data.duration, data.seconds);
  return message({
    event_timestamp: timestamp(data.date + ' ' + data.time), initiator, recipient,
    comm_type: sms ? 'TEXT' : 'CALL', direction: incoming ? 'INCOMING' : 'OUTGOING',
    status: disposition(text, incoming, sms, length), duration_seconds: length,
    source: 'VERIZON_IMPORT', summary_notes: null, flags: [], attachment_url: null
  }, actor, now);
}

/** @param {string} text @param {Role|''} line @param {Contact[]} contacts @param {Message[]} existing
 * @param {Actor} actor @param {string} [now] */
export function preview(text, line, contacts, existing, actor, now = new Date().toISOString()) {
  const lookup = directory(contacts);
  const known = new Set(existing.map(item => item.dedupe_key));
  const rows = [];
  const issues = [];
  let skipped = 0;
  let read;
  for (const [index, raw] of text.trim().split(/\r?\n/).entries()) {
    if (!raw.trim()) continue;
    try {
      const cells = fields(raw);
      const next = header(cells);
      if (next) {
        read = next;
        continue;
      }
      const data = read?.(cells) ?? plain(raw, !line);
      const item = parse(data, lookup, line, actor, now);
      if (!item || known.has(item.dedupe_key)) skipped++;
      else {
        rows.push(item);
        known.add(item.dedupe_key);
      }
    } catch (error) {
      issues.push('Line ' + (index + 1) + ' · ' + (error instanceof Error ? error.message : 'Check row.'));
    }
  }
  return { rows, skipped, issues };
}
