import { iconLabel } from '../ui/icons.js';
import { cashSummary, money } from '../engine/inventory-par-engine.js';

const badges = {
  UNSET: 'SET COUNT / PAR',
  HOLD: 'HOLD CASH',
  WATCH: 'WATCH (21-DAY BUFFER)',
  REORDER: 'REORDER NOW'
};

function guidance(item) {
  if (item.status === 'UNSET') return 'Enter both counts. Leave unknown values blank.';
  if (item.status === 'WATCH') return `${item.net} left after allocations. Watch usage before ordering.`;
  if (item.status === 'HOLD') {
    if (item.tiedCents === null) return 'Wait to buy. Add a unit cost to see tied-up cash.';
    return `Wait to buy. ${money(item.tiedCents)} in stock · ${money(item.excessCents)} above buffered par.`;
  }
  const order = `Order ${item.orderQty} ${item.unit} · ${money(item.costCents)}. `;
  if (item.affordable === null) return order + 'Check price, balance and floor before buying.';
  return order + (item.affordable ? 'Fits individually. Check the list total.' : 'Hold purchase. Would breach the floor.');
}

function field(key, label, decimal = false) {
  return `<label class="cfo-field">${label}
    <input name="${key}" type="text" inputmode="${decimal ? 'decimal' : 'numeric'}" autocomplete="off" placeholder="—">
  </label>`;
}

function card(item) {
  const node = document.createElement('article');
  node.className = 'cfo-card';
  node.dataset.supply = item.id;
  node.innerHTML = `<h3></h3><b data-badge></b>
    <div class="iv-grid">
      ${field('on_hand_qty', 'On Hand')}
      ${field('min_par_qty', 'Min Par')}
      ${field('allocated_21d_qty', 'Allocated · 21 days')}
      ${field('unit_cost_usd', 'Unit cost · USD', true)}
    </div>
    <p></p>`;
  return node;
}

function fill(container, values) {
  for (const input of container.querySelectorAll('input')) {
    if (!input.dataset.editing) input.value = values[input.name] ?? '';
  }
}

function patchItem(node, item) {
  node.dataset.status = item.status;
  node.querySelector('h3').textContent = item.name;
  node.querySelector('[data-badge]').textContent = badges[item.status];
  node.querySelector('p').textContent = guidance(item);
  fill(node, item);
}

export function patchPar(container, report) {
  fill(container.querySelector('[data-cash]'), report.cash);
  container.querySelector('[data-summary]').textContent = cashSummary(report);
  const list = container.querySelector('[data-supplies]');
  const nodes = new Map([...list.children].map(node => [node.dataset.supply, node]));
  for (const item of report.items) {
    const node = nodes.get(item.id) ?? card(item);
    if (!node.parentNode) list.append(node);
    patchItem(node, item);
    nodes.delete(item.id);
  }
  for (const node of nodes.values()) node.remove();
  const copy = container.querySelector('[data-copy]');
  copy.disabled = !report.orders.length;
  iconLabel(copy, 'list', `Copy Lean Shopping List (${report.orders.length})`);
  container.querySelector('textarea').hidden = true;
}

export function mountView(container, ctx) {
  container.innerHTML = `<article class="iv-budget cfo-card">
      <h3>Cash guard</h3>
      <div class="cfo-grid-2" data-cash>
        ${field('operating_balance_usd', 'Operating balance · USD', true)}
        ${field('minimum_cash_floor_usd', 'Minimum cash floor · USD', true)}
      </div>
      <strong data-summary></strong>
      <p>Only red items go on the list. Each order covers 21-day allocations and leaves one unit above par.</p>
      <button type="button" class="cfo-btn-primary" data-copy></button>
      <textarea aria-label="Shopping list for manual copy" rows="6" readonly hidden></textarea>
    </article>
    <p>Changes save when you leave a field. Clear a count or par to mark it unset.</p>
    <div class="cfo-grid-2" data-supplies></div>`;
  patchPar(container, ctx);
}
