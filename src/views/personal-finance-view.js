import { balances, financeStore } from '../core/personal-finance.js';
import { central } from '../core/boston-dates.js';
import { button, dollars, esc, field, file, form, select, download } from '../ui/boston-fields.js';

const tabs = { accounts: 'Accounts', ledger: 'Ledger', recurring: 'Monthly bills' };

function addForm(key, accounts) {
  const account = key === 'accounts';
  if (!account && !accounts.length) return '<p>Add an account first to start tracking transactions and bills.</p>';
  let content = field(account ? 'Account name' : 'Description', 'name', '', 'text', 'maxlength="120" required');
  content += field(account ? 'Opening balance ($)' : 'Amount ($)', 'amount', '', 'number', 'required step="0.01"');
  if (!account) content += select('Account', 'account', accounts.map(row => [row.id, row.name]));
  if (key === 'ledger') {
    content += select('Type', 'type', ['Expense', 'Bill', 'Income']);
    content += field('Date', 'date', central().slice(0, 10), 'date', 'required');
  }
  if (key === 'recurring') content += field('Day due each month', 'day', 1, 'number', 'min="1" max="31" required');
  return form(key, content + file('Receipt or statement'), 'Save');
}

function summary(accounts, bills) {
  const balance = accounts.reduce((total, item) => total + item.balance, 0);
  const monthly = bills.reduce((total, item) => total + item.cents, 0);
  return '<div class="pf-totals"><article>Combined balance<strong>' + dollars(balance) +
    '</strong></article><article>Monthly bills<strong>' + dollars(monthly) + '</strong></article></div>';
}

function record(row, accounts) {
  const account = accounts.find(item => item.id === row.account)?.name;
  const detail = row.day ? 'Due on day ' + row.day : [row.type, row.date].filter(Boolean).join(' · ');
  const label = account ? account + ' · ' + detail : 'Opening balance ' + dollars(row.cents);
  const attachment = row.attachment ? button('Download attachment', 'download', row.attachment) : '';
  const debit = row.type === 'Expense' || row.type === 'Bill';
  return '<article class="pf-line"><div><b>' + esc(row.name) + '</b><small>' + esc(label) + '</small></div>' +
    '<strong>' + dollars(row.balance ?? (debit ? -row.cents : row.cents)) + '</strong>' + attachment + '</article>';
}

function render(view, message = '') {
  const { root, key, store } = view;
  const { data, offline } = store.read();
  const accounts = balances(data);
  const rows = key === 'accounts' ? accounts : [...data[key]];
  if (key === 'ledger') rows.sort((a, b) => b.date.localeCompare(a.date));
  if (key === 'recurring') rows.sort((a, b) => a.day - b.day);
  const choices = Object.entries(tabs).map(([id, name]) => button(name, 'section', id, 'aria-pressed="' + (key === id) + '"'));
  const info = offline ? 'Offline copy · Refresh to save changes.' : message || 'Private cloud';
  root.innerHTML = summary(accounts, data.recurring) + '<nav aria-label="Personal finance">' + choices.join('') + '</nav>' +
    '<div class="bt-row"><small role="status">' + esc(info) + '</small>' + button('Refresh', 'refresh') + '</div>' +
    (offline ? '' : addForm(key, accounts)) + rows.map(row => record(row, accounts)).join('') +
    (key === 'recurring' ? '<small>Monthly bills are forecasts. Record payments in the ledger to update balances.</small>' : '');
}

async function act(view, action, value) {
  if (view.busy) return;
  view.busy = true;
  const status = view.root.querySelector('[role=status]');
  status.textContent = 'Working…';
  try {
    if (action === 'section') view.key = value;
    if (action === 'save') await view.store.save(view.key, value);
    if (action === 'refresh') await view.store.refresh();
    if (action === 'download') {
      const blob = await view.store.attachment(value);
      if (view.root.isConnected) download(blob, value);
      status.textContent = 'Attachment downloaded.';
      return;
    }
    render(view, action === 'save' ? 'Saved to private cloud.' : '');
  } catch (error) {
    status.textContent = error.message;
  } finally {
    view.busy = false;
  }
}

export async function mountView(root, { route, signal }) {
  root.className = 'bt pf';
  root.textContent = 'Opening private accounts…';
  const store = await financeStore(route.viewer, signal);
  const view = { root, store, key: 'accounts' };
  root.onclick = event => {
    const button = event.target.closest('[data-act]');
    if (button) act(view, button.dataset.act, button.dataset.value);
  };
  root.onsubmit = event => {
    event.preventDefault();
    act(view, 'save', new FormData(event.target));
  };
  render(view);
}
