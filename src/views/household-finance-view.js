import { accounts as bankAccounts, bankSession, combined, hydrateBalances, openingPlan } from '../services/plaid-arvest.js';
import { balanceField, mountView as mountArvest } from './household-finance-arvest.js';
import { icon } from '../ui/icons.js';
import { allocation, bridge, canOpen, createVault, lockVault, monthly, PlanInputError } from '../services/household-finance-store.js';
import { familySession } from './family-hub-client.js';

const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
const money = cents => usd.format(cents / 100);
const safe = text => String(text).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
const style = new URL('../styles/household-finance.css', import.meta.url).href;
const status = '<p role="status" aria-live="polite"></p>';
const lock = '<button data-lock>Lock vault</button>';

function field(plan, id, title) {
  return `<label>${title}
    <input data-field="${id}" type="number" inputmode="decimal" step=".01" required value="${(plan[id] / 100).toFixed(2)}">
  </label>`;
}

function tile(label, value, note) {
  return `<div class="hf-tile"><span>${label}</span><strong>${value}</strong><small>${note}</small></div>`;
}

function accounts(p, flow, matched) {
  const balance = id => balanceField(id, matched[id], (key, label) => field(p, key, label), money);
  const k = monthly(p);
  const payroll = p.schedule[0].done;
  return `<section class="hf-card">
    <h2>Checking &amp; paydays</h2>
    <small>Available balance is used first, then current. Edit a balance to override it for this session.
      Leaving the field saves your manual amount to the encrypted plan.</small>
    <div class="hf-grid">
      <button data-mode="pooled" aria-pressed="${p.pooled}">Pooled · ${money(p.average + p.school)}/mo</button>
      <button data-mode="split" aria-pressed="${!p.pooled}">Custom split / Dylan only</button>
    </div>
    ${p.pooled ? '' : field(p, 'split', 'School pay contributed monthly · $0 for Dylan only')}
    <div class="hf-grid">
      <div class="hf-tile">${balance('checking')}
        <small>Bills · ${money(p.floor)} floor</small>
        <button data-field="schedule:0" aria-pressed="${payroll}">${payroll ? icon('check') + ' Dec 30 posted' : 'Mark Dec 30 payroll posted'}</button>
      </div>
      <div class="hf-tile">${balance('weekly')}
        <small>Combined checking · all three</small><strong data-combined aria-live="polite">${money(combined(p))}</strong></div>
      <div class="hf-tile">${balance('partner')}
        ${field(p, 'transfer', 'Pre-Jan 15 bridge from Clarissa')}</div>
    </div>
    <p>Dylan · ${money(p.pay)}–${money(p.high)} on the 15th &amp; 30th · ${money(p.average)}/mo average<br>
      Clarissa · ${money(p.school)} near the 15th</p>
    <div class="hf-grid">
      ${tile('Monthly take-home', money(k.income), money(p.pay * 2 + k.share) + ' at lower pay')}
      ${tile('Fixed bills', money(p.fixed), money(p.slim) + ' slimmed')}
      ${tile('Kept subscriptions', money(k.kept), money(p.subscriptions - k.kept) + ' target savings')}
      ${tile('Weekly food & gas', money(p.cap), money(p.living) + ' monthly budget')}
      ${tile('Monthly surplus', money(k.conservative), money(k.optimized) + ' with slimmer bills')}
      ${tile('Bills vault · posted', money(flow.posted), 'Includes bridge funds and checked items')}
    </div>
  </section>`;
}

function entry(row, i) {
  const action = row.amount > 0 ? 'Post' : 'Mark paid';
  const verb = row.id === 'groceries' ? 'Set aside' : action;
  return `<div class="hf-entry">
    <div><b>${safe(row.date)}</b><br>${safe(row.title)}<small>${safe(row.detail)}</small></div>
    <div class="hf-amount">${money(row.amount)}
      <small class="${row.balance < 0 ? 'hf-danger' : ''}">${money(row.balance)} left</small></div>
    <button data-field="schedule:${i}" aria-pressed="${row.done}">${row.done ? icon('refresh') + ' Undo' : verb}</button>
  </div>`;
}

function timeline(plan, flow) {
  const before = flow.rows.filter(row => row.beforePayday).at(-1).balance;
  return `<section class="hf-card"><h2>32-day bridge · Dec 30 – Jan 30</h2>
    <div class="hf-banner">${money(flow.received)} in · ${money(flow.spent)} out
      <h3>${money(flow.balance)} – ${money(bridge(plan, plan.upper).balance)} ending</h3>
      ${money(plan.pay)}–${money(plan.upper)} per Dylan check
    </div>
    <p class="${flow.gap ? 'hf-danger' : ''}">${money(before)} before Jan 15 · ${money(flow.gap)} bridge needed</p>
    <small>Assumes Tinker on Jan 15. Food, gas and grouped subscriptions appear at period end. Earlier spending reduces available cash.</small>
    <div class="hf-row"><b>Dec 30 · Bills opening</b><strong>${money(plan.checking)}</strong></div>
    ${plan.transfer ? `<div class="hf-row">Bridge from Clarissa<strong>${money(plan.transfer)}</strong></div>` : ''}
    <small>Marking an item updates posted cash. Projection includes all rows.</small>
    ${flow.rows.map(entry).join('')}
  </section>`;
}

function savings(p) {
  const done = p.cuts.reduce((sum, cut) => sum + (cut.done ? cut.saving : 0), 0);
  const actions = p.cuts.map((row, i) => `<label class="hf-check">
    <input type="checkbox" data-field="cuts:${i}" ${row.done ? 'checked' : ''}>
    <span>${safe(row.title)}</span></label>`);
  return `<details data-settled><summary>DO NOT DOUBLE-PAY · settled or superseded</summary>
      <ul>${p.settled.map(item => `<li>${safe(item)}</li>`).join('')}</ul></details>
    <section class="hf-card"><h2>Keep everything, slim every bill</h2>
      <p>${money(p.subscriptions)} → ${money(monthly(p).kept)}/mo · ${money(done)} marked saved</p>
      <p>${money(p.subscriptions - monthly(p).kept)}/mo target savings · telecom estimates separate</p>
      ${p.kept.map(item => `<div class="hf-row"><span>${safe(item.name)}</span><b>${money(item.cost)}</b></div>`).join('')}
      ${actions.join('')}
    </section>`;
}

function farm(p, posted) {
  const a = allocation(p, posted);
  return `<section class="hf-card"><h2>Farm project budget</h2>
    <label class="hf-check"><input type="checkbox" data-field="reduced" ${p.reduced ? 'checked' : ''}>
      Use slimmed fixed bills</label>
    <p>${money(p.floor)} bills floor first · ${money(p.emergency)}/mo emergency goal</p>
    <div class="hf-grid">
      ${tile('Floor shortfall', money(a.shortfall), 'Based on posted cash')}
      ${tile('Emergency fund', money(a.savings), 'Monthly allocation')}
      ${tile('Available for projects', money(a.budget), 'Target $1,000–$1,350 per month')}
    </div>
    <div class="hf-grid">${field(p, 'block', 'Block 1 · planned')}${field(p, 'flowers', 'Flowerbeds · planned')}</div>
    <strong class="${a.left < 0 ? 'hf-danger' : ''}">${money(a.left)} remaining</strong>
    <label>Shared notes &amp; open questions<textarea data-field="notes" maxlength="3000" rows="5">${safe(p.notes)}</textarea></label>
  </section>`;
}

function render(root, saved, options) {
  const { bank, offline, request } = options;
  const { display, matched } = hydrateBalances(saved, bank);
  const plan = openingPlan(display, matched.checking.live);
  const flow = bridge(plan);
  const expanded = root.querySelector('[data-settled]')?.open;
  root.innerHTML = `<div class="hf-row hf-banner">
    <div><h2>Household Finance &amp; Turnaround</h2>${status}</div>${lock}</div>
    <section class="hf-card hf-bank" data-bank-bar></section>
    ${accounts(display, flow, matched)}${timeline(plan, flow)}${savings(plan)}${farm(plan, flow.posted)}`;
  root.querySelector('[data-settled]').open = Boolean(expanded);
  mountArvest(root, { bank, money, request });
  if (offline) disable(root, true);
  report(root, offline ? 'Encrypted cache · read only' : 'Encrypted household record verified');
}

function login(root, mode) {
  const first = mode.setup;
  root.innerHTML = `<form>
    <h2>Household Finance &amp; Turnaround</h2>
    <strong>${first ? 'Import Household Plan Seed (Text or JSON) &amp; Set Shared Passcode' : 'Unlock household vault'}</strong>
    ${first ? `<p>Choose a shared passphrase. Both phones need it. Lost passphrases cannot be recovered.</p>
      <label>Paste the entire household plan once
        <textarea name="plan" required rows="6" maxlength="30000" autocomplete="off" spellcheck="false"></textarea></label>` : ''}
    <label>Household passphrase<input type="password" name="code" autocomplete="off" minlength="12" required></label>
    ${first ? '<label>Repeat passphrase<input type="password" name="confirm" autocomplete="off" required></label>' : ''}
    <button type="submit">${first ? 'Encrypt & save' : 'Unlock'}</button>
    ${mode.resume ? '<button type="button" data-resume>Unlock this session</button>' : ''}
    ${status}
  </form>`;
  if (first) mountImport(root);
}

function mountImport(root) {
  const form = root.querySelector('form');
  root.innerHTML = `<section class="hf-card hf-intro">
    <h2>Household Finance &amp; Turnaround</h2>
    <button type="button" data-setup aria-haspopup="dialog">Import household plan</button>
    </section><dialog aria-label="Import household plan"></dialog>`;
  const dialog = root.querySelector('dialog');
  const cancel = document.createElement('button');
  cancel.type = 'button';
  cancel.textContent = 'Cancel';
  cancel.onclick = () => dialog.close();
  form.append(cancel);
  dialog.append(form);
  dialog.oncancel = event => {
    if (cancel.disabled) event.preventDefault();
  };
  dialog.onclose = () => {
    form.reset();
    form.querySelector('[role=status]').textContent = '';
  };
  root.querySelector('[data-setup]').onclick = () => dialog.showModal();
  dialog.showModal();
}

function report(root, text, error = false) {
  const line = root.querySelector('[role=status]');
  line.textContent = text;
  line.classList.toggle('hf-danger', error);
}

function disable(root, busy) {
  for (const element of root.querySelectorAll('input,textarea,button:not([data-lock],[data-bank=open])')) element.disabled = busy;
}

function credentials(form) {
  const data = new FormData(form);
  const code = data.get('code');
  if (data.has('confirm') && code !== data.get('confirm')) throw new PlanInputError('Passphrases must match.');
  return [code, data.get('plan')];
}

function wire(root, ctx, vault, mode, close) {
  let busy = false;
  let plan;
  const bank = bankSession(familySession(ctx.state.username), ctx.signal);
  const request = (command, id) => run(async () => {
    await bank.request(command, id);
    return plan;
  });
  const options = { bank, request, offline: mode.offline };
  async function run(task, field) {
    if (busy || ctx.signal.aborted) return;
    busy = true;
    report(root, 'Checking the encrypted record…');
    const note = root.querySelector('[data-bank-bar] [aria-live]');
    if (note) note.textContent = 'Working…';
    try {
      const result = task();
      disable(root, true);
      const next = await result;
      vault.check();
      if (!plan && !mode.offline) await bank.request('status');
      vault.check();
      if (Object.hasOwn(bankAccounts, field)) bank.manual.add(field);
      plan = next;
      render(root, plan, options);
      if (vault.cacheError()) report(root, 'Record verified · device cache unavailable', true);
    } catch (error) {
      if (ctx.signal.aborted) return;
      if (error.code === 403 || !canOpen(ctx.state.username) || ctx.state.username !== ctx.route.viewer) return close();
      if (plan) render(root, plan, options);
      else disable(root, false);
      const message = plan ? 'Save failed. Reload the vault before retrying.' : 'Check the passphrase, seed and connection.';
      report(root, error instanceof PlanInputError ? error.message : message, true);
      root.querySelector('[role=status]').scrollIntoView({ block: 'nearest' });
    } finally {
      busy = false;
    }
  }
  root.onsubmit = event => {
    event.preventDefault();
    run(() => vault.open(...credentials(event.target)));
  };
  root.onclick = event => {
    const button = event.target.closest('button');
    if (!button) return;
    const { field, mode, lock, resume } = button.dataset;
    if (lock !== undefined) return close();
    if (resume !== undefined) return run(() => vault.open());
    if (mode) return run(() => vault.edit('pooled', mode === 'pooled'));
    if (field) run(() => vault.edit(field, button.getAttribute('aria-pressed') !== 'true'));
  };
  root.onchange = ({ target }) => {
    if (!target.dataset.field) return;
    const value = target.type === 'checkbox' ? target.checked : target.value;
    run(() => vault.edit(target.dataset.field, value), target.dataset.field);
  };
}

function watchSession(root, ctx, close) {
  const options = { signal: ctx.signal };
  familySession(ctx.state.username).signal.addEventListener('abort', close, options);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) close();
  }, options);
  window.addEventListener('pagehide', close, options);
  window.addEventListener('cfo-sign-out', close, options);
  ctx.signal.addEventListener('abort', () => {
    root.replaceChildren();
    root.onsubmit = root.onclick = root.onchange = root.oninput = root.onkeydown = null;
  }, { once: true });
}

export async function mountView(root, ctx) {
  if (!canOpen(ctx.state.username) || ctx.route.viewer !== ctx.state.username || ctx.signal.aborted) return;
  const lifecycle = new AbortController();
  const signal = AbortSignal.any([ctx.signal, lifecycle.signal]);
  const scope = { ...ctx, signal };
  function close() {
    lockVault();
    lifecycle.abort();
    if (!ctx.signal.aborted) location.replace('#home');
  }
  try {
    const vault = createVault(scope);
    watchSession(root, scope, close);
    if (!document.querySelector('link[href="' + style + '"]')) {
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = style;
      document.head.append(link);
    }
    root.className = 'household-plan';
    root.textContent = 'Checking encrypted household records…';
    const mode = await vault.load();
    vault.check();
    login(root, mode);
    wire(root, scope, vault, mode, close);
  } catch (error) {
    if (signal.aborted) return;
    if (!canOpen(ctx.state.username) || ctx.route.viewer !== ctx.state.username) return close();
    root.textContent = 'Cannot verify the household record. Vault locked (' + error.name + ').';
  }
}
