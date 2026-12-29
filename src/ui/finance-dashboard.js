import { escapeText as esc } from './family-feed.js';

const dollars = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
const money = value => dollars.format(value / 100);
const dates = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeZone: 'UTC' });

function accountCard(row) {
  const kind = row.type && !row.name.toLowerCase().includes(row.type.toLowerCase()) ? row.type : '';
  const date = row.date ? 'As of ' + dates.format(row.date) : '';
  return `<article><span>${esc(row.name)}</span><strong>${money(row.amount)}</strong>
    <small>${esc(kind)} ${date}</small></article>`;
}

function activity(row) {
  return `<li><div>${esc(row.description)}<small>${dates.format(row.date)} · ${esc(row.name)} · ${esc(row.category)}</small></div>
    <b>${money(row.amount)}</b></li>`;
}

function categories(group) {
  const details = group.totals.map(([key, amount]) => `<li><span>${esc(key)}</span><b>${money(amount)}</b></li>`);
  return `<article><span>${group.name}</span><strong>${money(group.net)}</strong><ul>${details.join('')}</ul></article>`;
}

export function dashboard(report, sample) {
  if (!report) return '';
  const accounts = report.accounts.map(accountCard).join('') || '<p>No balances reported.</p>';
  const transactions = report.recent.map(activity).join('') || '<li>No recent transactions.</li>';
  return `<p class="hub-source">${sample ? 'Sample preview · Fictional data' : 'Private Sheets · Read only'}</p>
    <h2>Balances</h2><div class="hub-grid">${accounts}</div>
    <section class="hub-panel"><h2>Recent Arvest transactions</h2><ul>${transactions}</ul></section>
    <h2>Net by category</h2><p>All supplied transactions. Categories and accounts marked Farm are grouped together.</p>
    <div class="hub-grid">${report.groups.map(categories).join('')}</div>`;
}

export function pinScreen(setup) {
  const field = name => `<input type="password" required name="${name}" inputmode="numeric"
    pattern="[0-9]{4}" maxlength="4" minlength="4" autocomplete="off">`;
  return `<section class="hub-panel hub-pin"><h2>${setup ? 'Set your Admin PIN' : 'Finance locked'}</h2>
    <p>Use a four-digit PIN for this profile on this device. Finance locks when you leave or after five minutes.</p>
    <form data-pin><label>Admin PIN${field('pin')}</label>
    ${setup ? '<label>Confirm PIN' + field('confirm') + '</label>' : ''}
    <button>${setup ? 'Set PIN and unlock' : 'Unlock Finance'}</button></form><p role="status"></p></section>`;
}

export function accountScreen({ configured, sample, report }) {
  const actions = configured ? '<button data-refresh>Refresh</button><button data-forget>Disconnect on this device</button>' : '';
  const setup = `<section class="hub-panel"><h2>Connect private Sheets</h2>
    <p>Use a separate, access-protected Apps Script JSON link with Accounts or Balance History and Transactions. Never publish your banking sheet.</p>
    <form data-source><label>Private Apps Script URL<input name="url" type="password" inputmode="url" autocomplete="off"
      required placeholder="https://script.google.com/macros/s/…/exec"></label><button>Connect</button></form>
    <button data-sample aria-pressed="${Boolean(sample)}">${sample ? 'Hide sample' : 'Preview sample'}</button></section>`;
  return `<div class="hub-actions"><button data-lock>Lock</button><button data-arvest>Open Arvest Online</button>${actions}</div>
    <p role="status"></p>${configured ? '' : setup}${dashboard(report, sample)}`;
}
