import { categories, documents, types } from '../core/boston-commands.js';
import { area, audit, button, dollars, esc, evidence, field, file, form, number, select, title } from './boston-fields.js';
import { eventLabel } from './boston-calls.js';

export function expenseForm(date, pct) {
  return form('expense', field('Payment date', 'expense_date', date, 'date', 'required') +
    select('Category', 'category', categories) + field('Description', 'description', '', 'text', 'required') +
    number('Amount ($)', 'amount') + field('Vendor', 'vendor') + file('Capture receipt', true) +
    '<label><input name="shared" type="checkbox"> Decree split</label><div class="wide bt-split">' +
    number('Mother owes (%)', 'pct', pct, 100) + number('Reimbursed ($)', 'paid') + '</div>' + area('Notes', 'notes'));
}

function reimbursement(row) {
  if (!row.is_shared_decree_expense) return '';
  const id = '<input type="hidden" name="id" value="' + esc(row.id) + '">';
  const paid = number('Total reimbursed ($)', 'paid', row.mother_reimbursed_amount);
  return '<details><summary>Update reimbursement</summary>' + form('reimburse', id + paid) + '</details>';
}

function payment(row) {
  const shared = row.is_shared_decree_expense ? ' · ' + esc(row.mother_owed_pct) + '% share · ' +
    dollars(row.mother_reimbursed_amount * 100) + ' reimbursed' : '';
  return `<article><small>${esc(row.expense_date)} · ${esc(title(row.category))}</small>
    <h3>${dollars(row.amount * 100)} · ${esc(row.description)}</h3><p>${esc(row.vendor)}${shared}</p>
    <p>${esc(row.notes)}</p>${reimbursement(row)}${evidence(row, 'expenses')}${audit(row)}</article>`;
}

export function expenses(stats, ui) {
  const items = stats.expenses.filter(row => ui.category === 'All' || row.category === ui.category);
  items.sort((a, b) => b.expense_date.localeCompare(a.expense_date));
  const sums = categories.map(key => `<small>${title(key)} · ${dollars(stats.money.totals.get(key) ?? 0)}</small>`);
  return `<div class="bt-row">${button('+ Log Expense', 'expense')}
    ${select('Category', 'category', ['All', ...categories], ui.category)}</div>
    <article><h2>Category subtotals</h2><div class="bt-row">${sums.join('')}</div></article>
    ${items.map(payment).join('') || '<p>No matching expenses.</p>'}`;
}

export function incidentForm(date, messages) {
  const links = messages.map(row => [row.id, eventLabel(row) + ' · ' + row.comm_type]);
  return form('incident', field('Event date', 'event_date', date, 'date', 'required') +
    field('Time', 'event_time', '', 'time') + select('Type', 'entry_type', types) +
    select('Handled by', 'who_handled', ['FATHER', 'MOTHER', 'STEPMOTHER', 'BOTH']) +
    field('Title', 'title', '', 'text', 'required') + field('Witnesses', 'witnesses') +
    area('Factual details', 'factual_details', '', 'required') +
    select('Link communication', 'linked_comm_id', [['', 'None'], ...links]) + file('Screenshot or document'));
}

function incident(row) {
  return `<article><small>${esc(row.event_date)} ${esc(row.event_time)} · ${esc(title(row.entry_type))} · ${esc(title(row.who_handled))}</small>
    <h3>${esc(row.title)}</h3><p>${esc(row.factual_details)}</p><p>${esc(row.witnesses)}</p>
    ${audit(row)}${evidence(row, 'incidents')}
    <form data-form="attach"><input type="hidden" name="id" value="${esc(row.id)}">
    <label class="bt-attach">${row.attachment_url ? 'Replace Screenshot' : 'Attach Screenshot'}
    <input name="file" type="file" accept="image/png,image/jpeg,image/webp" required></label><p role="alert"></p></form></article>`;
}

export function incidents(stats) {
  const time = row => row.event_date + (row.event_time || '');
  const rows = stats.incidents.sort((a, b) => time(b).localeCompare(time(a)));
  return button('+ Log Care or Incident', 'incident') + (rows.map(incident).join('') || '<p>No incidents in this range.</p>');
}

export function orderForm(row = {}) {
  const terms = row.terms_json ?? {};
  return form('order', '<input type="hidden" name="id" value="' + esc(row.id) + '">' +
    select('Document type', 'doc_type', documents, row.doc_type) +
    select('Status', 'status', ['ACTIVE', 'CONTESTED_PENDING', 'DISMISSED_OR_EXPIRED'], row.status) +
    field('Title', 'title', row.title, 'text', 'required') + field('Case number', 'case_number', row.case_number) +
    field('Effective date', 'effective_date', row.effective_date, 'date') + field('End date', 'end_date', row.end_date, 'date') +
    number('Ordered overnight %', 'pct', terms.ordered_father_overnight_pct ?? '', 100) +
    number('Monthly support ($)', 'support', terms.ordered_monthly_support ?? 600) +
    number('Medical / school split %', 'split', terms.mother_medical_school_split_pct, 100) + file() +
    area('Phone access clause', 'phone', terms.phone_access_clause) + area('PO communication rules', 'rules', terms.po_communication_carveout_notes) +
    area('Exchange rules', 'exchange', terms.exchange_rules) + area('Paste searchable document text', 'document_text', row.document_text));
}

function order(row) {
  const t = row.terms_json;
  return `<article data-order><small>${esc(title(row.doc_type))} · ${esc(title(row.status))} · ${esc(row.effective_date)} – ${esc(row.end_date)}</small>
    <h3>${esc(row.title)} · ${esc(row.case_number)}</h3>
    <p>Ordered nights ${esc(t.ordered_father_overnight_pct) || '—'}% · Support ${dollars(t.ordered_monthly_support * 100)}/mo · Split ${esc(t.mother_medical_school_split_pct)}%</p>
    <p>${esc([t.phone_access_clause, t.po_communication_carveout_notes, t.exchange_rules].filter(Boolean).join(' · '))}</p>
    <details><summary>Document text</summary><p>${esc(row.document_text)}</p></details>
    ${audit(row)}<div class="bt-row">${button('Edit terms', 'order', row.id)}${evidence(row, 'orders')}</div></article>`;
}

export function vault(data) {
  return `<div class="bt-row">${button('+ Add Court Order', 'order')}${field('Search clauses', 'clauses', '', 'search')}</div>
    <small>All dates · Paste text to make scans and PDFs searchable. The latest active decree or modification sets the baseline.</small>
    ${data.orders.map(order).join('') || '<p>No orders stored.</p>'}`;
}
