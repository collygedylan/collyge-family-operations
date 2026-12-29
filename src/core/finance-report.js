const normalize = key => key.trim().toLowerCase().replace(/[ _-]/g, '');

function record(row) {
  if (!row || typeof row !== 'object' || Array.isArray(row)) throw Error('Expected a finance row.');
  return Object.fromEntries(Object.entries(row).map(([key, value]) => [normalize(key), value]));
}

function rows(input) {
  if (!Array.isArray(input)) throw Error('Expected a finance table.');
  if (!Array.isArray(input[0])) return input.map(record);
  const [names, ...data] = input;
  if (!names.every(name => typeof name === 'string')) throw Error('Invalid finance header.');
  return data.map(values => record(Object.fromEntries(names.map((name, index) => [name, values[index]]))));
}

function cents(value) {
  if (Number.isFinite(value)) {
    const rounded = Math.round(Math.abs(value) * 100);
    if (Number.isSafeInteger(rounded)) return Math.sign(value) * rounded;
    throw Error('Invalid currency in private source.');
  }
  const text = String(value).trim().replace(/[$,\s]/g, '').replace(/^\((.+)\)$/, '-$1');
  if (!/^[+-]?\d+(?:\.\d{1,2})?$/.test(text)) throw Error('Invalid currency in private source.');
  return cents(Number(text));
}

function dateKey(value) {
  if (typeof value === 'number' && value > 0 && value < 100000) return Math.round((value - 25569) * 86400000);
  const time = Date.parse(value);
  if (!Number.isFinite(time)) throw Error('Invalid date in private source.');
  return time;
}

function accountName(row) {
  const name = String(row.account || row.accountname || row.name || '').trim();
  if (!name) throw Error('Account name missing.');
  return name;
}

function balances(accounts, history) {
  const latest = new Map();
  for (const row of [...accounts, ...history]) {
    const name = accountName(row);
    const id = String(row.accountid || name);
    const prior = latest.get(id);
    const date = row.date ? dateKey(row.date) : 0;
    const type = String(row.subtype || row.accounttype || row.type || prior?.type || '');
    const value = row.balance ?? row.currentbalance;
    if (prior && prior.date > date && prior.amount != null) continue;
    if (value == null || value === '') {
      if (!prior) latest.set(id, { name, type, date });
      continue;
    }
    latest.set(id, { name, type, date, amount: cents(value) });
  }
  return [...latest.values()].filter(item => item.amount != null);
}

function transaction(row) {
  const name = accountName(row);
  const category = String(row.category || 'Uncategorized');
  const group = /\bfarm\b/i.test([row.group, row.categorygroup, category, name].join(' ')) ? 'Farm' : 'Household';
  const institution = String(row.institution || row.bank || '');
  return { name, date: dateKey(row.date), description: String(row.description || row.merchant || category),
    category, group, amount: cents(row.amount), institution };
}

export function financeReport(source) {
  const data = record(source);
  if (!Array.isArray(data.accounts) && !Array.isArray(data.balancehistory)) throw Error('Accounts or Balance History missing.');
  const accounts = balances(rows(data.accounts ?? []), rows(data.balancehistory ?? []));
  const transactions = rows(data.transactions).map(transaction).sort((a, b) => b.date - a.date);
  const groups = ['Farm', 'Household'].map(name => {
    const totals = new Map();
    let net = 0;
    for (const row of transactions) {
      if (row.group !== name) continue;
      net += row.amount;
      totals.set(row.category, (totals.get(row.category) || 0) + row.amount);
    }
    return { name, net, totals: [...totals] };
  });
  const recent = transactions.filter(row => !row.institution || /arvest/i.test(row.institution)).slice(0, 15);
  return { accounts, groups, recent };
}

export function sampleReport() {
  return financeReport({
    Accounts: [{ Account: 'Arvest Checking', Balance: 2450.25 }, { Account: 'Arvest Savings', Balance: 6200 }],
    Transactions: [
      { Date: '2026-12-12', Account: 'Arvest Checking', Description: 'Feed store', Category: 'Farm supplies', Amount: -87.50 },
      { Date: '2026-12-13', Account: 'Arvest Checking', Description: 'Market', Category: 'Groceries', Amount: -64.12 }
    ]
  });
}
