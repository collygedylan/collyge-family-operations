import { iconLabel } from './icons.js';
import { canAccess, canEditRow } from '../core/family-auth.js';
import * as client from '../core/cfo-data-client.js';
import { resolveCanonicalFarmRow } from '../engine/canonical-farm-row.js';
import { logZoneChange } from '../engine/dynamic-cutting-engine.js';
import { publishFarmRowEvaluation } from '../engine/publish-farm-evaluation.js';
import { adjustPlants, funnel } from '../engine/plant-funnel.js';
import { scoped } from './drive-planting.js';
import { metricTile, openFieldKeypad } from './field-keypad.js';

const labels = ['Bought', 'On hand', 'Planted'];

function values(counts) {
  return [counts.bought, counts.onHand, counts.planted];
}

// On hand is the available balance. A recount corrects receipts, never rooting or loss history.
function projectCounts(counts, before, index, next) {
  const [bought, onHand, planted] = before;
  if (index === 1) return [bought + next - onHand, next, planted];
  const draft = { ...counts, bought, planted, [index === 0 ? 'bought' : 'planted']: next };
  return values(funnel(draft));
}

function countChanges(row, counts, draft) {
  if (draft.some(n => !Number.isSafeInteger(n) || n < 0)) throw Error('Use whole counts. Check rooted plants and losses.');
  const bought = draft[0] - counts.bought;
  const planted = draft[2] - counts.planted;
  const changes = [{ action: 'bought', delta: bought }, { action: 'planted', delta: planted }];
  if (planted < 0) changes.reverse();
  let parts = row.allocations;
  const commands = changes.filter(change => change.delta);
  for (const change of commands) {
    change.zone = counts.zone ?? '';
    parts = adjustPlants(parts, change.action, change.delta, change.zone);
  }
  return commands;
}

function commit(view, row, actor, draft, mark) {
  view.ctx.signal.throwIfAborted();
  const { state } = view.ctx;
  if (actor !== state.username || state.preview) throw Error('Sign in and reopen this row.');
  const current = resolveCanonicalFarmRow(row, client.getSnapshot());
  if (!current || current.completedLock.locked || current.matchPct !== row.matchPct ||
    JSON.stringify(current.allocations) !== JSON.stringify(row.allocations)) {
    throw Error('This row changed. Reopen it to review the latest counts.');
  }
  if (!canEditRow(current, actor) || (mark && !canAccess(actor, 'mark_done'))) throw Error('Editing is restricted.');
  const commands = countChanges(current, scoped(current, view.filters), draft.slice(0, 3));
  const matchPct = draft[3] ?? current.matchPct;
  if (mark && (!matchPct || matchPct > 100)) throw Error('Enter a match percentage from 1 to 100, or save without locking.');
  const planted = commands.find(change => change.action === 'planted')?.delta ?? 0;
  if (mark && current.plantedQty + planted <= 0) throw Error('Plant first, or use Save to keep this row open.');
  for (const command of commands) logZoneChange(current, command, state);
  const change = { key: current, markDone: true };
  if (draft[3] !== undefined) change.matchPct = matchPct;
  const saved = mark && publishFarmRowEvaluation(change, state, client);
  view.ctx.refreshDrive();
  if (mark && !saved.completedLock.locked) {
    view.error.textContent = 'Counts saved. Check ready quantity and photo freshness in Item Detail to complete this row.';
  }
}

function lockPill(card, state) {
  const pill = document.createElement('button');
  pill.dataset.unlock = '';
  pill.disabled = state.preview || !canAccess(state.username, 'unlock_any_row');
  iconLabel(pill, 'check', 'COMPLETED');
  pill.title = pill.disabled ? 'Completed evaluation' : 'Unlock this evaluation';
  card.querySelector('.op-head').append(pill);
}

function stepper(label, count, i, disabled) {
  const step = delta => `<button type="button" data-adjust="${delta}" aria-label="${delta > 0 ? 'Increase' : 'Decrease'} ${label}"
    ${disabled || (!count && delta < 0) ? 'disabled' : ''}>${delta > 0 ? '+' : '−'}</button>`;
  return `<div data-counter="${i}">${step(-1)}${metricTile(label, count, i, disabled)}${step(1)}</div>`;
}

export function buildCounters(card, view) {
  const { row } = card;
  const counts = scoped(row, view.filters);
  const disabled = card.querySelector('.log-plant').disabled;
  const head = card.querySelector('.op-head');
  const strip = document.createElement('div');
  strip.className = 'drive-counts';
  const numbers = values(counts);
  strip.innerHTML = `<dl><dt>Goal</dt><dd>${counts.fullGoal}</dd></dl>` +
    labels.map((label, i) => stepper(label, numbers[i], i, disabled)).join('');
  const tools = document.createElement('div');
  tools.className = 'drive-details';
  tools.innerHTML = '<button type="button" data-detail>Item Detail</button>';
  tools.prepend(head.querySelector('.op-owner'), head.querySelector('.log-plant'));
  if (row.completedLock.locked) lockPill(card, view.ctx.state);
  head.after(strip, tools);
  const parts = card.querySelector('.build-parts');
  parts.ontoggle = () => card.setAttribute('aria-expanded', String(parts.open));
  card.setAttribute('aria-expanded', String(parts.open));
}

export function editCounts(view, card, target) {
  const { row } = card;
  const { state, signal } = view.ctx;
  const actor = state.username;
  if (target.closest('[data-unlock]')) {
    signal.throwIfAborted();
    if (!canAccess(actor, 'unlock_any_row')) throw Error('Administrator access required.');
    publishFarmRowEvaluation({ key: row, unlock: true }, state, client);
    return view.ctx.refreshDrive();
  }
  const counter = target.closest('[data-counter]');
  if (!counter) {
    const parts = card.querySelector('.build-parts');
    parts.open = !parts.open;
    return;
  }
  const counts = scoped(row, view.filters);
  if (counter.querySelector('.field-metric').disabled) return;
  const previous = values(counts);
  const start = Number(counter.dataset.counter);
  const delta = Number(target.closest('[data-adjust]')?.dataset.adjust);
  const project = (before, i, n) => projectCounts(counts, before, i, n);
  const apply = (draft, mark) => commit(view, row, actor, draft, mark);
  if (delta) return apply(project(previous, start, previous[start] + delta), false);
  openFieldKeypad({
    labels, signal, project, start, values: previous, commit: apply, title: row.name,
    mark: canAccess(actor, 'mark_done'), context: 'Drive Mode · ' + (counts.zone || 'All zones'),
    completion: row.readyMatchQty ? null : {
      label: 'Match %', value: row.matchPct, hint: 'To mark done, enter the percentage of planted stock ready for use.'
    },
    hint: 'Recounting on hand adjusts bought. Planting uses stock.'
  });
}

export function phAlert(row) {
  return row.phStatus === 'HIGH_ADD_SULFUR' || row.phStatus === 'LOW_ADD_LIME';
}
function goalTile(row) {
  if (row.progressPlan.isComplete100) return 'Done';
  if (!row.progressPlan.remainingForMax) return 'On site';
  if (row.canPropagate && !row.onSiteQty) return 'Cut ' + row.progressPlan.cuttingsToHarvest;
  return row.toReachGoalShort;
}
export function rowMetrics(row, av = false) {
  const strip = document.createElement('dl');
  strip.className = 'cfo-six-metrics';
  const showPh = !av && row.soilPh != null;
  const metrics = row.category === 'WOODSHOP' ? [
    ['Target', row.targetQty], ['On hand', row.plantedQty], ['Available', row.availableQty],
    ['Match', row.matchPct + '%'], ['Reserved', row.standReservedQty], ['Ready', row.readyMatchQty]
  ] : [
    ['Full Goal', row.fullProdGoalQty], ['On-Site', row.onSiteQty], ['Planted', row.plantedQty],
    ['Waiting', row.waitingQty], ['To Goal', goalTile(row)], showPh ? ['pH', row.soilPh] : ['Ready', row.readyMatchQty]
  ];
  strip.innerHTML = '<div><dt></dt><dd></dd></div>'.repeat(metrics.length);
  for (const [index, [label, value]] of metrics.entries()) {
    const tile = strip.children[index];
    tile.firstChild.textContent = label;
    tile.lastChild.textContent = value ?? '—';
    if (label === 'To Goal') tile.title = row.toReachGoalShort;
    if (label === 'pH') tile.dataset.alert = String(phAlert(row));
  }
  return strip;
}
