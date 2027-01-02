import { mountFeed, loadPhotos, escapeText as esc } from '../ui/family-feed.js';
import { isActive } from '../core/family-board.js';

function badge(snap) {
  const minutes = Math.ceil((Date.parse(snap.expires_at) - Date.now()) / 60000);
  return minutes < 60 ? minutes + 'm left' : Math.floor(minutes / 60) + 'h ' + minutes % 60 + 'm left';
}

function ring(snap) {
  return `<button data-view="${esc(snap.id)}"><img data-photo="${esc(snap.id)}" alt="">
    <strong>${esc(snap.author_name)}</strong><small>${badge(snap)}</small></button>`;
}

function viewer(root, list, signal) {
  const dialog = document.createElement('dialog');
  dialog.className = 'fb-viewer';
  dialog.innerHTML = '<button data-close>Close</button><button data-view><img alt="Flash photo">' +
    '<strong></strong><span></span><small></small></button>';
  root.append(dialog);
  let active, rows = [];
  function show(snap) {
    if (!snap || !isActive(snap)) return dialog.close();
    const image = list.querySelector('[data-view="' + CSS.escape(snap.id) + '"] img');
    if (!image?.src) return;
    active = snap.id;
    dialog.querySelector('img').src = image.src;
    dialog.querySelector('strong').textContent = snap.author_name;
    dialog.querySelector('span').textContent = snap.body;
    dialog.querySelector('small').textContent = badge(snap) + ' · Tap for next';
    if (!dialog.open) dialog.showModal();
  }
  dialog.onclose = () => {
    active = null;
    dialog.querySelector('img').removeAttribute('src');
  };
  dialog.querySelector('[data-close]').onclick = () => dialog.close();
  dialog.querySelector('[data-view]').onclick = () => {
    const next = rows[rows.findIndex(row => row.id === active) + 1];
    if (next) list.querySelector('[data-view="' + CSS.escape(next.id) + '"]')?.scrollIntoView({ block: 'nearest' });
    show(next);
  };
  list.onclick = event => {
    const id = event.target.closest('button')?.dataset.view;
    if (id) show(rows.find(row => row.id === id));
  };
  signal.addEventListener('abort', () => dialog.close(), { once: true });
  return snaps => {
    rows = snaps;
    if (dialog.open) show(rows.find(row => row.id === active));
  };
}

function flash(root, ctx, { list, status }) {
  list.className = 'fb-rings';
  const { signal } = ctx;
  const observe = loadPhotos(root, 'flash', signal, status);
  const update = viewer(root, list, signal);
  let timer, snaps = [];
  function render() {
    clearTimeout(timer);
    if (signal.aborted) return;
    snaps = snaps.filter(snap => isActive(snap));
    const images = new Map([...list.querySelectorAll('img[src]')].map(image => [image.dataset.photo, image.src]));
    list.innerHTML = snaps.map(ring).join('') || '<p>No active snaps. Photos disappear after 24 hours.</p>';
    for (const img of list.querySelectorAll('img')) {
      if (images.has(img.dataset.photo)) img.src = images.get(img.dataset.photo);
    }
    update(snaps);
    observe();
    if (!snaps.length || document.visibilityState !== 'visible') return;
    const remaining = snaps.map(row => Date.parse(row.expires_at) - Date.now());
    timer = setTimeout(render, Math.max(1, Math.min(60000, ...remaining)));
  }
  signal.addEventListener('abort', () => clearTimeout(timer), { once: true });
  document.addEventListener('visibilitychange', render, { signal });
  return tables => {
    snaps = [...(tables.flash_snaps || [])].reverse();
    render();
  };
}

function legacy(board, ctx) {
  mountFeed(board, ctx, ui => flash(board, ctx, ui));
}

export function mountView(root, ctx) {
  if (ctx.state.username && !ctx.state.preview) {
    return import('./snap-view.js').then(view => {
      if (!ctx.signal.aborted) return view.mountView(root, { ...ctx, legacy });
    });
  }
  legacy(root, ctx);
}
