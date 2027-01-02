import { familyAccount, familyAction, familySession, shoppingLists, todayBriefing, unreadFamily } from '../views/family-hub-client.js';
import { openCutSheet } from './drive-cut-sheet.js';
import { plantTotals } from '../core/zone-code-registry.js';

const get = selector => document.querySelector('#view-home ' + selector);
const format = n => n == null ? '—' : n.toLocaleString('en-US');
const glyph = icon => '<svg aria-hidden="true"><use href="#' + icon + '"/></svg>';

export function syncCard(home) {
  const hero = home.querySelector('.hero');
  const heading = hero.querySelector('h1');
  heading.textContent = 'Morning Family Briefing';
  const date = hero.querySelector('.date');
  const actions = hero.querySelector('.actions');
  const summary = document.createElement('div');
  summary.className = 'sync-name';
  const text = document.createElement('p');
  text.id = 'briefing';
  summary.append(date, heading, text);
  const sync = get('#sync');
  const print = get('#print');
  sync.replaceChildren(sync.querySelector('svg'), 'Sync Now');
  print.replaceChildren(print.querySelector('svg'), 'Print Cut Sheets');
  const refresh = document.createElement('button');
  refresh.id = 'refresh-briefing';
  refresh.hidden = true;
  refresh.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M10 3q1 9 9 10-8 1-9 9-1-8-8-9 7-1 8-10m9-2v7m-3-3h6"/></svg>Refresh Briefing`;
  actions.append(refresh);
  hero.prepend(summary);
  actions.before(get('#sync-note'));
  get('.section-title').textContent = 'Workspaces';
  get('.metrics').setAttribute('aria-label', 'Family operations');
  get('.metrics').replaceChildren();
}

function tile(key, title, icon, href, unit) {
  const card = document.createElement('article');
  card.dataset.command = key;
  card.className = 'pulse';
  card.innerHTML = `<a class="command-link" href="${href}"><span class="pulse-name">${glyph(icon)}${title}</span>
    ${glyph('next')}<span class="command-value"><strong>—</strong> ${unit}</span></a>
    <small></small><progress max="100" hidden></progress>`;
  return card;
}

function secondary(card, href, label) {
  const link = document.createElement('a');
  link.className = 'command-extra';
  link.href = href;
  link.textContent = label;
  card.append(link);
}

function commands(ids) {
  const grid = get('.metrics');
  grid.replaceChildren();
  if (ids.has('drive-mode')) grid.append(tile('drive', 'Drive Mode', 'sprout', '#drive-mode', 'Plants'));
  if (ids.has('stockroom')) grid.append(tile('stock', 'Stock Room', 'box', '#stockroom', 'SKUs'));
  if (ids.has('que') || ids.has('hub')) {
    const main = ids.has('hub') ? '#hub?find=shopping' : '#que';
    const shopping = tile('shopping', 'Walmart & Family Que', 'basket', main, 'open');
    if (ids.has('que') && ids.has('hub')) secondary(shopping, '#que', 'Que');
    grid.append(shopping);
  }
  if (ids.has('wall') || ids.has('flash')) {
    const wall = tile('social', 'Collyge Wall & Snap', 'people', ids.has('wall') ? '#wall' : '#snap', 'unread');
    if (ids.has('wall') && ids.has('flash')) secondary(wall, '#snap', 'Snap');
    grid.append(wall);
  }
}

function finance(ids, scope) {
  get('.finance-bar')?.remove();
  if (!ids.has('personal-finance')) return;
  const bar = document.createElement('nav');
  bar.className = 'finance-bar';
  bar.setAttribute('aria-label', 'Household Finance & Admin');
  const href = scope?.rights.vault ? '#hub?tab=household-finance' : '#personal-finance';
  bar.innerHTML = `<a href="${href}" aria-label="Vault">${glyph('shield')}Household Finance &amp; Admin</a>`;
  if (ids.has('table-management')) secondary(bar, '#table-management', 'Manage access');
  get('.metrics').after(bar);
}

function paint(key, value, caption, percent) {
  const card = get('[data-command="' + key + '"]');
  if (!card) return;
  card.querySelector('strong').textContent = format(value);
  card.querySelector('small').textContent = caption;
  const progress = card.querySelector('progress');
  progress.hidden = !Number.isFinite(percent);
  if (progress.hidden) return;
  progress.value = percent;
  progress.setAttribute('aria-label', caption);
}

export function paintStock(items) {
  const stocked = items.filter(item => item.qty_on_hand > 0).length;
  const caption = items.length ? format(stocked) + ' in stock' : 'Stock unavailable';
  paint('stock', items.length || null, caption, 100 * stocked / items.length);
}

export function paintOperations(data) {
  const total = plantTotals.all;
  const planted = data.plants?.reduce((sum, row) => sum + row.plantedQty, 0);
  paint('drive', total, format(planted) + ' planted', 100 * planted / total);
  const scope = familySession();
  if (!scope) paint('shopping', data.queue, 'Requests & holds');
  if (!scope && data.plants) {
    get('#briefing').textContent = format(data.ready) + ' ready matches · ' + format(data.tasks) + ' open jobs';
  }
}

export function paintFamily(scope) {
  if (!scope) return;
  const { shopping_items: items, daily_briefings: briefings } = scope.tables;
  const text = todayBriefing(briefings ?? []);
  const brief = get('#briefing');
  brief.textContent = text || 'No briefing published for today.';
  brief.title = text;
  const lists = shoppingLists(items ?? []);
  const active = lists.one_off.length + lists.staple.length + lists.pending.length;
  const boston = familyAccount('boston_collyge');
  const pending = scope.rights.approve ? lists.pending.filter(row => row.added_by === boston).length : lists.pending.length;
  const caption = scope.rights.approve ? 'Boston pending' : 'awaiting approval';
  paint('shopping', items && active, items ? pending + ' ' + caption : 'Loading list…');
  const badge = get('[data-command="shopping"] small');
  if (badge) badge.classList.toggle('waiting', pending > 0);
}

async function refreshBriefing(button, scope) {
  if (button.disabled || !scope?.rights.admin) return;
  button.disabled = true;
  try {
    await familyAction(scope, 'daily-briefing');
    if (scope === familySession()) paintFamily(scope);
  } catch (error) {
    if (!scope.signal.aborted) get('#briefing').textContent = error.message;
  } finally {
    button.disabled = false;
  }
}

export function mountCommands(ids, scope, signal) {
  commands(ids);
  finance(ids, scope);
  const print = get('#print');
  print.hidden = !ids.has('drive-mode');
  print.onclick = () => openCutSheet('B1', signal);
  const refresh = get('#refresh-briefing');
  refresh.hidden = !scope?.rights.admin;
  refresh.onclick = () => refreshBriefing(refresh, scope);
  get('#briefing').textContent = 'Loading family records…';
  paintFamily(scope);
  if (!scope) paint('social', null, 'Connect family account');
}

export function watchUnread(signal) {
  const scope = familySession();
  if (!scope || !get('[data-command="social"]')) return;
  let reading = false;
  async function refresh() {
    if (reading || signal.aborted || document.hidden) return;
    if (!navigator.onLine) return paint('social', null, 'Offline');
    reading = true;
    try {
      const { stories, snaps } = await unreadFamily(scope, signal);
      if (signal.aborted) return;
      paint('social', stories + snaps, stories + (stories === 1 ? ' Story' : ' Stories') + ' · ' + snaps + (snaps === 1 ? ' Snap' : ' Snaps'));
    } catch (error) {
      if (signal.aborted || scope.signal.aborted) return;
      paint('social', null, error.name === 'TimeoutError' ? 'Unread check timed out' : 'Unread counts unavailable');
    } finally {
      reading = false;
    }
  }
  get('#sync').addEventListener('click', refresh, { signal });
  window.addEventListener('online', refresh, { signal });
  document.addEventListener('visibilitychange', refresh, { signal });
  refresh();
}
