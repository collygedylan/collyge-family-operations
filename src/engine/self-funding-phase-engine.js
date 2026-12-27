import { farm, shop, personal } from './finance-tax-engine.js';
import { shopData, unitMargin } from './woodshop-bom-engine.js';
import { shoppingList, savePurchase } from '../core/homestead-master-bom.js';
import { getSnapshot } from '../core/cfo-data-client.js';

const phases = [
  [1200, 'Fast Cash Ignition',
    'Gothic greenhouse · 6-mil UV film, 5 flat-pack cedar kits via Shop and Pirate Ship, 27.CIT-GH · 60 potted citrus.'],
  [4500, 'Early-Bearing Crops & Wave-1 Trees',
    'Well House manifold, perpendicular North Wedge 27.CT-NW1 · 800, berries and vines 27.BR-1B · 1,508, bush cherries 27.CH-Z2 · 180.'],
  [9500, 'Solar Gate, Front Fence, Bollards & Sprinklers',
    '24 ft dual black solar gate (2 × 12 ft), 860 LF of 6×6 and 2×6 fence along North Wedge and Dad’s frontage, station #4 · 44 bollards, 46 core heads, 27.LS · 190 including the West Hydrangea Garden.'],
  [16000, 'SE Fence, Stain, Orchard, Wave-2 Trees & Roofs',
    '660 LF SE fence, 25 ft to Row Stake #1, 60 gal matte-black stain, 28.OR-3A · 355 fruit trees, 28.CT · 800 conifers, white siding and matte-black roofs.'],
  [24000, 'Sunken Hangout & Full Holiday Grid',
    '27.PH-POOL · 64×32 lumber wall and wide stairs, fire pit, 42×16 white and black pavilion with Boston’s office. Stations #1–3 and #5 complete the 2,000 W array. All 18 holiday totes.']
];

const collected = new Set(['PAID', 'COLLECTED', 'SHIPPED', 'PICKED_UP', 'PICKUP_COMPLETE', 'FULFILLED']);
const sales = new Set(['FARM_SALES', 'FARM_SALE', 'WOOD_SHOP_SALES', 'WOOD_SHOP_SALE']);
const directLines = new Set(['11','13','16','17','18','19','22','26','28']);
const code = s => String(s ?? '').trim().toUpperCase().replace(/[ -]+/g, '_');
const usd = value => value.toLocaleString('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: Number.isInteger(value) ? 0 : 2 });

function cents(value) {
  const raw = String(value ?? '').trim();
  if (!/^-?\d+(\.\d{1,2})?$/.test(raw)) return null;
  const result = Math.round(Number(raw) * 100);
  return Number.isSafeInteger(result) ? result : null;
}

function excluded(row) {
  return [row.category, row.bucket, row.source, row.account_type, row.payment_source].some(value =>
    code(value) === personal || /PERSONAL|HOUSEHOLD|PAYCHECK|SALARY|PAYROLL/.test(code(value)));
}

function payment(row) {
  const status = code(row.payment_status || row.status);
  if (/REFUND|VOID|CANCEL|CHARGEBACK|UNPAID/.test(code(row.status))) return false;
  return collected.has(status) && !excluded(row);
}

function sale(row) {
  const category = code(row.category || row.bucket);
  if (sales.has(category)) return true;
  return [farm, shop, 'FARM', 'WOOD_SHOP'].includes(category) && ['SALE', 'INCOME', 'REVENUE'].includes(code(row.type));
}

function directCost(row) {
  const category = code(row.category || row.bucket);
  if (category === shop || category === 'FARM_COGS') return true;
  if (category !== farm) return false;
  return !row.line || directLines.has(String(row.line));
}

function ledgerEntry(row) {
  // Sheets stores classification details inside description on structured rows.
  if (!String(row.description ?? '').trimStart().startsWith('{')) return row;
  let data;
  try {
    data = JSON.parse(row.description);
  } catch {
    throw Error('Check the description of a ledger entry before funding purchases.');
  }
  return { ...data, ...row, amount: row.amount };
}

function revenue(snapshot) {
  let gross = 0, costs = 0;
  const orders = new Map(), receipts = new Set();
  for (const row of snapshot?.Store_Orders ?? []) {
    const id = String(row.id ?? '').trim();
    if (!id) continue;
    const amount = payment(row) ? Math.max(0, cents(row.total) ?? 0) : 0;
    orders.set(id, Math.min(orders.get(id) ?? amount, amount));
  }
  for (const amount of orders.values()) gross += amount;
  for (const entry of snapshot?.Finance_Ledger ?? []) {
    if (excluded(entry)) continue;
    const row = ledgerEntry(entry);
    if (excluded(row)) continue;
    const key = String(row.order_id || row.id || '').trim();
    const amount = cents(row.amount);
    if (sale(row)) {
      if (!key || receipts.has(key) || orders.has(key) || !payment(row) || !(amount > 0)) continue;
      receipts.add(key);
      gross += amount;
    } else if (directCost(row)) {
      if (amount === null) throw Error('Check the amount on a direct cost before funding purchases.');
      costs += Math.abs(amount);
    }
  }
  const reserve = Math.ceil(gross / 4);
  return { gross, costs, reserve, net: gross - costs - reserve };
}

function bridges(snapshot) {
  const choices = [];
  for (const row of snapshot?.Woodshop_SKUs ?? []) {
    const kit = shopData(row);
    if (!(kit.price > 0) || ![kit.lumber, kit.hardware, kit.carton, kit.minutes].every(Number.isFinite)) continue;
    const net = unitMargin(kit).net - Math.ceil(cents(kit.price) / 4);
    if (net > 0) choices.push({ name: row.name, net });
  }
  return choices.sort((a, b) => b.net - a.net);
}

function bridge(gap, choices) {
  if (!gap) return 'Target met';
  const best = choices[0] ?? { name: 'greenhouse trays', net: 1000 };
  const note = choices.length ? 'Best kit margin' : 'Example only';
  return `${note} · ${Math.ceil(gap / best.net).toLocaleString('en-US')} × ${best.name} at ${usd(best.net / 100)} net each`;
}

function stage(index, surplus, choices) {
  const [target, title, detail] = phases[index];
  const previous = (phases[index - 1]?.[0] ?? 0) * 100;
  const gap = Math.max(0, target * 100 - surplus);
  const allocated = Math.max(0, Math.min(target * 100, surplus) - previous);
  const status = !index || surplus >= previous ? 'IN_PROGRESS_NEXT' : 'LOCKED_AWAITING_REVENUE';
  return {
    index, target, title, detail, status: gap ? status : 'FUNDED_READY',
    surplusAllocated: allocated / 100, dollarsToUnlock: gap / 100, fastestRevenueBridge: bridge(gap, choices),
    badge: gap ? `🔒 NEEDS ${usd(gap / 100)} FARM SURPLUS (ZERO PERSONAL DRAW)` : '🟢 FUNDED BY FARM CASH FLOW'
  };
}

export function selfFundingPlan(snapshot) {
  let totals, choices, warning = '';
  try {
    totals = revenue(snapshot);
    choices = bridges(snapshot);
  } catch (error) {
    totals = { gross: 0, costs: 0, reserve: 0, net: 0 };
    warning = error.message;
  }
  const { gross, costs, reserve, net } = totals;
  const stages = phases.map((_, index) => stage(index, net, choices ?? []));
  return { gross: gross / 100, directCosts: costs / 100, reserve: reserve / 100, surplus: net / 100, stages, warning };
}

// Limit shared lines to the first installation until their second stage unlocks.
const split = {
  joints: [2, 46, 3], laterals: [2, 1850, 3], array: [2, 2, 4], mppt: [2, 1, 4],
  battery: [2, 1, 4], cable: [2, 500, 4]
};
const frontage = new Set(['posts', 'rails', 'screws', 'gravel']);
const stagesById = {
  film: 0, main: 1, valves: 1, boxes: 1, wifi: 1, blowout: 1, wire: 1, drip: 1,
  concrete: 2, rotors: 2, sprays: 2, hinges: 2, gate: 2, opener: 2, 'gate-panel': 2, bollards: 2, uplights: 2,
  dad: 3, stain: 3
};

function allocation(row) {
  if (row.system === 'TAG_PRINTING') return [row.phaseStage, row.qtyNeeded];
  if (frontage.has(row.id)) return [2, Math.ceil(row.qtyNeeded * 860 / 1520), 3];
  if (split[row.id]) return split[row.id];
  const fallback = row.system === 'WHITE_BLACK_EXTERIORS' ? 3 : 4;
  return [stagesById[row.id] ?? fallback, row.qtyNeeded];
}

export function buyingLimit(row, plan) {
  const [first, initial, last] = allocation(row);
  const funded = index => plan.stages[index]?.status === 'FUNDED_READY';
  let limit = funded(first) ? initial : 0;
  if (funded(last)) limit = row.qtyNeeded;
  const stageIndex = last && (row.qtyBought >= initial || funded(last)) ? last : first;
  const phase = plan.stages[stageIndex];
  const note = last ? ` · ${initial} ${row.unit} in stage ${first}, balance in ${last}` : '';
  return { limit, badge: `Stage ${phase.index} · ${phase.badge}${note}` };
}

export function recordPurchase(owner, change) {
  if (change.field === 'qtyBought') {
    const snapshot = getSnapshot();
    const row = shoppingList(snapshot).rows.find(item => item.id === change.id);
    if (!row) throw Error('Unknown item.');
    const { limit, badge } = buyingLimit(row, selfFundingPlan(snapshot));
    if (change.value > Math.max(row.qtyBought, limit)) throw Error(badge);
  }
  savePurchase(owner, change);
}
