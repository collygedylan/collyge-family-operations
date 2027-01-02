import { iconLabel } from '../ui/icons.js';
import { clearVaultPin, getVaultPin, householdLogin } from '../core/family-auth.js';
import { exportPlan, vaultCommand } from '../services/bank-csv-importer.js';
import {
  accountSelect, accountsPanel, button, card, element, feedPanel, ledgerPanel, mountView as mountBills, note, row
} from './household-bills-panel.js';

const labels = ['Accounts & Catch-Up', 'Bills & Auto-Match', '31-Day Ledger & Envelopes', 'Live Feed', 'Bank Connections'];
const messages = {
  vault_locked: 'Vault locked. Check the PIN or ask the owner to provision it. Wait 30 seconds after an incorrect PIN.',
  unauthorized: 'Sign in again with your authorized family login.',
  invalid_pin: 'Use 8–32 digits and a PIN different from the family passcode.',
  sharing_unsafe: 'Access blocked. The owner must remove sharing from the private database.',
  try_later: 'Please wait. PIN retries have a 30-second delay. Bank sync is limited to once per hour.',
  invalid_connection: 'Connect SimpleFIN Bridge first.',
  invalid_token: 'Check the SimpleFIN setup token.',
  simplefin_failed: 'Bridge request failed. Check owner permissions and the bank connection.',
  bank_feed_error: 'Check the account connections in SimpleFIN Bridge.',
  account_unmapped: 'Check your account suffixes or supply the SimpleFIN account IDs in your plan.',
  configure_accounts: 'Import three checking accounts with distinct four-digit suffixes.',
  duplicate_account: 'Check for duplicate account mappings.',
  missing_balance: 'Include a starting balance for each account without a bank balance.',
  invalid_amount: 'Check the amounts in your plan.',
  invalid_due_day: 'Use due days and recurring paydays from 1 to 31.',
  invalid_paydays: 'Check the paydays_json array.',
  unknown_account: 'Check the account suffixes in your plan.'
};

function styleSheet() {
  const style = element('style', '');
  style.textContent = [
    '.hh-stack,.hh-accounts,.hh-day{display:grid;gap:12px;grid-template-columns:minmax(0,1fr)}',
    '.hh-row{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px}',
    '.hh-day{gap:6px;padding:6px 0 12px;border-bottom:1px solid var(--edge)}',
    '.hh-day:last-child{border:0;padding-bottom:0}',
    '.hh-balance{font-size:clamp(24px,5vw,32px);line-height:1.1;letter-spacing:-.04em}',
    '.hh-lock{max-width:430px;margin:clamp(12px,6vh,64px) auto;border-top:3px solid var(--crimson-primary)}',
    '.hh-stack textarea{font-family:ui-monospace,monospace;min-height:140px;resize:vertical}',
    '.hh-stack .cfo-tab-bar button[aria-pressed=true]{background:linear-gradient(135deg,#dc2626,#991b1b)}',
    '.hh-stack .cfo-tab-bar button{flex-basis:155px;border-radius:14px}',
    '.hh-stack .cfo-tab-bar{border-radius:17px}',
    '.hh-stack form{display:grid;gap:12px}',
    '.hh-stack .cfo-progress-bar{margin:0}',
    '@media(min-width:820px){.hh-accounts{grid-template-columns:repeat(3,minmax(0,1fr))}}',
    '@media print{.hh-stack{display:none!important}}'
  ].join('\n');
  return style;
}

function field(title, name, type = 'password') {
  const node = element(type === 'textarea' ? 'textarea' : 'input', '');
  node.name = name;
  node.required = true;
  node.autocomplete = 'off';
  node.spellcheck = false;
  node.setAttribute('autocapitalize', 'none');
  if (type !== 'textarea') node.type = type;
  if (type === 'password' && name !== 'token') {
    node.inputMode = 'numeric';
    node.maxLength = 32;
  }
  return element('label', 'cfo-field', title, node);
}

function form(action, submit, ...fields) {
  const control = element('button', 'cfo-btn-primary', submit);
  control.type = 'submit';
  const node = element('form', '', ...fields, control);
  node.dataset.command = action;
  node.autocomplete = 'off';
  return node;
}

function lockedPanel() {
  const panel = card(
    element('span', 'cfo-pill', 'Private · Locked'),
    element('h2', '', 'Unlock household vault'),
    note('Only Dylan and Clarissa can open this workspace.'),
    form('unlock', 'Unlock vault', field('Vault PIN', 'pin')),
    element('details', '', element('summary', '', 'First-time PIN setup'),
      note('The owner must set CFO_HOUSEHOLD_VAULT_PIN_HASH in Apps Script properties first. Use a separate PIN. Change it in Bank Connections after unlocking.'))
  );
  panel.classList.add('hh-lock');
  return panel;
}

function planForm() {
  const fields = element('details', '', element('summary', '', 'Plan format'),
    note('Use arrays named Household_Accounts, Household_Bills, Household_Transfers, Household_Envelopes and Household_Catchup.'),
    note('Accounts need account_id, label, last4 as four digits of text, starting_balance and min_safe_floor. Use paydays_json with day numbers to split base_monthly_payroll_in or objects with day or date and amount.'),
    note('Bills use bill_id, name, due_day, expected_amount, expected_account_last4, match_keywords and tolerance_pct. Separate keywords with commas.'),
    note('Transfers use transfer_id, label, due_day, from_last4, to_last4 and amount.'),
    note('Envelopes use envelope_id, name, account_last4, weekly_cap and match_keywords. Catch-up entries use queue_id, due_date (YYYY-MM-DD), biller, amount, account_last4 and required_action.'));
  return card(element('h3', '', 'Private Household Plan'),
    note('Import merges by ID. Omitted rows stay in Sheets. Your download includes private financial details. Keep it secure.'),
    fields, form('plan', 'Import private plan', field('Paste plan JSON', 'text', 'textarea')),
    button('Export private JSON', 'export'));
}

function connectionsPanel({ connected, plan }) {
  const connect = element('a', '', 'Open SimpleFIN Bridge');
  connect.href = 'https://bridge.simplefin.org/simplefin/create';
  connect.target = '_blank';
  connect.rel = 'noopener noreferrer';
  const bridge = card(row(element('h3', '', 'SimpleFIN Bridge'), element('span', 'cfo-pill', connected ? 'Linked' : 'Not linked')),
    note('Read-only · 30 days of posted transactions. Sync at most once an hour. Reconnecting replaces the saved connection.'),
    connect, form('connect', connected ? 'Replace connection' : 'Connect bank', field('One-time setup token', 'token')));
  if (connected && plan.accounts.length) bridge.append(button('Sync banks', 'sync'));
  const csv = card(element('h3', '', 'Arvest CSV'), note('Include the header row. CSV imports transactions only. Avoid overlapping bank feeds.'));
  if (plan.accounts.length) {
    csv.append(form('csv', 'Import and match', element('label', '', 'Checking account', accountSelect(plan.accounts)),
      field('Paste Arvest CSV', 'text', 'textarea')));
  } else csv.append(note('Import your account plan first.'));
  const pin = card(element('h3', '', 'Change vault PIN'),
    form('rotate', 'Set new PIN', field('Current PIN', 'current'), field('New PIN · 8–32 digits', 'next'), field('Repeat new PIN', 'confirmation')));
  return element('div', 'cfo-grid-2', planForm(), bridge, csv, pin);
}

function downloadPlan(plan) {
  const file = new Blob([exportPlan(plan)], { type: 'application/json' });
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.download = 'private-household-plan.json';
  link.href = url;
  link.click();
  URL.revokeObjectURL(url);
}

function bodyFor(view) {
  const { data, tab, selected, limit } = view;
  if (tab === 4) return connectionsPanel(data);
  if (data.plan.accounts.length !== 3) {
    return card(element('h2', '', 'Set up checking accounts'),
      note('Paste your private plan to add three checking accounts and their bills, envelopes and transfers.'),
      button('Open Bank Connections', 'tab', '4'));
  }
  if (tab === 0) return accountsPanel(data);
  if (tab === 2) return ledgerPanel(data, selected);
  if (tab === 3) return feedPanel(data, limit);
  const section = element('div', '');
  mountBills(section, data);
  return section;
}

function render(view) {
  const { root, data } = view;
  if (!data) return root.replaceChildren(lockedPanel());
  const tabs = element('div', 'cfo-tab-bar');
  tabs.setAttribute('aria-label', 'Banking sections');
  for (const [index, label] of labels.entries()) {
    const item = button(label, 'tab', String(index));
    iconLabel(item, ['bank', 'list', 'calendar', 'wallet', 'refresh'][index], label);
    item.setAttribute('aria-pressed', String(index === view.tab));
    tabs.append(item);
  }
  const controls = row(element('span', 'cfo-pill safe', 'Unlocked · ' + data.cycle),
    row(button('Refresh', 'refresh'), button('Lock vault', 'lock')));
  root.replaceChildren(controls, tabs, bodyFor(view));
}

function lock(view) {
  view.pending?.abort();
  clearVaultPin();
  view.data = null;
  view.tab = 0;
  view.selected = '';
  view.limit = 40;
  view.status.textContent = '';
  render(view);
  if (view.pending) busy(view, true);
}

function explain(error) {
  if (error instanceof SyntaxError) return 'Invalid JSON. Check the plan and payroll arrays.';
  if (error instanceof TypeError || error.name === 'TimeoutError') return 'Could not load data. Check the connection and plan format.';
  return messages[error.message] || error.message;
}

function busy(view, value) {
  view.root.setAttribute('aria-busy', String(value));
  for (const control of view.root.querySelectorAll('button,input,textarea,select')) {
    if (control.dataset.command !== 'lock') control.disabled = value;
  }
}

async function run(view, action, input) {
  if (view.pending || view.signal.aborted) return;
  view.pending = new AbortController();
  const signal = AbortSignal.any([view.signal, view.pending.signal]);
  busy(view, true);
  view.status.dataset.error = 'false';
  view.status.textContent = action === 'unlock' ? 'Checking vault access…' : 'Updating the private vault…';
  try {
    const data = await vaultCommand(action, input, signal);
    if (signal.aborted) return;
    view.data = data;
    render(view);
    view.status.textContent = data.message || 'Vault refreshed · automatic matching complete.';
  } catch (error) {
    if (signal.aborted) return;
    if (!view.data || !getVaultPin() || ['unauthorized', 'vault_locked', 'sharing_unsafe'].includes(error.message)) lock(view);
    view.status.dataset.error = 'true';
    view.status.textContent = explain(error);
  } finally {
    if (view.pending.signal.aborted) clearVaultPin();
    view.pending = null;
    busy(view, false);
  }
}

function navigate(view, { command, value }) {
  if (command === 'lock') return lock(view);
  if (view.pending) return;
  if (!view.data || !getVaultPin()) return lock(view);
  if (command === 'export') return downloadPlan(view.data.plan);
  if (command === 'tab') view.tab = Number(value);
  else if (command === 'account') view.selected = value;
  else if (command === 'more') view.limit += 40;
  else return run(view, command, {});
  view.status.textContent = '';
  render(view);
  if (command === 'tab') view.root.querySelector('[aria-pressed=true]')?.focus({ preventScroll: true });
}

function submit(view, event) {
  event.preventDefault();
  const form = event.target;
  const input = { ...form.dataset, ...Object.fromEntries(new FormData(form)) };
  for (const password of form.querySelectorAll('input[type=password]')) password.value = '';
  return run(view, input.command, input);
}

export function mountView(container, ctx) {
  const login = householdLogin();
  if (!login || login.username !== ctx.state?.username) {
    location.replace('#home');
    return;
  }
  const status = element('div', '');
  status.setAttribute('role', 'status');
  const root = element('div', 'hh-stack');
  const view = { root, status, signal: ctx.signal, tab: 0, limit: 40 };
  container.replaceChildren(styleSheet(), status, root);
  root.onclick = event => {
    const clicked = event.target.closest('button[data-command]');
    if (clicked) navigate(view, clicked.dataset);
  };
  root.onsubmit = event => submit(view, event);
  ctx.signal.addEventListener('abort', () => {
    view.data = null;
    container.replaceChildren();
  }, { once: true });
  window.addEventListener('pagehide', () => lock(view), { signal: ctx.signal });
  render(view);
  if (getVaultPin()) return run(view, 'unlock', {});
}
