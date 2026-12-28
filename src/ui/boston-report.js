import { zip } from '../core/boston-csv.js';
import { dollars, esc, title } from './boston-fields.js';
import { central } from '../core/boston-dates.js';

const fmt = number => number == null ? '—' : String(Number(number.toFixed(2)));
const rate = (n, total) => total ? fmt(n * 100 / total) + '%' : '—';
const ratio = (n, total) => `${n} / ${total} (${rate(n, total)})`;

function metrics(s) {
  const { money, terms, hours, us, mom } = s;
  const decree = terms.pct == null ? 'Unset' : terms.pct + '%';
  return [
    ['Overnights with us', ratio(us.total, s.days.length), 'Ordered ' + decree + ' · Variance ' + fmt(s.variance) + ' pp · ' + s.extra + ' extra'],
    ['Hours with us', fmt(hours[0]) + ' h', 'School ' + fmt(hours[1]) + ' h · Mom ' + fmt(hours[2]) + ' h'],
    ['Direct child spending', dollars(money.direct), "Mother’s unpaid split " + dollars(money.balance)],
    ['Child support paid', dollars(money.support), dollars(100 * terms.support) + '/mo baseline · Defense ' + dollars(money.legal)],
    ['No Mom call · with us', ratio(us.silent, us.total), 'No recorded child–mother call'],
    ['No Dad call · with Mom', ratio(mom.silent, mom.total), 'No recorded child–father call'],
    ['Mother to father · PO', s.po, 'Flagged or within recorded order dates'],
    ['Schedule changes', s.changes, 'Withdrawn, cancelled or late']
  ];
}

export function strip(s, expanded = false) {
  const cards = metrics(s).slice(0, expanded ? 8 : 4).map(([label, value, note]) =>
    `<article><small>${esc(label)}</small><strong>${esc(value)}</strong><small>${esc(note)}</small></article>`);
  return '<section class="bt-strip">' + cards.join('') + '</section>';
}

function contactTable(s) {
  const groups = [['With us', s.us.stats], ['With Mom', s.mom.stats], ['All days', s.parents]];
  const body = groups.flatMap(([group, stats]) => stats.map(row => [
    group, title(row.from) + ' → ' + title(row.to), row.calls, row.answered,
    row.missed + ' (' + rate(row.missed, row.calls) + ')', row.seconds, fmt(row.avgSeconds),
    fmt(row.avgCallback), fmt(row.medianCallback), row.unreturned, row.texts, fmt(row.reply), row.unansweredTexts
  ]));
  return [['Overnight', 'Initiator → recipient', 'Calls', 'Answered', 'Missed or declined', 'Total sec',
    'Avg sec', 'Avg callback min', 'Median callback min', 'No callback 24h', 'Texts', 'Avg reply min', 'No reply'], ...body];
}

function table([head, ...body]) {
  const row = (cells, tag) => '<tr>' + cells.map(value => '<' + tag + '>' + esc(value) + '</' + tag + '>').join('') + '</tr>';
  return `<div class="bt-scroll"><table><thead>${row(head, 'th')}</thead><tbody>
    ${body.map(cells => row(cells, 'td')).join('')}</tbody></table></div>`;
}

const method = 'Central time. Percentages use logged nights only. Zero calls means no recorded attempts. ' +
  'Missed includes voicemail and declined calls. Callbacks use the first reverse call within 24 hours. ' +
  'Text delays use the next reverse text. Delays include replies outside this period. Blank or — means unknown or inapplicable. ' +
  'Order matches reflect user entries, without a determination of compliance.';

export function panel(s) {
  return '<article><h2>Contact analytics</h2>' + table(contactTable(s)) + '<small>' + method + '</small></article>';
}

function detail(rows, fields, sort) {
  const keys = [...fields.split(' '), 'id', 'logged_by', 'created_at'];
  const ordered = [...rows].sort((a, b) => sort(a).localeCompare(sort(b)));
  return [keys, ...ordered.map(item => keys.map(key => String(item[key] ?? '')))];
}

function sections(s) {
  return [
    ['Executive variance and financial summary', [['Metric', 'Value', 'Context'], ...metrics(s)]],
    ['Custody and communication', contactTable(s)],
    ['Daily time', detail(s.days, 'log_date overnight_with hours_with_us hours_at_school hours_with_mom schedule_status handoff_notes updated_at', r => r.log_date)],
    ['Communications', detail(s.messages.map(row => ({ ...row, central: central(row.event_timestamp) })),
      'central event_timestamp pair initiator recipient comm_type direction status duration_seconds was_returned response_delay_minutes flags summary_notes source',
      r => r.event_timestamp)],
    ['Expenses', detail(s.expenses, 'expense_date category description amount vendor is_shared_decree_expense mother_owed_pct mother_reimbursed_amount notes', r => r.expense_date)],
    ['Care and incidents', detail(s.incidents, 'event_date event_time entry_type who_handled title factual_details witnesses linked_comm_id',
      r => r.event_date + (r.event_time || ''))]
  ];
}

export function packet(s) {
  const blocks = sections(s).map(([label, rows]) => {
    const content = rows[0].length <= 13 ? table(rows) : records(rows);
    return '<section><h2>' + label + '</h2>' + (rows.length > 1 ? content : 'No entries') + '</section>';
  });
  return `<div class="bt-print"><h1>Parenting record · ${s.start} – ${s.end}</h1><p>${method}</p>
    <p>Created timestamps are UTC. Attachments remain in the private vault.</p>${blocks.join('')}</div>`;
}

function records([head, ...rows]) {
  return rows.map(row => '<p>' + row.map((value, i) =>
    value ? '<b>' + title(head[i]) + '</b> ' + esc(value) : '').filter(Boolean).join(' · ') + '</p>').join('');
}

export function bundle(s) {
  const entries = sections(s);
  entries[0][1].push(['Period', s.start, s.end], ['Method', method, 'Creation times in UTC']);
  return zip(entries);
}
