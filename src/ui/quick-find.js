import { familySession, requestItem } from '../views/family-hub-client.js';
import { resolveRoute } from '../core/module-registry.js';
import { listCanonicalFarmRows } from '../engine/canonical-farm-row.js';
import { getSnapshot } from '../core/cfo-data-client.js';
import { navigateTo } from './mobile-nav.js';
import { wireBrain } from '../views/farm-brain-assistant.js';

const normalize = text => text.toLowerCase().replace(/lowe['’]?s\b|#/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

function entry(title, detail, href, ...terms) {
  const key = normalize([title, detail, ...terms].join(' '));
  return { title, detail, href, key };
}

export function stockEntries(items) {
  return items.map(item => {
    const buildings = Object.keys(item.location_balances ?? {});
    const ref = item.item_number ? '#' + item.item_number : item.model_number;
    const detail = [item.brand, ref, buildings.join(', ') || item.storage_location].filter(Boolean).join(' · ');
    const query = new URLSearchParams({ find: item.item_number || item.name });
    return entry(item.name, detail, '#stockroom?' + query, item.model_number, item.storage_location, item.barcode);
  });
}

function appendRows(results, plant, part, seen, href) {
  for (const row of part.rows ?? []) {
    if (seen.has(row.id)) continue;
    seen.add(row.id);
    const label = 'Row ' + row.id + ' · ' + plant.name;
    results.push(entry(label, part.zone + ' · ' + row.length + ' ft', href + '&row=' + encodeURIComponent(row.id), plant.itemCode));
  }
}

export function fieldEntries(plants) {
  const results = [];
  const seen = new Set();
  for (const plant of plants) {
    if (plant.category === 'WOODSHOP') continue;
    const params = new URLSearchParams({ find: plant.itemCode, type: plant.plantingType });
    const href = '#drive-mode?' + params;
    results.push(entry(plant.name, 'Drive · ' + plant.blockCode, href, plant.itemCode, plant.cropGroup));
    for (const part of plant.allocations) appendRows(results, plant, part, seen, href);
  }
  return results;
}

export function matches(index, text) {
  const terms = normalize(text).split(' ');
  return index.filter(row => terms.every(term => row.key.includes(term)));
}

export function walmartItem(text) {
  return /^add\s+(.+?)\s+to\s+(?:the\s+)?walmart(?:\s+list)?$/i.exec(text.trim())?.[1].trim();
}

function resultButton(title, detail, icon, choose) {
  const button = document.createElement('button');
  button.innerHTML = '<svg aria-hidden="true"><use href="#' + icon + '"/></svg><span><b></b><small></small></span>';
  button.querySelector('b').textContent = title;
  button.querySelector('small').textContent = detail;
  button.onclick = choose;
  return button;
}

async function addToList(view, scope, name) {
  if (view.busy || !view.dialog.open || scope !== familySession(view.state.username)) return;
  view.busy = true;
  view.results.inert = true;
  view.message.textContent = 'Adding to Walmart…';
  try {
    await requestItem(scope, { item_name: name });
    if (walmartItem(view.input.value) !== name || !view.dialog.open) return;
    view.input.value = '';
    view.results.replaceChildren();
    const note = scope.rights.approve ? 'Added to Walmart' : 'Waiting for parent approval';
    view.message.textContent = scope.pending ? 'Queued on this device · ' + name : note + ' · ' + name;
  } catch (error) {
    view.message.textContent = error.message;
  } finally {
    view.busy = false;
    view.results.inert = false;
  }
}

function choose(view, href) {
  if (!resolveRoute(href, view.state.username)) return;
  view.dialog.close();
  if (location.hash !== href) navigateTo(href);
}

function showResults(view, rows, offset = 0) {
  const next = offset + 24;
  for (const row of rows.slice(offset, next)) {
    view.results.append(resultButton(row.title, row.detail, 'next', () => choose(view, row.href)));
  }
  if (next >= rows.length) return;
  const more = resultButton('Show more', (rows.length - next) + ' more results', 'plus', () => {
    const previous = more.previousElementSibling;
    more.remove();
    showResults(view, rows, next);
    previous.nextElementSibling.focus();
  });
  view.results.append(more);
}

function draw(view) {
  const query = view.input.value.trim();
  const name = walmartItem(query);
  const scope = familySession(view.state.username);
  const rows = matches(query ? view.index : view.links, query);
  view.results.replaceChildren();
  if (name && scope?.rights.active) {
    const detail = scope.rights.approve ? 'Add to list' : 'Request parent approval';
    view.results.append(resultButton('Add ' + name + ' to Walmart List', detail, 'basket', () => addToList(view, scope, name)));
  } else if (name && resolveRoute('#hub', view.state.username)) {
    view.results.append(resultButton('Connect your family account', 'Walmart List', 'basket', () => choose(view, '#hub')));
  }
  showResults(view, rows);
  const hint = rows.length > 24 ? rows.length + (query ? ' matches' : ' workspaces') : '';
  const loading = view.stock === undefined && resolveRoute('#stockroom', view.state.username);
  const empty = loading ? 'Loading stock…' : 'No matches. Try a building, item number or row.';
  view.message.textContent = view.results.childElementCount ? hint : empty;
  view.results.scrollTop = 0;
}

function keys(event, view) {
  if (event.isComposing) return;
  if (event.key === 'Enter' && event.target === view.input) {
    event.preventDefault();
    if (!view.busy) view.results.firstElementChild?.click();
  }
  if (!['ArrowDown', 'ArrowUp'].includes(event.key)) return;
  event.preventDefault();
  const choices = [view.input, ...view.results.children];
  const offset = event.key === 'ArrowDown' ? 1 : -1;
  choices.at((choices.indexOf(event.target) + offset) % choices.length).focus();
}

function listen(view) {
  if (view.voice) return view.voice.abort();
  const Speech = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!Speech) {
    view.message.textContent = 'Voice search unavailable. Type a command instead.';
    return;
  }
  const voice = new Speech();
  const stop = () => {
    if (view.voice !== voice) return;
    view.voice = null;
    view.mic.setAttribute('aria-pressed', 'false');
  };
  voice.lang = 'en-US';
  voice.onresult = event => {
    if (!view.dialog.open || view.voice !== voice) return;
    view.input.value = event.results[0][0].transcript;
    draw(view);
  };
  voice.onerror = event => {
    if (event.error !== 'aborted') view.message.textContent = 'Voice search stopped · ' + event.error;
    stop();
  };
  voice.onend = stop;
  try {
    view.voice = voice;
    voice.start();
    view.mic.setAttribute('aria-pressed', 'true');
  } catch (error) {
    stop();
    view.message.textContent = error.message;
  }
}

function palette(state) {
  const dialog = document.createElement('dialog');
  dialog.id = 'quick-find';
  dialog.setAttribute('aria-label', 'Quick Command');
  dialog.innerHTML = `<div class="find-line">
    <svg aria-hidden="true" viewBox="0 0 24 24"><circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/></svg>
    <input type="search" aria-label="Quick Find" placeholder="Find tools, plants or rows" maxlength="220" autocomplete="off">
    <button aria-label="Voice search" aria-pressed="false"><svg viewBox="0 0 24 24"><rect x="9" y="2" width="6" height="13" rx="3"/>
    <path d="M5 10v2a7 7 0 0 0 14 0v-2m-7 9v3"/></svg></button>
    <button aria-label="Close search"><svg><use href="#close"/></svg></button></div>
    <output aria-live="polite"></output><div class="find-results"></div>
    <footer>Try “Add milk to Walmart List”</footer>`;
  const find = selector => dialog.querySelector(selector);
  const view = { state, dialog, input: find('input'), message: find('output'), results: find('.find-results'), mic: find('button') };
  view.mic.onclick = () => listen(view);
  find('button:last-child').onclick = () => dialog.close();
  view.input.oninput = () => draw(view);
  dialog.onkeydown = event => keys(event, view);
  dialog.onclose = () => {
    view.voice?.abort();
    view.results.replaceChildren();
    view.input.value = '';
    view.index = view.links = [];
  };
  document.body.append(dialog);
  return view;
}

function prepare(view) {
  const user = view.state.username;
  const can = hash => Boolean(resolveRoute(hash, user));
  const links = [...document.querySelectorAll('#menu-links a')];
  view.links = links.map(link => entry(link.children[1].firstChild.textContent, 'Workspace', link.hash));
  view.index = [...view.links];
  const tables = getSnapshot();
  if (can('#stockroom') && view.stock) view.index.push(...view.stock);
  if (tables && can('#drive-mode')) view.index.push(...fieldEntries(listCanonicalFarmRows(tables)));
  draw(view);
}

function refreshSearch(view) {
  if (!view.dialog.open || view.busy) return;
  try {
    prepare(view);
  } catch (error) {
    draw(view);
    view.message.textContent = 'Search incomplete · ' + error.message;
  }
}

export function wireQuickFind(state) {
  const view = palette(state);
  const trigger = document.createElement('button');
  trigger.id = 'quick-command';
  trigger.setAttribute('aria-label', 'Brain · Quick Command (Ctrl+K)');
  trigger.setAttribute('aria-keyshortcuts', 'Control+k Meta+k');
  trigger.setAttribute('aria-haspopup', 'dialog');
  trigger.innerHTML = view.dialog.querySelector('svg').outerHTML + '<span>Quick Command</span><kbd>Ctrl K</kbd>' +
    view.mic.innerHTML;
  document.getElementById('member').before(trigger);
  wireBrain(state, view.dialog.querySelector('footer'));
  document.getElementById('menu-links').before(document.querySelector('.bar [data-brain]'));
  view.dialog.querySelector('[data-brain]').addEventListener('click', () => view.dialog.close(), true);
  function open() {
    const root = document.documentElement;
    if (root.matches('[data-locked],[data-public]') || document.querySelector('dialog[open]')) return;
    view.dialog.showModal();
    view.input.focus();
    refreshSearch(view);
  }
  trigger.onclick = event => {
    open();
    if (view.dialog.open && trigger.lastElementChild.contains(event.target)) listen(view);
  };
  window.addEventListener('keydown', event => {
    if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 'k' || event.isComposing) return;
    event.preventDefault();
    if (!event.repeat) open();
  });
  return items => {
    view.stock = items && stockEntries(items);
    refreshSearch(view);
  };
}

// Hand deep links to the workspace's own filter handlers after mount.
export function applyQuickFind(panel, route) {
  const params = new URLSearchParams(location.hash.split('?')[1]);
  const find = params.get('find');
  if (!find) return;
  if (route.id === 'hub' && find === 'shopping') {
    panel.querySelector('.family-space')?.scrollIntoView({ block: 'start' });
    return;
  }
  if (route.id === 'stockroom') {
    const search = panel.querySelector('.sr-search input');
    if (!search) return;
    search.value = find;
    search.dispatchEvent(new Event('input', { bubbles: true }));
    panel.querySelector('.sr-product')?.scrollIntoView({ block: 'center' });
    return;
  }
  if (route.id !== 'drive-mode') return;
  const type = params.get('type');
  const button = [...panel.querySelectorAll('[data-plant-type]')].find(node => node.dataset.plantType === type);
  if (button?.getAttribute('aria-pressed') === 'false') button.click();
  const field = panel.querySelector('.drive-filters input');
  if (!field) return;
  field.value = find;
  field.dispatchEvent(new Event('input', { bubbles: true }));
  const card = [...panel.querySelectorAll('[data-item]')].find(node => node.dataset.item === find);
  const detail = card?.querySelector('.build-parts');
  if (params.has('row') && detail) detail.open = true;
  card?.scrollIntoView({ block: 'center' });
}
