import { stockCatalog } from '../core/stockroom-overview.js';
import { reorderItem } from '../services/hub-portals.js';
import { openStockroomAdapter, stockroomTab } from '../ui/stockroom-catalog.js';
import { directory, layout, navigation, photoFallback, railButtons, renderItems } from '../ui/stockroom-catalog.js';
import { openForm, itemModal } from '../ui/stockroom-forms.js';
import { pendingCards } from '../ui/item-photos.js';
import { intakeQueue } from '../services/intake-queue.js';
import { backfillPhotos, missingPhotos } from '../services/intake-client.js';
import { openConfirmModal } from '../ui/cfo-custom-controls.js';
import { renderProjects } from '../ui/stockroom-projects.js';

function filters() {
  return { department: '', aisle: '', stock: '', location: '', query: '' };
}

function note(view, message) {
  view.root.querySelector('.sr-note').textContent = message;
}

function updateBackfill(view) {
  const button = view.root.querySelector('[data-backfill]');
  const count = missingPhotos(view.data.items).length;
  button.querySelector('span').textContent = 'Generate Missing Photos (' + count + ')';
  button.disabled = Boolean(view.generating) || !count;
}

async function generateMissing(view) {
  if (view.adapter.mode !== 'ai') {
    return note(view, 'Add OPENAI_API_KEY or GEMINI_API_KEY to .env and start the local server to auto-generate studio stock photos, or tap any item card to upload a photo.');
  }
  const items = missingPhotos(view.data.items);
  if (view.generating || !items.length) return;
  const approved = await openConfirmModal(
    'Send product names and identifiers for ' + items.length + ' items to your image provider? Charges may apply. ' +
    'Stay in Stock Room while photos are generated. Leaving stops the batch after the current item.',
    { title: 'Generate missing photos?', confirm: 'Generate photos' });
  if (!approved || view.signal.aborted) return;
  view.generating = true;
  updateBackfill(view);
  try {
    await backfillPhotos(view.adapter, items, view.signal, view.message);
  } finally {
    view.generating = false;
    if (!view.signal.aborted) updateBackfill(view);
  }
}

function refresh(view) {
  if (view.signal.aborted) return;
  const { root, tab } = view;
  try {
    view.data = view.adapter.read();
    updateBackfill(view);
    view.catalog = stockCatalog(view.data, tab);
    navigation(root, tab, view.catalog, view.data.projects);
    root.querySelector('.sr-catalog').hidden = tab === 'PROJECTS';
    if (tab === 'PROJECTS') return renderProjects(view);
    directory(root, view.catalog, view.filter);
    renderItems(view);
  } catch (error) {
    note(view, error.message);
  }
}

function reset(view, tab) {
  const hash = tab === 'ALL' ? '#stockroom' : '#stockroom?tab=' + tab;
  if (location.hash !== hash) history.replaceState(history.state, '', hash);
  view.tab = tab;
  view.filter = filters();
  view.root.querySelector('[type=search]').value = '';
  view.root.querySelector('.sr-filters').hidden = true;
  view.root.querySelector('[data-filter]').setAttribute('aria-expanded', 'false');
  view.root.querySelector('.sr-depts').scrollLeft = 0;
  view.root.querySelector('.sr-chips').scrollLeft = 0;
  refresh(view);
  window.scrollTo(0, 0);
}

function reveal(view, category) {
  Object.assign(view.filter, { department: category.department, aisle: category.id });
  refresh(view);
  for (const selected of view.root.querySelectorAll('.sr-catalog [aria-pressed=true]')) {
    selected.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
}

function dispatch(view, action, input) {
  if (input.id && ['step', 'manageStock', 'saveItem'].includes(action)) {
    view.filter.retainedId = input.id;
    view.filter.retainedQuery = view.filter.query;
  }
  return view.adapter.dispatch(action, input);
}

function focusItem(view, id, control) {
  if (view.signal.aborted) return;
  const card = [...view.root.querySelectorAll('.sr-product')].find(row => row.dataset.id === id);
  if (!card) return;
  const button = card.querySelector(control);
  const target = button?.disabled ? card.querySelector('[data-increase]') : button;
  target?.focus({ preventScroll: true });
  target?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

function afterSave(view, action, result, input) {
  if (view.signal.aborted) return;
  if (action === 'manageStock') return focusItem(view, input.id, '[data-manage]');
  if (action === 'step') return focusItem(view, input.id, '[data-increase]');
  if (action === 'saveItem' && input.id && !input.intake) return focusItem(view, input.id, '[data-edit]');
  if (action === 'newAisle') return reveal(view, result);
  if (action !== 'saveItem') return;
  const category = view.data.categories.find(row => row.id === result.primary_category_id);
  reset(view, view.tab === 'ALL' ? 'ALL' : category.top_tab);
  reveal(view, category);
  focusItem(view, result.id, '[data-edit]');
}

function toggle(root, control, target, open) {
  const panel = root.querySelector(target);
  const show = open ?? panel.hidden;
  panel.hidden = !show;
  root.querySelector(control).setAttribute('aria-expanded', String(show));
}

function closeMenu(root) {
  toggle(root, '[data-options]', '.sr-options', false);
}

function search(view, value) {
  delete view.filter.retainedId;
  view.filter.query = value;
  renderItems(view);
}

function listen(view) {
  const Speech = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!Speech) return note(view, 'Voice search is unavailable in this browser. Type a search instead.');
  if (view.speech) return view.speech.stop();
  const speech = new Speech();
  speech.lang = 'en-US';
  speech.onresult = event => {
    if (view.signal.aborted) return;
    const field = view.root.querySelector('[type=search]');
    field.value = event.results[0][0].transcript;
    note(view, '');
    search(view, field.value);
  };
  speech.onerror = event => note(view, 'Voice search stopped (' + event.error + ').');
  speech.onend = () => {
    view.speech = null;
    if (view.root.querySelector('.sr-note').textContent === 'Listening…') note(view, '');
  };
  speech.start();
  view.speech = speech;
  note(view, 'Listening…');
}

function browse(view, key) {
  if (key.page || 'clear' in key) return reset(view, key.page || view.tab);
  if ('filter' in key) return toggle(view.root, '[data-filter]', '.sr-filters');
  if ('mic' in key) return listen(view);
  if (key.scroll) {
    const rail = view.root.querySelector('.sr-depts');
    rail.scrollBy({ left: Number(key.scroll) * rail.clientWidth * 0.8, behavior: 'smooth' });
    return;
  }
  if ('dept' in key || 'aisle' in key || 'building' in key) delete view.filter.retainedId;
  if ('building' in key) view.filter.location = key.building;
  if ('dept' in key) {
    view.filter.department = key.dept;
    view.filter.aisle = '';
    view.root.querySelector('.sr-chips').scrollLeft = 0;
  }
  if ('aisle' in key) view.filter.aisle = key.aisle;
  refresh(view);
}

async function click(view, target) {
  const { root, adapter } = view;
  const button = target.closest('button');
  const key = button?.dataset;
  if (!key || (button.form && button.type === 'submit')) return;
  if ('options' in key) return toggle(root, '[data-options]', '.sr-options');
  closeMenu(root);
  note(view, '');
  if ('backfill' in key) return generateMissing(view);
  if (key.reorder) {
    const id = button.closest('.sr-product').dataset.id;
    return reorderItem(key.reorder, view.data.items.find(item => item.id === id));
  }
  if ('close' in key) return root.querySelector('dialog').close();
  if (key.start) return adapter.dispatch('startProject', { id: key.start });
  if (key.complete) return adapter.dispatch('completeProject', { id: key.complete });
  if (key.remove) return adapter.dispatch('removeRequirement', { id: key.remove });
  if (key.increase || key.manage) return openForm(view, key);
  if (key.delta) {
    const id = button.closest('[data-id]').dataset.id;
    await view.dispatch('step', { id, delta: Number(key.delta), to: view.filter.location });
    return focusItem(view, id, '[data-delta="' + key.delta + '"]');
  }
  if (button.closest('.sr-catalog') && !button.matches('[data-intake],[data-mode],[data-new-aisle]')) return browse(view, key);
  if (key.page || 'clear' in key) return browse(view, key);
  openForm(view, key);
}

function bind(view) {
  const { root, signal } = view;
  root.addEventListener('error', photoFallback, true);
  root.onclick = async event => {
    try {
      await click(view, event.target);
    } catch (error) {
      note(view, error.message);
    }
  };
  root.querySelector('[type=search]').oninput = event => search(view, event.target.value);
  root.querySelector('.sr-filters').onchange = ({ target }) => {
    delete view.filter.retainedId;
    view.filter[target.name] = target.value;
    refresh(view);
  };
  document.addEventListener('click', event => {
    if (!event.target.closest('.sr-split')) closeMenu(root);
  }, { signal });
  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || document.querySelector('dialog[open]') || root.querySelector('.sr-options').hidden) return;
    event.preventDefault();
    closeMenu(root);
    root.querySelector('[data-options]').focus();
  }, { signal, capture: true });
  const rail = root.querySelector('.sr-depts');
  rail.onscroll = () => railButtons(root);
  const observer = new ResizeObserver(() => railButtons(root));
  observer.observe(rail);
  signal.addEventListener('abort', () => {
    observer.disconnect();
    view.speech?.abort();
  }, { once: true });
}

function restoreFilters(view) {
  const owner = view.current.username;
  const key = 'collyge.stockroom.filters';
  const prior = JSON.parse(sessionStorage.getItem(key) || 'null');
  sessionStorage.removeItem(key);
  const reload = performance.getEntriesByType('navigation')[0]?.type === 'reload';
  if (reload && prior && prior.owner === owner && prior.tab === view.tab) {
    view.filter = { ...filters(), ...prior.filter };
    view.root.querySelector('[type=search]').value = view.filter.query;
  }
  window.addEventListener('pagehide', () => {
    const stockroom = { owner, tab: view.tab, filter: view.filter };
    sessionStorage.setItem(key, JSON.stringify(stockroom));
  }, { signal: view.signal });
}

export async function mountView(container, ctx) {
  const root = document.createElement('section');
  root.className = 'stockroom';
  root.innerHTML = layout();
  container.replaceChildren(root);
  const view = { root, current: ctx.state, signal: ctx.signal, tab: stockroomTab(location.hash), filter: filters() };
  view.message = text => note(view, text);
  view.adapter = await openStockroomAdapter(ctx.signal, () => refresh(view), view.message);
  if (view.signal.aborted) return;
  view.queue = intakeQueue(view.adapter.background ?? view.adapter, jobs => pendingCards(root, jobs), view.message);
  view.review = (draft, manual) => itemModal(view, draft, manual);
  view.dispatch = (action, input) => dispatch(view, action, input);
  view.saved = (action, result, input) => afterSave(view, action, result, input);
  restoreFilters(view);
  bind(view);
  refresh(view);
}
