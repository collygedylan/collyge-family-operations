import { month, shift, range } from '../core/boston-dates.js';
import { missed } from '../core/boston-events.js';
import { noCall, byDay } from '../core/boston-stats.js';
import { schedules } from '../core/boston-commands.js';
import { area, button, esc, field, form, number, select, title } from './boston-fields.js';

export const presets = {
  'Full Day w/ Us': ['US', 24, 0, 0],
  'School Day w/ Us': ['US', 16, 8, 0],
  'With Mom': ['MOM', 0, 0, 24],
  'Exchange Day': ['US', 12, 0, 12]
};

export const hourFields = ['overnight_with', 'hours_with_us', 'hours_at_school', 'hours_with_mom'];

export function dayForm(data, date, backfill) {
  const day = !backfill && data.days.find(row => row.log_date === date);
  const choices = Object.keys(presets).map(label => button(label, 'preset', label)).join('');
  const hours = hourFields.slice(1).map((key, i) => number(['With us', 'School', 'With Mom'][i] + ' · hours', key, day?.[key] ?? 0, 24, 0.25));
  const dates = field('Start day', 'log_date', date, 'date', 'required') +
    (backfill ? field('Through · empty days only', 'to', date, 'date', 'required') : '');
  const events = byDay(data.messages).get(date) ?? [];
  const list = backfill ? '' : events.map(item => '<p>' + esc(item.initiator + ' → ' + item.recipient + ' · ' + item.status) + '</p>').join('');
  return form('days', dates + '<div class="wide bt-row">' + choices + '</div>' +
    select('Overnight', 'overnight_with', ['US', 'MOM', 'OTHER'], day?.overnight_with) + hours.join('') +
    select('Schedule status', 'schedule_status', schedules, day?.schedule_status) +
    area('Handoff notes', 'handoff_notes', day?.handoff_notes) + list, backfill ? 'Fill missing days' : 'Save day');
}

export function supportForm(date, amount) {
  return form('expense', field('First payment', 'expense_date', date, 'date', 'required') +
    field('Through · skips paid months', 'to', date, 'date', 'required') +
    number('Monthly amount ($)', 'amount', amount) + field('Description', 'description', 'Child support', 'text', 'required') +
    '<input type="hidden" name="category" value="CHILD_SUPPORT_PAID">' +
    '<label><input type="checkbox" required> I verified these payments were made.</label>', 'Record monthly payments');
}

function cell(day, row, events, ui) {
  const badges = [];
  if (row) {
    badges.push(title(row.overnight_with), [row.hours_with_us, row.hours_at_school, row.hours_with_mom].join(' / '));
    const absent = noCall(row, events);
    if (absent) badges.push(absent);
  }
  const calls = events.filter(item => item.comm_type === 'CALL');
  if (calls.length) badges.push(calls.length + ' call' + (calls.length > 1 ? 's' : ''));
  if (calls.some(missed)) badges.push('Missed Call');
  const label = badges.map(text => '<span>' + esc(text) + '</span>').join('');
  const other = ui.mode === 'Month' && !day.startsWith(ui.focus.slice(0, 7));
  const current = day === ui.today ? 'aria-current="date"' : '';
  return `<button type="button" data-act="day" data-value="${day}" class="${other ? 'outside' : ''}"
    aria-label="${esc([day, ...badges].join(' · '))}" ${current}><b>${Number(day.slice(-2))}</b>${label}</button>`;
}

function visible(ui) {
  const isMonth = ui.mode === 'Month';
  const first = isMonth ? ui.focus.slice(0, 7) + '-01' : ui.focus;
  const start = shift(first, -new Date(first).getUTCDay());
  const last = isMonth ? shift(month(first, 1), -1) : first;
  return range(start, shift(last, 6 - new Date(last).getUTCDay()));
}

export function calendar(data, ui) {
  const days = new Map(data.days.map(row => [row.log_date, row]));
  const events = byDay(data.messages);
  const dates = visible(ui);
  const cells = dates.map(day => cell(day, days.get(day), events.get(day) ?? [], ui));
  const caption = ui.mode === 'Month' ? new Date(ui.focus).toLocaleString('en-US', {
    month: 'long', year: 'numeric', timeZone: 'UTC'
  }) : dates[0] + ' – ' + dates.at(-1);
  const head = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(d => '<small>' + d + '</small>').join('');
  return `<article><div class="bt-row"><h2>${caption}</h2>${button('‹', 'move', -1, 'aria-label="Previous"')}
    ${button('Today', 'today')}${button('›', 'move', 1, 'aria-label="Next"')}
    ${select('View', 'mode', ['Month', 'Week'], ui.mode)}${field('Jump to', 'focus', ui.focus, 'date')}</div>
    <small>Hours shown as Us / School / Mom. Select a day to view or edit.</small>
    <div class="bt-calendar">${head}${cells.join('')}</div>
    <div class="bt-row">${button('Backfill Date Range', 'backfill')}${button('Recurring Child Support', 'support')}</div></article>`;
}
