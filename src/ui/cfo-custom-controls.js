function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

function popup(anchor, title) {
  const dialog = element('dialog', 'cfo-picker');
  dialog.setAttribute('aria-label', title);
  dialog.addEventListener('click', event => {
    if (event.target === dialog) dialog.close();
  });
  dialog.addEventListener('close', () => {
    dialog.remove();
    anchor.setAttribute('aria-expanded', 'false');
    if (anchor.isConnected && !anchor.closest('[inert]') && !document.querySelector('dialog[open]:not(.cfo-picker)')) {
      anchor.focus({ preventScroll: true });
    }
  }, { once: true });
  dialog.onkeydown = event => {
    const keys = ['ArrowDown', 'ArrowUp', 'Home', 'End'];
    if (!keys.includes(event.key)) return;
    event.preventDefault();
    const choices = [...dialog.querySelectorAll('button:enabled')];
    const index = choices.indexOf(document.activeElement);
    const next = [index + 1, index - 1, 0, -1][keys.indexOf(event.key)];
    choices.at(next % choices.length)?.focus();
  };
  return dialog;
}

function placeMenu(dialog, anchor) {
  const box = anchor.getBoundingClientRect();
  const width = Math.min(innerWidth - 20, Math.max(232, box.width));
  const height = Math.min(360, innerHeight - 32, Math.max(innerHeight - box.bottom, box.top) - 16);
  const left = Math.max(10, Math.min(box.left, innerWidth - width - 10));
  dialog.style.cssText = `width:${width}px;left:${left}px;max-height:${height}px`;
  document.body.append(dialog);
  anchor.setAttribute('aria-expanded', 'true');
  dialog.showModal();
  const top = box.bottom + dialog.offsetHeight + 12 < innerHeight ? box.bottom + 5 : box.top - dialog.offsetHeight - 5;
  dialog.style.top = Math.max(8, top) + 'px';
  const current = dialog.querySelector('[aria-current=true]:enabled');
  current?.focus({ preventScroll: true });
  current?.scrollIntoView({ block: 'nearest' });
}

// Options carry value, label and optional disabled flags. Values never enter HTML.
export function renderCustomDropdown(anchor, options, onSelect, current, title = 'Choose an option') {
  const dialog = popup(anchor, title);
  for (const item of options) {
    const button = element('button', '', item.label);
    button.type = 'button';
    button.disabled = Boolean(item.disabled);
    if (item.value === current) button.setAttribute('aria-current', 'true');
    button.onclick = () => {
      dialog.close();
      onSelect(item.value);
    };
    dialog.append(button);
  }
  placeMenu(dialog, anchor);
  return dialog;
}

export function openConfirmModal(message, { title = 'Confirm change', confirm = 'Confirm' } = {}) {
  const dialog = element('dialog', 'cfo-glass-dialog');
  dialog.setAttribute('aria-label', title);
  const actions = element('div', 'sync-foot');
  const cancel = element('button', '', 'Cancel');
  const accept = element('button', 'primary', confirm);
  cancel.onclick = () => dialog.close();
  accept.onclick = () => dialog.close('yes');
  actions.append(cancel, accept);
  dialog.append(element('h2', '', title), element('p', '', message), actions);
  document.body.append(dialog);
  return new Promise(resolve => {
    dialog.onclose = () => {
      dialog.remove();
      resolve(dialog.returnValue === 'yes');
    };
    dialog.showModal();
  });
}

function selectMenu(event) {
  const select = event.target;
  if (!(select instanceof HTMLSelectElement) || select.disabled || select.multiple || select.size > 1) return;
  if (select.closest('.stockroom')) return;
  if (event.type === 'keydown' && ![' ', 'Enter', 'ArrowDown', 'ArrowUp'].includes(event.key)) return;
  if (event.type === 'mousedown' && event.button !== 0) return;
  event.preventDefault();
  if (select.getAttribute('aria-expanded') === 'true') return;
  const options = Array.from(select.options, option => ({
    label: option.label, value: option.index, disabled: option.matches(':disabled')
  }));
  if (!options.length) return;
  renderCustomDropdown(select, options, index => {
    if (!select.isConnected || select.selectedIndex === index) return;
    select.selectedIndex = index;
    select.dispatchEvent(new Event('input', { bubbles: true }));
    select.dispatchEvent(new Event('change', { bubbles: true }));
  }, select.selectedIndex, select.getAttribute('aria-label') || 'Choose an option');
}

const pasteTargets = [
  'form[data-command="plan"] textarea[name="text"]',
  'form[data-command="csv"] textarea[name="text"]',
  '.brain-ui [data-ask] input[name="question"]'
].join(',');

function plainPaste(event) {
  const field = event.target;
  const data = event.clipboardData;
  if (!event.cancelable || event.defaultPrevented || !data?.types.includes('text/html')) return;
  if (event.currentTarget === field.ownerDocument && !field.matches?.(pasteTargets)) return;
  const multiline = field.tagName === 'TEXTAREA';
  if (!multiline && !(field.tagName === 'INPUT' && ['text', 'search', 'url', 'tel'].includes(field.type))) return;
  if (field.readOnly || field.disabled || field.matches?.(':disabled')) return;
  event.preventDefault();
  let text = data.getData('text/plain');
  if (!text) return;
  const { selectionStart: start, selectionEnd: end, maxLength } = field;
  text = multiline ? text.replace(/\r\n?/g, '\n') : text.replace(/[\r\n]+/g, ' ');
  if (maxLength >= 0) {
    const room = maxLength - field.value.length + end - start;
    if (room <= 0) return;
    text = text.slice(0, room).replace(/[\uD800-\uDBFF]$/, '');
  }
  if (!text) return;
  field.setRangeText(text, start, end, 'end');
  field.dispatchEvent(new Event('input', { bubbles: true }));
}

export function installPlainTextPasteGuard(target) {
  target.addEventListener('paste', plainPaste);
  return () => target.removeEventListener('paste', plainPaste);
}

export function wireCustomControls() {
  installPlainTextPasteGuard(document);
  for (const type of ['mousedown', 'click', 'keydown']) document.addEventListener(type, selectMenu, true);
  const forget = document.querySelector('#credentials [data-forget]');
  const signOut = forget.onclick;
  forget.onclick = async () => {
    const approved = await openConfirmModal('This clears the saved sign-in and closes the private vault on this device.',
      { title: 'Forget login?', confirm: 'Forget login' });
    if (approved && forget.closest('dialog').open) signOut();
  };
}

const pulses = [
  ['drive-mode', 'Drive Mode', 'map', 'plants'],
  ['av', 'Crop & Stand AV', 'sprout', 'ready matches'],
  ['que', 'Action Que', 'calendar', 'requests & holds'],
  ['storefront', 'Docks & Orders', 'store', 'open orders']
];

function link(hash, title, style) {
  const node = element('a', style, title);
  node.href = '#' + hash;
  return node;
}

export function syncCard(home) {
  const card = home.querySelector('.hero');
  card.querySelector('.landscape').remove();
  const heading = card.querySelector('h1');
  heading.textContent = 'Farm operations';
  const actions = card.querySelector('.actions');
  for (const [id, title] of [['sync', 'RUN SYNC'], ['print', 'Print'], ['install', 'Install App']]) {
    const button = document.getElementById(id);
    button.replaceChildren(button.querySelector('svg'), title);
    actions.append(button);
  }
  const title = element('div', 'sync-name');
  title.append(heading, card.querySelector('.date'));
  card.prepend(title);
  title.after(document.getElementById('sync-note'));
  const shortcut = link('map-zones/27.PH-POOL', '27.PH-POOL ↗', 'pool-shortcut');
  home.querySelector('.section-title').append(shortcut);
  const grid = home.querySelector('.metrics');
  grid.setAttribute('aria-label', 'Operational pulse');
  grid.replaceChildren(...pulses.map(([id, name, icon, caption]) => {
    const tile = link(id, '', 'pulse');
    tile.innerHTML = `<span class="pulse-name"><svg aria-hidden="true"><use href="#${icon}"/></svg>${name}</span>
      <span><strong>—</strong> <small>${caption}</small></span><svg aria-hidden="true"><use href="#next"/></svg>`;
    return tile;
  }));
}

const format = n => n == null ? '—' : n.toLocaleString('en-US');

function countLabel(count, unit) {
  if (count === 1) unit = unit === 'entries' ? 'entry' : unit.replace(/s$/, '');
  return format(count) + ' ' + unit;
}

function workspaceStats(data) {
  return {
    'map-zones': [data.zones, 'zones'], schedule: [data.tasks, 'open jobs'], inventory: [data.par, 'par targets'],
    woodshop: [data.skus, 'SKUs'], labor: [data.logs, 'logs'], finance: [data.entries, 'entries'],
    storefront: [data.orders?.length, 'open orders'], agronomy: [data.plants?.length, 'plant guides'],
    'ops-equipment': [data.equipment, 'service logs'], 'smart-field': [7, 'forecast days'],
    'table-management': [data.members, 'family members']
  };
}

function updateBadge(node, data, stats, vaultOpen) {
  const id = node.hash.slice(1);
  const title = node.children[1];
  const pill = title.querySelector('small') ?? element('small');
  if (id === 'farm-photos') {
    title.firstChild.textContent = 'Farm Photos';
    pill.removeAttribute('style');
    pill.textContent = data.photos ? data.pending + ' pending · ' + data.approved + ' live' : 'Review unavailable';
  } else if (id === 'household-banking') {
    pill.textContent = vaultOpen ? 'Unlocked' : 'PIN required';
  } else {
    const [count, unit] = stats[id] ?? [null, ''];
    pill.textContent = countLabel(count, unit);
  }
  if (!pill.parentNode) title.append(pill);
}

export function updateTiles(home, data, total, vaultOpen) {
  const stats = workspaceStats(data);
  const values = [total, data.ready, data.queue, data.orders?.length];
  const singular = ['plant', 'ready match', 'request or hold', 'open order'];
  home.querySelectorAll('.pulse strong').forEach((node, i) => {
    node.textContent = format(values[i]);
    node.nextElementSibling.textContent = values[i] === 1 ? singular[i] : pulses[i][3];
  });
  for (const node of home.querySelectorAll('#workspaces a')) updateBadge(node, data, stats, vaultOpen);
}
