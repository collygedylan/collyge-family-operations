import { icon } from '../ui/icons.js';
import { accounts, combined, syncLabel } from '../services/plaid-arvest.js';
import { openArvest } from '../services/plaid-arvest-client.js';

function balance(value, money) {
  return Number.isSafeInteger(value) ? money(value) : 'Unavailable';
}

export function balanceField(field, info, control, money) {
  const label = accounts[field] + (info.mask ? ' ••' + info.mask : '');
  const row = info.row;
  const details = row ? `<div class="hf-bank-values">
    <small>Available<strong>${balance(row.available_cents, money)}</strong></small>
    <small>Current<strong>${balance(row.current_cents, money)}</strong></small></div>` : '';
  const source = info.live ? 'Bank balance' : row ? 'Manual · last report above' : 'Manual balance';
  return `<div class="hf-account"><b>${label}</b>${details}
    ${control(field, info.ambiguous ? 'Manual · multiple matches' : source)}
    </div>`;
}

function action(name, symbol, text) {
  return `<button type="button" data-bank="${name}">${icon(symbol)} ${text}</button>`;
}

function actions(data, manual) {
  const link = action('link', 'bank', 'Link Arvest via Plaid');
  const check = action('status', 'refresh', 'Check status');
  if (!data?.configured) return check;
  const items = data.items;
  if (!items.length) return link;
  const reconnect = items.filter(item => item.status === 'login_required');
  const live = items.some(item => item.status === 'active');
  const buttons = reconnect.map((_, index) => action('link', 'refresh',
    'Reconnect Arvest' + (reconnect.length > 1 ? ' ' + (index + 1) : '')));
  if (live) buttons.push(action('sync', 'refresh', 'Sync Now'));
  const ping = live ? action('ping', 'bolt', 'Live Bank Ping') : '';
  const restore = manual.size ? action('restore', 'back', 'Use bank balances') : '';
  return buttons.join('') + `<details><summary>More</summary>
    <div class="hf-bank-tools">${ping}${restore}${link}${check}</div>
    ${live ? '<small>Live pings may incur a fee. One account connection per 15 minutes.</small>' : ''}
    </details>`;
}

function preview(root, money) {
  const values = {};
  for (const field of Object.keys(accounts)) {
    const input = root.querySelector(`[data-field="${field}"]`);
    values[field] = Math.round(input.valueAsNumber * 100);
  }
  root.querySelector('[data-combined]').textContent = balance(combined(values), money);
}

export function mountView(root, ctx) {
  const { bank, money, request } = ctx;
  const host = root.querySelector('[data-bank-bar]');
  host.innerHTML = `<div class="hf-bank-heading">${icon('bank', 20)}
      <div><small>Arvest Live Sync</small><strong>${syncLabel(bank.data)}</strong></div></div>
    <div class="hf-bank-tools">${actions(bank.data, bank.manual)}
      ${action('open', 'external', 'Open Arvest Go App')}</div><small aria-live="polite"></small>`;
  for (const [field, label] of Object.entries(accounts)) {
    const input = root.querySelector(`[data-field="${field}"]`);
    input.setAttribute('aria-label', label + ' balance in dollars');
  }
  const note = host.lastElementChild;
  note.textContent = bank.note;
  const reconnect = bank.data?.items?.filter(item => item.status === 'login_required') ?? [];
  const links = [...host.querySelectorAll('[data-bank=link]')];
  host.onclick = event => {
    const button = event.target.closest('button[data-bank]');
    if (!button || button.disabled) return;
    const command = button.dataset.bank;
    if (command !== 'open') return request(command, reconnect[links.indexOf(button)]?.id);
    try {
      openArvest();
    } catch {
      note.textContent = 'Unable to open Arvest Go. Check the app installation.';
    }
  };
  root.oninput = event => {
    if (Object.hasOwn(accounts, event.target.dataset.field)) preview(root, money);
  };
  root.onkeydown = event => {
    if (event.key === 'Enter' && Object.hasOwn(accounts, event.target.dataset.field)) event.target.blur();
  };
}
