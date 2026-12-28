import { auth, requireWrite, savedLogin, isHouseholdFinanceAuthorized } from './family-auth.js';
import { privateVaultSync, readVaultTables, uploadEvidence, retrieveEvidence } from '../services/private-vault-sync.js';
import { newId } from './uuid.js';

const tables = {
  accounts: 'personal_finance_accounts', ledger: 'personal_finance_ledger', recurring: 'personal_finance_recurring'
};

function parseCents(value, allowNegative) {
  if (!/^-?\d{1,10}(?:\.\d{1,2})?$/.test(value)) throw Error('Enter an amount with up to two decimal places.');
  const cents = Math.round(Number(value) * 100);
  if (!allowNegative && cents <= 0) throw Error('Enter an amount greater than zero.');
  return cents;
}

export function balances(data) {
  const totals = new Map(data.accounts.map(row => [row.id, row.cents]));
  for (const row of data.ledger) {
    const delta = row.type === 'Income' ? row.cents : -row.cents;
    totals.set(row.account, totals.get(row.account) + delta);
  }
  return data.accounts.map(account => ({ ...account, balance: totals.get(account.id) }));
}

function entry(data, key, form, username) {
  const name = String(form.get('name') || '').trim();
  if (!name || name.length > 120) throw Error('Enter a short name.');
  const cents = parseCents(form.get('amount'), key === 'accounts');
  const row = { id: newId(), logged_by: username, created_at: new Date().toISOString(), name, cents };
  if (key === 'accounts') return row;
  const account = form.get('account');
  if (!data.accounts.some(item => item.id === account)) throw Error('Choose an account.');
  if (key === 'recurring') {
    const day = Number(form.get('day'));
    if (!Number.isInteger(day) || day < 1 || day > 31) throw Error('Choose a due day from 1 to 31.');
    return { ...row, account, day };
  }
  const date = form.get('date');
  const type = form.get('type');
  if (!['Income', 'Bill', 'Expense'].includes(type) || !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw Error('Check the date and type.');
  return { ...row, account, type, date };
}

export async function financeStore(username, signal, vault = privateVaultSync(auth)) {
  const check = () => {
    signal.throwIfAborted();
    if (!isHouseholdFinanceAuthorized(username) || savedLogin()?.username !== username) throw Error('FORBIDDEN');
  };
  check();
  let snapshot = await readVaultTables(vault, tables, signal);
  return {
    read() {
      check();
      return snapshot;
    },
    async refresh() {
      check();
      snapshot = await readVaultTables(vault, tables, signal);
    },
    attachment(id) {
      check();
      return retrieveEvidence(vault, 'personal_finance', id);
    },
    async save(key, form) {
      check();
      requireWrite('personal-finance');
      if (snapshot.offline || !Object.hasOwn(tables, key)) throw Error('Refresh online before saving.');
      const row = entry(snapshot.data, key, form, username);
      row.attachment = await uploadEvidence(vault, 'personal_finance', form.get('file'));
      signal.throwIfAborted();
      const receipt = await vault.write(tables[key], [row]);
      if (receipt.written !== 1) throw Error('Save not confirmed. Refresh to check.');
      snapshot.data[key].push(row);
    }
  };
}
