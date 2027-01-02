import { iconLabel } from './icons.js';
import { tileOrder, pageSize } from '../core/tile-order.js';

const pageOf = index => Math.floor(index / pageSize);

function buildPages(home, count) {
  const track = home.querySelector('#home-modules');
  const pager = home.querySelector('#home-pages');
  track.replaceChildren();
  pager.replaceChildren();
  const total = Math.ceil(count / pageSize);
  for (let i = 0; i < total; i++) {
    const page = document.createElement('div');
    page.className = 'home-page';
    page.setAttribute('role', 'group');
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.pageIndex = String(i);
    button.setAttribute('aria-controls', track.id);
    const label = 'Page ' + (i + 1);
    button.setAttribute('aria-label', label);
    button.innerHTML = '<span>Page </span>' + (i + 1);
    page.setAttribute('aria-label', label + ' of ' + total);
    track.append(page);
    pager.append(button);
  }
  return { track, buttons: [...pager.children], pages: [...track.children] };
}

function homeArrow(event, home) {
  if (event.defaultPrevented || event.isComposing || event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return;
  if (!home.clientWidth || event.target.isContentEditable || event.target.closest?.('input,textarea,select,[role=textbox]')) return;
  if (document.querySelector('dialog[open], [aria-modal=true]:not([hidden])')) return;
  if (event.key === 'ArrowLeft') return -1;
  if (event.key === 'ArrowRight') return 1;
}

function attachPager({ home, track, pages, buttons, signal }) {
  const key = 'collyge.home.page';
  const clamp = value => Math.max(0, Math.min(pages.length - 1, value));
  let current = clamp(parseInt(sessionStorage.getItem(key), 10) || 0);
  const mark = index => {
    current = index;
    sessionStorage.setItem(key, String(index));
    for (const [i, button] of buttons.entries()) {
      if (i === index) button.setAttribute('aria-current', 'page');
      else button.removeAttribute('aria-current');
      pages[i].inert = i !== index;
    }
  };
  const distance = () => (track.scrollWidth - track.clientWidth) / Math.max(1, pages.length - 1);
  const move = (index, behavior = 'auto') => {
    if (behavior === 'instant') mark(index);
    track.scrollTo({ left: index * distance(), behavior });
  };
  for (const [index, button] of buttons.entries()) button.onclick = () => move(index);
  window.addEventListener('keydown', event => {
    const delta = homeArrow(event, home);
    if (!delta) return;
    const index = clamp(current + delta);
    event.preventDefault();
    buttons[index].focus({ preventScroll: true });
    move(index);
  }, { signal });
  track.addEventListener('scroll', () => {
    const width = distance();
    if (!track.clientWidth || !width) return;
    const index = clamp(Math.round(track.scrollLeft / width));
    if (current !== index) mark(index);
  }, { passive: true, signal });
  const resize = new ResizeObserver(() => {
    if (track.clientWidth) move(current, 'instant');
  });
  resize.observe(track);
  mark(current);
  signal.addEventListener('abort', () => resize.disconnect(), { once: true });
  return index => move(index, 'instant');
}

function control(text, action, value, label, disabled = false) {
  const button = document.createElement('button');
  button.type = 'button';
  if (action === 'step') iconLabel(button, value < 0 ? 'back' : 'arrow');
  else button.textContent = text;
  button.dataset[action] = value;
  button.setAttribute('aria-label', label);
  button.disabled = disabled;
  return button;
}

function tools(slot, index, count, pages) {
  const group = document.createElement('div');
  group.className = 'tile-tools';
  const name = slot.querySelector('a').children[1].firstChild.textContent;
  group.append(control('', 'step', -1, 'Move ' + name + ' earlier', !index));
  for (let i = 0; i < pages; i++) {
    const label = 'Move ' + name + ' to page ' + (i + 1);
    group.append(control('P' + (i + 1), 'jump', i, label, pageOf(index) === i));
  }
  group.append(control('', 'step', 1, 'Move ' + name + ' later', index === count - 1));
  return group;
}

function place(ctx) {
  const ids = ctx.order.read();
  ctx.reorderMenu(ids);
  for (const [index, id] of ids.entries()) {
    const slot = ctx.slots.get(id);
    const link = slot.firstElementChild;
    link.inert = ctx.editing;
    slot.querySelector('.tile-tools')?.remove();
    if (ctx.editing) slot.append(tools(slot, index, ids.length, ctx.pages.length));
    ctx.pages[pageOf(index)].append(slot);
  }
}

function setEditing(ctx, active) {
  ctx.editing = active;
  ctx.home.classList.toggle('organizing', active);
  ctx.reset.hidden = !active;
  ctx.toggle.textContent = active ? 'Done' : 'Organize';
  ctx.toggle.setAttribute('aria-pressed', String(active));
  place(ctx);
}

function moveTile(ctx, id, position) {
  const before = ctx.order.read();
  ctx.order.move(id, position);
  if (before === ctx.order.read()) return;
  place(ctx);
  ctx.show(pageOf(position));
  const slot = ctx.slots.get(id);
  slot.focus({ preventScroll: true });
}

function bindControls(ctx) {
  const { home, signal, toggle, reset } = ctx;
  toggle.addEventListener('click', () => setEditing(ctx, !ctx.editing), { signal });
  reset.addEventListener('click', () => {
    ctx.order.reset();
    place(ctx);
    ctx.show(0);
  }, { signal });
  home.addEventListener('click', event => {
    const slot = event.target.closest('.home-slot');
    if (!slot || !ctx.editing) return;
    event.preventDefault();
    const button = event.target.closest('button');
    if (!button) return;
    const { jump, step } = button.dataset;
    const id = slot.dataset.slot;
    const target = jump == null ? ctx.order.read().indexOf(id) + Number(step) : Number(jump) * pageSize;
    moveTile(ctx, id, target);
  }, { signal });
  window.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || !ctx.editing || document.querySelector('dialog[open]')) return;
    setEditing(ctx, false);
    toggle.focus();
  }, { signal });
}

function bindHold(ctx) {
  const { track, signal } = ctx;
  let start;
  let timer;
  const cancel = () => {
    clearTimeout(timer);
    start = null;
  };
  track.addEventListener('pointerdown', event => {
    cancel();
    if (ctx.editing || event.pointerType === 'mouse' || !event.isPrimary || !event.target.closest('.home-slot')) return;
    start = event;
    timer = setTimeout(() => setEditing(ctx, true), 500);
  }, { signal });
  track.addEventListener('pointermove', event => {
    if (!start) return;
    if (Math.hypot(event.clientX - start.clientX, event.clientY - start.clientY) > 10) cancel();
  }, { signal });
  track.addEventListener('contextmenu', event => {
    if (start || ctx.editing) event.preventDefault();
  }, { signal });
  for (const type of ['pointerup', 'pointercancel', 'dragstart', 'blur']) window.addEventListener(type, cancel, { signal });
  signal.addEventListener('abort', cancel, { once: true });
}

function bindDrag(ctx) {
  const { home, signal } = ctx;
  let source;
  let target;
  const clear = () => {
    target?.classList.remove('drop-here');
    source?.classList.remove('moving');
    source = target = null;
  };
  home.addEventListener('dragstart', event => {
    source = event.target.closest('.home-slot');
    if (!source) return;
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.clearData();
    event.dataTransfer.setData('application/x-cfo-tile', source.dataset.slot);
    source.classList.add('moving');
  }, { signal });
  home.addEventListener('dragover', event => {
    if (!source) return;
    target?.classList.remove('drop-here');
    target = event.target.closest('.home-slot,[data-page-index]');
    if (!target) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
    target.classList.add('drop-here');
  }, { signal });
  home.addEventListener('drop', event => {
    if (!source) return;
    event.preventDefault();
    const drop = event.target.closest('.home-slot,[data-page-index]');
    const id = source.dataset.slot;
    clear();
    if (!drop) return;
    const { slot, pageIndex } = drop.dataset;
    const targetIndex = slot ? ctx.order.read().indexOf(slot) : Number(pageIndex) * pageSize;
    moveTile(ctx, id, targetIndex);
  }, { signal });
  home.addEventListener('dragend', clear, { signal });
}

function createSlot(tile) {
  const slot = document.createElement('div');
  slot.className = 'home-slot';
  slot.dataset.slot = tile.dataset.module;
  slot.tabIndex = -1;
  slot.draggable = true;
  tile.draggable = false;
  slot.append(tile);
  return slot;
}

export function arrangeHome(home, tiles, username, reorderMenu, active, signal) {
  const feedback = home.querySelector('#tile-feedback');
  feedback.textContent = '';
  const warn = message => { feedback.textContent = message; };
  const order = tileOrder([...tiles.keys()], username, warn);
  const slots = new Map([...tiles].map(([id, tile]) => [id, createSlot(tile)]));
  const ctx = {
    home, signal, slots, order, reorderMenu, ...buildPages(home, tiles.size),
    toggle: home.querySelector('#organize'), reset: home.querySelector('#reset-tiles')
  };
  setEditing(ctx, false);
  if (!active || !ctx.pages.length) return;
  ctx.show = attachPager(ctx);
  bindControls(ctx);
  bindHold(ctx);
  bindDrag(ctx);
}
