import { icon, iconLabel, chromeLabel } from '../ui/icons.js';
import { selfFundingPlan, buyingLimit, recordPurchase } from '../engine/self-funding-phase-engine.js';
import { getSnapshot, subscribe } from '../core/cfo-data-client.js';
import { systems, shoppingList, shoppingCsv } from '../core/homestead-master-bom.js';
import { holidayPlan, toteCodes } from '../core/holiday-decor-catalog.js';

const currency = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
const money = cents => currency.format(cents / 100);
const number = value => value.toLocaleString('en-US');

const styles = `
.bom {display:grid;gap:14px;grid-template-columns:minmax(0,1fr);color:#faf6f6}
.bom :is(h3,h4,p,dl,dd) {margin:0}
.bom :is(p,small,dt,label) {line-height:1.45;color:#cfc2c6}
.bom .cfo-kpi-strip {display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px}
.bom dl>div,.bom article,.bom .bm-head {min-width:0;border:1px solid #493038;border-radius:14px;padding:13px;background:#171318}
.bom dl>div {background:linear-gradient(145deg,#330f17,#151116)}
.bom dt,.bom .bm-eyebrow {font-size:11px;text-transform:uppercase;letter-spacing:.07em;font-weight:700}
.bom dd {font-size:clamp(17px,3vw,24px);font-weight:750;font-variant-numeric:tabular-nums;overflow-wrap:anywhere}
.bom .bm-tabs {display:flex;flex-wrap:wrap;gap:6px;padding-bottom:6px}
.bom .bm-head a {color:#ffccd5;font-weight:700;display:block;padding:12px 0}
.bom .bm-tabs button {flex:none;font-size:13px;border-radius:24px;padding:8px 14px}
.bom button {min-height:44px;white-space:normal}
.bom button[aria-pressed=true] {background:#86192d;border-color:#e4566b;color:#fff}
.bom .bm-head {display:grid;gap:10px;background:linear-gradient(120deg,#26090d,#100f12)}
.bom .bm-bar {display:flex;justify-content:space-between;flex-wrap:wrap;gap:8px;align-items:center}
.bom .bm-lanes,.bom .bm-edit {display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;align-items:end}
.bom .bm-edit {grid-template-columns:minmax(0,1fr) minmax(0,1.2fr) auto}
.bom .bm-edit label {display:grid;gap:3px;font-size:12px;min-width:0}
.bom .bm-edit input {width:100%;padding:8px;font-size:16px;min-width:0;box-sizing:border-box}
.bom .bm-edit button {font-size:13px;padding:8px}
.bom .bm-eyebrow,.bom output {color:#ff9cac}
.bom .bm-phase {display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,410px),1fr));gap:9px}
.bom .bm-phase h3 {grid-column:1/-1;font-size:16px;margin-top:10px;overflow-wrap:anywhere}
.bom article {display:flex;flex-direction:column;gap:9px;scroll-margin-top:90px}
.bom article p {font-size:13px;flex:1}
.bom article b {font-size:13px;border-radius:8px;background:#41141e;padding:5px 8px;color:#ffbec9}
.bom article[data-done=true] {border-color:#235b52}
.bom article[data-done=true] :is(b,button) {background:#133c36;color:#b5f5e4;border-color:#246d5c}
.bom .bm-status:empty {display:none}
.bom .bm-status {font-size:13px;overflow-wrap:anywhere}
.bom .bm-status[role=alert] {color:#ffb3b3}
.bom [data-groups] {display:grid;gap:12px;min-width:0}
@media(max-width:680px){.bom .cfo-kpi-strip {grid-template-columns:repeat(2,minmax(0,1fr))}}
@media(max-width:410px){.bom .bm-edit {grid-template-columns:1fr 1fr}.bom .bm-edit button {grid-column:1/-1}}
`;

function layout() {
  const tabs = Object.entries(systems).map(([key, [label]]) => `<button data-tab="${key}">${key === 'HOLIDAYS' ? icon('tree') + ' Holidays' : label}</button>`);
  const metrics = ['Total Items', 'Purchased', 'Est. Remaining', 'Headland Setback'];
  return `<style>${styles}</style>
    <dl class="cfo-kpi-strip">${metrics.map(label => `<div><dt>${label}</dt><dd>—</dd></div>`).join('')}</dl>
    <div class="bm-bar"><small data-prices></small><button data-export class="cfo-btn-primary">${icon('download')} Full planning CSV</button></div>
    <nav class="bm-tabs" aria-label="Materials by system">${tabs.join('')}</nav>
    <div class="bm-head"></div>
    <div class="bm-bar"><button data-open aria-pressed="false">Still needed</button><small data-count></small></div>
    <div class="bm-status" role="status"></div>
    <div data-groups></div>`;
}

function lanes({ lane, setback, clear }) {
  const controls = [16, 20, 24].map(width =>
    `<button data-lane="${width}" aria-pressed="${width === lane}">${width} ft</button>`);
  return `<strong>Perpendicular row setback</strong><div class="bm-lanes" role="group" aria-label="Driving lane">${controls.join('')}</div>
    <output>5 ft mulch bed + ${lane} ft lane = <b>${setback.toFixed(1)} ft</b> to Row Stake #1</output>
    <small>Measure from the inside face of the 6×6 posts. Allowing for 3.5 ft of growth leaves about ${clear.toFixed(1)} ft clear for tractors and trucks in year 5.</small>`;
}

function header(view, list, snapshot) {
  const [, title, note] = systems[view.tab];
  const values = [list.rows.length, list.purchased, list.unpriced && !list.cents ? 'Unpriced' : money(list.cents), list.headland.setback + ' ft'];
  view.root.querySelectorAll('dd').forEach((el, i) => { el.textContent = values[i]; });
  view.root.querySelector('[data-prices]').textContent = list.unpriced ?
    `All systems · ${list.unpriced} open lines need prices. Estimate covers priced items only.` : 'All systems · remaining materials in USD';
  for (const tab of view.root.querySelectorAll('[data-tab]')) tab.setAttribute('aria-pressed', tab.dataset.tab === view.tab);
  const holidays = view.tab === 'HOLIDAYS';
  view.root.querySelector('[data-open]').parentElement.hidden = holidays;
  if (holidays) {
    const plan = holidayPlan(snapshot, list.rows);
    const seasons = new Set(plan.rows.map(row => row.season));
    view.root.querySelector('.bm-head').innerHTML = `<h3>${seasons.size} holidays · ${toteCodes.length} Wood Shop totes</h3>
      <p>${plan.bought} of ${plan.rows.length} lines on hand · ${plan.installed} put up · ${plan.rows.filter(r => r.packed).length} packed</p>
      <a href="#holiday-decor">${icon('tree')} Open Holiday Decorating Module →</a>`;
    return;
  }
  const calculator = view.tab === 'FENCE_GATE' ? lanes(list.headland) : '';
  view.root.querySelector('.bm-head').innerHTML = `<span class="bm-eyebrow">${systems[view.tab][0]}</span>
    <h3>${title}</h3><p>${note}</p>${calculator}`;
}

function purchaseLabel(row) {
  if (row.includedIn) return row.remaining ? 'Kit purchased' : 'Undo kit purchase';
  return row.remaining ? 'Purchased' : 'Undo purchase';
}

function editor(row) {
  const cost = `<label>USD / ${row.unit}<input data-field="estUnitCost" type="number" inputmode="decimal" min="0" max="9999999"
    step="0.01" placeholder="Quote" value="${row.estUnitCost ?? ''}"></label>`;
  const quantity = `<label>Qty bought<input data-field="qtyBought" type="number" inputmode="numeric" required
    min="0" max="${row.qtyNeeded}" step="1" value="${row.qtyBought}"></label>`;
  const label = purchaseLabel(row);
  const toggle = `<button data-purchase aria-pressed="${!row.remaining}">${label}</button>`;
  if (row.includedIn) return `<div class="bm-bar"><small>Linked to opener · no extra cost</small>${toggle}</div>`;
  return `<div class="bm-edit">${quantity}${cost}${toggle}</div>`;
}

function balance(row) {
  const estimate = row.cents === null ? 'Price needed' : money(row.cents);
  return row.remaining ? `${number(row.remaining)} ${row.unit} left · ${estimate}` : 'Purchased in full';
}
function card(row) {
  return `<article data-id="${row.id}" data-done="${!row.remaining}" aria-label="${row.name}">
    <div class="bm-bar"><h4>${row.name}</h4><b>${number(row.qtyNeeded)} ${row.unit}</b></div>
    <small data-funding style="overflow-wrap:anywhere"></small><p>${row.specNote}</p>${editor(row)}<small data-balance>${balance(row)}</small></article>`;
}

function updateCard(el, row, plan, disabled) {
  const { limit, badge } = buyingLimit(row, plan);
  const message = el.querySelector('[data-funding]');
  message.textContent = chromeLabel(badge);
  message.style.color = limit === row.qtyNeeded || limit > row.qtyBought ? '#99efda' : '#ffd49a';
  const quantity = el.querySelector('[data-field=qtyBought]');
  if (quantity) {
    quantity.max = Math.max(limit, row.qtyBought);
    quantity.disabled = disabled || Number(quantity.max) === 0;
  }
  const button = el.querySelector('[data-purchase]');
  el.dataset.done = !row.remaining;
  button.disabled = disabled || Boolean(row.remaining && row.qtyBought >= limit);
  const label = row.remaining && limit && limit < row.qtyNeeded ? 'Record ' + limit : purchaseLabel(row);
  iconLabel(button, row.remaining ? 'check' : 'refresh', label);
  button.setAttribute('aria-pressed', !row.remaining);
  el.querySelector('[data-balance]').textContent = balance(row);
  for (const input of el.querySelectorAll('input')) {
    if (input !== document.activeElement) input.value = row[input.dataset.field] ?? '';
  }
}

function groups(view, list, plan, disabled) {
  if (view.tab === 'HOLIDAYS') {
    const host = view.root.querySelector('[data-groups]');
    host.replaceChildren();
    delete host.dataset.key;
    return;
  }
  const all = list.rows.filter(row => row.system === view.tab);
  const rows = all.filter(row => !view.open || row.remaining);
  const pending = all.filter(row => row.remaining).length;
  view.root.querySelector('[data-count]').textContent = `${pending} of ${all.length} lines still needed`;
  const host = view.root.querySelector('[data-groups]');
  const key = rows.map(row => row.id).join('|');
  if (host.dataset.key !== key) renderGroups(host, rows, key);
  host.querySelectorAll('article').forEach((el, i) => updateCard(el, rows[i], plan, disabled));
}

function renderGroups(host, rows, key) {
  const phases = [...new Set(rows.map(row => row.phaseStage))];
  host.innerHTML = phases.map(phase => {
    const cards = rows.filter(row => row.phaseStage === phase).map(card);
    return `<section class="bm-phase"><h3>${Number.isInteger(phase) ? 'Stage ' + phase : phase}</h3>${cards.join('')}</section>`;
  }).join('') || '<p>All items purchased for this system.</p>';
  host.dataset.key = key;
}

function feedback(view, message, error = false) {
  view.notice.setAttribute('role', error ? 'alert' : 'status');
  view.notice.textContent = message;
}

function refresh(view) {
  if (view.ctx.signal?.aborted) return;
  const snapshot = getSnapshot();
  const state = view.ctx.state;
  try {
    const list = shoppingList(snapshot);
    header(view, list, snapshot);
    const plan = selfFundingPlan(snapshot);
    const disabled = !snapshot || state.username !== view.owner;
    groups(view, list, plan, disabled);
    for (const el of view.root.querySelectorAll('[data-lane],[data-field=estUnitCost]')) el.disabled = disabled;
    if (plan.warning) return feedback(view, plan.warning, true);
    if (disabled) return feedback(view, 'Reopen with a family session to save purchases.');
    if (state.preview) return feedback(view, 'Preview · changes stay on this device.');
    if (state.syncError) return feedback(view, 'Saved locally. Run Sync to retry Sheets.', true);
    feedback(view, state.pending ? 'Saved locally · Sheets sync pending' : '');
  } catch (error) {
    view.root.querySelector('[data-groups]').replaceChildren();
    delete view.root.querySelector('[data-groups]').dataset.key;
    feedback(view, error.message, true);
  }
}

function commit(view, change) {
  try {
    recordPurchase(view.owner, change);
    refresh(view);
  } catch (error) {
    refresh(view);
    feedback(view, error.message, true);
  }
}

function changeField(view, input) {
  if (!input.dataset.field) return;
  if (!input.validity.valid) {
    input.reportValidity();
    return;
  }
  const value = input.value === '' ? null : input.valueAsNumber;
  commit(view, { id: input.closest('article').dataset.id, field: input.dataset.field, value });
}

function download(view) {
  try {
    const csv = shoppingCsv(getSnapshot());
    const url = URL.createObjectURL(new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'homestead-shopping-list.csv';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  } catch (error) {
    feedback(view, error.message, true);
  }
}

function click(view, button) {
  if (!button) return;
  const { tab, lane, purchase } = button.dataset;
  if (button.hasAttribute('data-export')) return download(view);
  if (lane) return commit(view, { lane: Number(lane) });
  if (purchase !== undefined) {
    const id = button.closest('article').dataset.id;
    const snapshot = getSnapshot();
    const row = shoppingList(snapshot).rows.find(item => item.id === id);
    const { limit } = buyingLimit(row, selfFundingPlan(snapshot));
    return commit(view, { id, field: 'qtyBought', value: row.remaining ? limit : 0 });
  }
  if (tab) {
    view.tab = tab;
    button.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  if (button.hasAttribute('data-open')) {
    view.open = !view.open;
    button.setAttribute('aria-pressed', view.open);
  }
  refresh(view);
}

export function mountView(container, ctx) {
  const root = document.createElement('section');
  root.className = 'cfo-page bom';
  root.innerHTML = layout();
  container.replaceChildren(root);
  const view = { root, ctx, owner: ctx.state.username, notice: root.querySelector('.bm-status'), tab: 'FENCE_GATE', open: false };
  root.onclick = event => click(view, event.target.closest('button'));
  root.onchange = event => changeField(view, event.target);
  const dispose = subscribe(() => refresh(view));
  ctx.signal?.addEventListener('abort', dispose, { once: true });
  refresh(view);
  return dispose;
}
