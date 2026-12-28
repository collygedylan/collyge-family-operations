import { progressiveMarkup } from './mobile-nav.js';
import { pairs, callStates, missed, formatted } from '../core/boston-events.js';
import { central } from '../core/boston-dates.js';
import { roles } from '../core/boston-commands.js';
import { area, audit, button, esc, evidence, field, file, form, number, select, title } from './boston-fields.js';
import { panel } from './boston-report.js';

export function eventLabel(row) {
  const time = central(row.event_timestamp);
  const hour = Number(time.slice(11, 13));
  const clock = (hour % 12 || 12) + time.slice(13, 16) + (hour >= 12 ? ' PM' : ' AM');
  return time.slice(0, 10) + ' · ' + clock + ' · ' + title(row.initiator) + ' → ' + title(row.recipient);
}

export function manualForm() {
  const parties = [...roles, 'OTHER'];
  return form('message', field('Central time', 'time', central().slice(0, 16), 'datetime-local', 'required') +
    select('Type', 'comm_type', ['CALL', 'TEXT']) + select('Initiator', 'initiator', parties) +
    select('Recipient', 'recipient', parties, 'CHILD') + select('Direction', 'direction', ['OUTGOING', 'INCOMING']) +
    select('Status', 'status', callStates) + number('Duration · seconds', 'seconds', 0, 86400, 1) +
    field('Flags · comma separated', 'flags') + area('Summary', 'summary_notes') + file(), 'Log entry');
}

export function alias(value = '') {
  return field('Number', 'number', value, 'tel');
}

function contact(row) {
  const numbers = row.numbers.map(formatted);
  const inputs = numbers.map(alias).join('');
  return `<details><summary>${esc(row.name)}<small>${numbers.join(' · ')}</small></summary>
    ${form('contact', field('Name', 'name', row.name, 'text', 'required') +
      '<input type="hidden" name="role" value="' + row.role + '">' + inputs +
      button('+ Add Alias Number', 'alias'))}</details>`;
}

export function importForm(contacts) {
  const lines = contacts.filter(row => row.role !== 'MOTHER')
    .map(row => [row.role, row.name.split(' ')[0] + '’s Line (' + formatted(row.numbers[0]) + ')']);
  return form('preview', select('Source line', 'line', [['', 'Auto-Detect Wireless Number Column'], ...lines]) +
    field('Verizon statement', 'bill', '', 'file', 'accept=".csv,.txt,.tsv"') +
    area('Or paste table text from a PDF', 'table', '', 'placeholder="Date, Time, Number, Direction, Type, Minutes"') +
    '<small class="wide">Use Central time with year and direction. Only directory contacts are imported. Original statements stay on your device.</small>',
    'Preview import');
}

function reviewRow(row) {
  const choices = row.comm_type === 'TEXT' ? ['SENT', 'RECEIVED'] : callStates;
  return `<div class="bt-row wide"><label><input type="checkbox" name="${row.id}" checked>
    ${esc(eventLabel(row))} · ${row.comm_type} · ${esc(row.duration_seconds)}s</label>
    ${select('Status', 'status-' + row.id, choices, row.status)}</div>`;
}

export function review(result) {
  const { rows, issues, skipped } = result;
  const calls = rows.filter(row => row.comm_type === 'CALL').length;
  const errors = issues.length ? '<details class="wide"><summary>' + issues.length + ' unresolved rows excluded</summary>' +
    issues.map(issue => '<p>' + esc(issue) + '</p>').join('') + '</details>' : '';
  const summary = `<p class="wide">${calls} calls, ${rows.length - calls} texts, ${skipped} duplicates/internal skipped.
    Matching participants, type and minute count once. Check zero-minute calls before saving.</p>`;
  if (!rows.length) return summary + errors;
  return form('confirm', summary + errors + rows.map(reviewRow).join(''), 'Confirm Import');
}

function entry(row) {
  let delay = '';
  if (row.response_delay_minutes != null) delay = ' · ' + Number(row.response_delay_minutes.toFixed(2)) + ' min to respond';
  else if (row.was_returned === true) delay = ' · Returned, time unknown';
  else if (row.was_returned === false) delay = ' · Unreturned within 24 h';
  else if (row.status !== 'ANSWERED') delay = ' · Awaiting response';
  return `<article><h3>${esc(eventLabel(row))}</h3>
    <p>${esc(title(row.comm_type))} · ${esc(title(row.status))} · ${esc(row.duration_seconds)}s · ${esc(title(row.source))}${delay}</p>
    <strong>${esc(row.flags.map(title).join(' · '))}</strong><p>${esc(row.summary_notes)}</p>
    ${evidence(row, 'messages')}${audit(row)}</article>`;
}

export function calls(data, stats, ui) {
  const filters = ['All', 'Missed', 'Unreturned', 'Mother-Initiated'];
  const matches = {
    All: () => true, Missed: missed, Unreturned: row => row.was_returned === false,
    'Mother-Initiated': row => row.initiator === 'MOTHER'
  };
  const list = stats.messages.filter(row => ui.pair === 'All' || row.pair === ui.pair).filter(matches[ui.filter]);
  return `<div class="bt-directory">${data.contacts.map(contact).join('')}</div>
    <div class="bt-row">${button('Import Verizon Bill', 'import')}${button('+ Log Call/Text', 'message')}
    ${select('Pair', 'pair', ['All', ...pairs], ui.pair)}${select('Show', 'filter', filters, ui.filter)}</div>
    ${list.length ? entry(list[0]) : '<p>No matching communications.</p>'}${panel(stats)}
    ${progressiveMarkup(list.slice(1), entry)}`;
}
