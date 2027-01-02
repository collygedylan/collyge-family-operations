import { chromeLabel } from '../ui/icons.js';
import { dueDate, enabled, paid } from '../engine/bill-auto-matcher.js';
import { openingBalance } from '../engine/cashflow-ledger-engine.js';

const currency = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
const money = value => currency.format(value);
const mask = last => '•• ' + last;

export function element(tag, className, ...children) {
  const node = document.createElement(tag);
  node.className = className;
  node.append(...children);
  return node;
}

export const note = text => element('p', '', text);
export const card = (...children) => element('article', 'cfo-card', ...children);
export const row = (...children) => element('div', 'hh-row', ...children);
const heading = text => element('h3', '', text);
const badge = (text, ok) => element('span', ok ? 'cfo-pill safe' : 'cfo-pill', text);
const strong = text => element('strong', '', text);
const metric = (label, amount) => element('div', '', element('span', '', label), strong(money(amount)));

export function button(text, action, value = '') {
  const node = element('button', 'cfo-btn-secondary', text);
  node.type = 'button';
  node.dataset.command = action;
  node.dataset.value = value;
  return node;
}

export function accountSelect(accounts, selected) {
  const node = element('select', '');
  node.name = 'last4';
  node.required = true;
  node.setAttribute('aria-label', 'Checking account');
  for (const account of accounts) {
    const option = new Option((account.label || 'Checking') + ' · ' + mask(account.last4), account.last4);
    option.selected = account.last4 === selected;
    node.add(option);
  }
  return node;
}

function manual(group, id, accounts, suffix) {
  const form = element('form', 'hh-row');
  Object.assign(form.dataset, { command: 'paid', group, id });
  if (group !== 'transfers') form.append(element('label', '', 'Paid from', accountSelect(accounts, suffix)));
  const submit = element('button', 'cfo-btn-secondary', group === 'transfers' ? 'Mark transferred' : 'Mark paid');
  submit.type = 'submit';
  form.append(submit);
  return element('details', '', element('summary', '', 'Record manually'), form);
}

function risk(account) {
  return badge(chromeLabel(account.status), !account.shortfall);
}

function accountCard(account) {
  const live = account.live_balance !== '' && account.live_balance != null;
  const amount = live ? account.live_balance : account.starting_balance;
  const updated = account.balance_updated_at ? new Date(account.balance_updated_at).toLocaleString() : '';
  const info = card(
    row(heading(account.label || 'Checking'), badge(mask(account.last4))),
    note([account.owner, live ? 'Bank balance' : 'Starting balance'].filter(Boolean).join(' · ')),
    element('strong', 'hh-balance', money(amount)),
    note(live ? 'Available ' + money(account.available_balance === '' ? amount : account.available_balance ?? amount) : 'Bank balance unavailable'),
    row(risk(account), strong(money(account.availableToSpend) + ' to spend')),
    note('Floor ' + money(account.min_safe_floor || 0) + ' · 31-day low ' + money(account.min31DayBalance))
  );
  if (account.shortfall) info.append(badge('Cover ' + money(account.shortfall) + ' by ' + account.firstRisk));
  if (updated) info.append(element('small', '', 'Bank update · ' + updated));
  return info;
}

function catchupCard(item, accounts) {
  const tile = card(
    row(heading(item.biller), strong(money(item.amount))),
    note('Due ' + item.due_date + ' · ' + mask(item.account_last4)),
    note(item.required_action || item.status || 'Payment needed')
  );
  if (paid(item)) tile.append(badge('Paid ' + item.paid_date + ' · ' + mask(item.paid_by_last4), true));
  else tile.append(manual('catchup', item.queue_id, accounts, item.account_last4));
  return tile;
}

export function accountsPanel({ ledger, plan }) {
  const queue = [...plan.catchup].sort((a, b) => a.due_date.localeCompare(b.due_date));
  const unpaid = queue.filter(item => !paid(item));
  const settled = queue.filter(item => paid(item));
  const result = element('div', 'hh-stack',
    row(heading('Checking accounts'), button('Sync banks', 'sync')),
    element('div', 'hh-accounts', ...ledger.accounts.map(accountCard)),
    row(heading('Urgent Catch-Up Queue'), badge(String(unpaid.length) + ' open', !unpaid.length))
  );
  if (!unpaid.length) result.append(card(note('No outstanding catch-up items.')));
  for (const item of unpaid) result.append(catchupCard(item, plan.accounts));
  if (settled.length) result.append(element('details', '', element('summary', '', 'Resolved · ' + settled.length),
    element('div', 'hh-stack', ...settled.map(item => catchupCard(item, plan.accounts)))));
  return result;
}

function billCard(bill, accounts, cycle) {
  const complete = paid(bill, cycle);
  const tile = card(
    row(heading(bill.name), strong(money(bill.expected_amount))),
    note('Due ' + dueDate(cycle, bill.due_day) + ' · ' + mask(bill.expected_account_last4) + ' · ' + (bill.autopay_method || 'Unspecified method'))
  );
  if (complete) {
    tile.append(badge(bill.paid_status.replaceAll('_', ' '), true),
      note([bill.paid_date, mask(bill.paid_by_last4), money(bill.paid_amount)].join(' · ')));
    if (bill.mismatch_note) tile.append(badge(bill.mismatch_note));
  } else {
    tile.append(badge('Unpaid'), manual('bills', bill.bill_id, accounts, bill.expected_account_last4));
  }
  return tile;
}

function billsPanel({ plan, cycle }) {
  const bills = plan.bills.filter(enabled).sort((a, b) => a.due_day - b.due_day);
  const open = bills.filter(bill => !paid(bill, cycle));
  const complete = bills.filter(bill => paid(bill, cycle));
  const result = element('div', 'hh-stack',
    row(heading(cycle + ' · ' + complete.length + ' of ' + bills.length + ' paid'), button('Run auto-match', 'refresh')),
    note('Posted debits across all accounts · within 8 days of the due date and the bill’s amount tolerance.'),
    element('div', 'cfo-grid-2', ...[...open, ...complete].map(bill => billCard(bill, plan.accounts, cycle)))
  );
  if (!bills.length) result.append(note('Add bills through Private Household Plan in Bank Connections.'));
  result.append(heading('Pre-8:30 AM transfers'));
  if (!plan.transfers.length) result.append(note('No scheduled transfers.'));
  for (const transfer of plan.transfers) {
    const tile = card(row(heading(transfer.label || 'Transfer'), strong(money(transfer.amount))),
      note(dueDate(cycle, transfer.due_day) + ' · ' + mask(transfer.from_last4) + ' → ' + mask(transfer.to_last4)));
    if (paid(transfer, cycle)) tile.append(badge('Transferred', true));
    else tile.append(manual('transfers', transfer.transfer_id, []));
    result.append(tile);
  }
  return result;
}

function bucketCard(bucket) {
  const meter = element('progress', 'cfo-progress-bar');
  meter.max = Number(bucket.weekly_cap) || 1;
  meter.value = bucket.spent;
  meter.setAttribute('aria-label', bucket.name + ' spending');
  const label = bucket.remaining < 0 ? ' over' : ' left';
  return card(row(heading(bucket.name), badge(money(Math.abs(bucket.remaining)) + label, bucket.remaining >= 0)),
    meter, note(mask(bucket.account_last4) + ' · ' + money(bucket.spent) + ' of ' + money(bucket.weekly_cap)));
}

function daily(day) {
  const item = element('div', 'hh-day', row(strong(day.date), strong(money(day.balance))));
  for (const event of day.movements) item.append(row(note(event.label), note(money(event.amount))));
  if (day.below) item.append(badge('Below floor · low ' + money(day.low)));
  return item;
}

export function ledgerPanel({ ledger }, selected) {
  const account = ledger.accounts.find(a => a.last4 === selected) || ledger.accounts[0];
  const tabs = element('div', 'cfo-tab-bar');
  for (const item of ledger.accounts) {
    const tab = button(mask(item.last4), 'account', item.last4);
    tab.setAttribute('aria-pressed', String(item === account));
    tabs.append(tab);
  }
  const buckets = ledger.envelopes.filter(item => item.account_last4 === account.last4);
  const metrics = element('div', 'cfo-metric-grid',
    metric('Opening', openingBalance(account)), metric('31-day low', account.min31DayBalance),
    metric('Ending', account.endingBalance), metric('Available to spend', account.availableToSpend));
  const section = element('div', 'hh-stack', tabs,
    row(heading(account.label || 'Checking'), risk(account)), metrics);
  if (account.shortfall) section.append(badge('First risk ' + account.firstRisk + ' · need up to ' + money(account.shortfall)));
  section.append(heading('Weekly envelopes · Mon–Sun'));
  if (!buckets.length) section.append(note('No weekly caps on this account.'));
  section.append(...buckets.map(bucketCard), heading('31-day projection'),
    note('Starts at the lower bank balance or the starting balance. Overdue items and the remaining weekly caps are reserved today. Live balances assume today’s pay has posted.'),
    card(...account.days.map(daily)));
  return section;
}

function feedItem(tx, plan) {
  const bill = plan.bills.find(item => item.bill_id === tx.matched_bill_id);
  const bucket = plan.envelopes.find(item => item.envelope_id === tx.envelope_bucket);
  const status = /^(true|1|yes)$/i.test(tx.pending) ? 'Pending' : 'Posted';
  const detail = [tx.posted_date, mask(tx.account_last4), status, tx.source].join(' · ');
  const tile = element('div', 'hh-day', row(strong(tx.payee || tx.description), strong(money(tx.amount))), note(detail));
  if (tx.payee && tx.description !== tx.payee) tile.append(note(tx.description));
  if (tx.matched_bill_id || bucket) tile.append(badge(bill?.name || bucket?.name || 'Matched', true));
  return tile;
}

export function feedPanel({ plan }, limit) {
  const sorted = [...plan.transactions].sort((a, b) => b.posted_date.localeCompare(a.posted_date));
  const section = element('div', 'hh-stack', row(heading('Transactions · ' + sorted.length), button('Sync banks', 'sync')));
  if (!sorted.length) section.append(note('Sync your bank or paste an Arvest CSV in Bank Connections.'));
  else section.append(card(...sorted.slice(0, limit).map(tx => feedItem(tx, plan))));
  if (limit < sorted.length) section.append(button('Show more', 'more'));
  return section;
}

export function mountView(container, ctx) {
  container.replaceChildren(billsPanel(ctx));
}
