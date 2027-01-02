import { iconLabel } from './icons.js';
import { driveId } from '../core/farm-photos-catalog.js';

function encode(image, limit, quality) {
  const scale = Math.min(1, limit / Math.max(image.width, image.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(image.width * scale));
  canvas.height = Math.max(1, Math.round(image.height * scale));
  try {
    const context = canvas.getContext('2d', { alpha: false });
    context.imageSmoothingQuality = 'high';
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const jpeg = canvas.toDataURL('image/jpeg', quality);
    if (!jpeg.startsWith('data:image/jpeg;base64,')) throw Error('Could not encode photo as JPEG.');
    return jpeg;
  } finally {
    canvas.width = canvas.height = 0;
  }
}

export async function compressDualTierPhoto(file) {
  if (!file?.type?.startsWith('image/')) throw Error('Choose an image file.');
  const image = await createImageBitmap(file);
  try {
    return { thumb: encode(image, 480, 0.78), master: encode(image, 2560, 0.86) };
  } finally {
    image.close();
  }
}

function driveImage(id, width) {
  return 'https://drive.google.com/thumbnail?id=' + encodeURIComponent(id) + '&sz=w' + width;
}

function photoSource(photo) {
  if (!photo) return null;
  const url = typeof photo === 'string' ? photo : photo.url;
  const id = url && driveId(url);
  if (id) {
    const thumbId = /^[\w-]+$/.test(photo.thumbFileId ?? '') ? photo.thumbFileId : id;
    return { master: driveImage(id, 2560), thumb: driveImage(thumbId, 480),
      link: 'https://drive.google.com/file/d/' + id + '/view' };
  }
  const master = photo.master ?? photo.src ?? url;
  const thumb = photo.thumb ?? master;
  const safe = value => typeof value === 'string' && (/^(blob:|data:image\/)/.test(value) || URL.canParse(value, location.href)
    && new URL(value, location.href).origin === location.origin);
  if (!safe(master) || !safe(thumb)) return null;
  return { master, thumb };
}

export function attachCardPhoto(card, photos) {
  if (!photos.length) return;
  const host = document.createElement('div');
  host.className = 'op-thumb';
  showPhotos(host, photos, true);
  if (host.childElementCount) card.prepend(host);
}

export function showPhotos(host, photos, compact = false) {
  const entries = photos.map(photoSource).filter(Boolean);
  host.replaceChildren();
  const list = compact ? entries.slice(-1) : entries;
  for (const [i, photo] of list.entries()) {
    const index = compact ? entries.length - 1 : i;
    const button = document.createElement('button');
    button.type = 'button';
    button.setAttribute('aria-label', 'Open photo ' + (index + 1) + ' of ' + entries.length);
    const image = document.createElement('img');
    image.referrerPolicy = 'no-referrer';
    image.loading = 'lazy';
    image.alt = '';
    image.onerror = () => { iconLabel(button, 'camera', String(index + 1)); };
    image.src = photo.thumb;
    button.append(image);
    if (!compact) button.append('UPLOADED');
    button.onclick = event => {
      event.stopPropagation();
      openGesturePhotoViewer(photos, index);
    };
    host.append(button);
  }
}

const styles = `
html:has(dialog.gesture-viewer[open]){overflow:hidden;overscroll-behavior:none}
dialog.gesture-viewer[open]{position:fixed;inset:0;display:grid;place-items:center;width:100vw;height:100dvh;
 max-width:none;max-height:none;border:none;margin:0;padding:0;border-radius:0;background:#050508;color:white;
 touch-action:none;overscroll-behavior:none;overflow:hidden;user-select:none;cursor:zoom-in}
.gesture-viewer::backdrop{background:#050508}
.gesture-viewer img{display:block;width:100%;height:100%;position:absolute;inset:0;object-fit:contain;
 max-height:none;pointer-events:none;will-change:transform;transform-origin:center}
.gesture-viewer output{position:absolute;bottom:calc(18px + env(safe-area-inset-bottom));left:50%;transform:translateX(-50%);
 padding:5px 12px;background:#101014b8;border-radius:15px;font:600 12px/1.5 system-ui;white-space:nowrap;pointer-events:none}
.gesture-viewer p{position:relative;padding:16px;text-align:center}.gesture-viewer a{color:#ffd4dc}
.gesture-viewer [hidden]{display:none}
`;

const clamp = (n, max) => Math.min(max, Math.max(-max, n));
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

function draw(view, dragX = 0, dragY = 0) {
  const { dialog, image, scale } = view;
  const width = dialog.clientWidth, height = dialog.clientHeight;
  const w = image.naturalWidth || width, h = image.naturalHeight || height;
  const fit = Math.min(width / w, height / h) * scale;
  view.x = clamp(view.x, Math.max(0, (w * fit - width) / 2));
  view.y = clamp(view.y, Math.max(0, (h * fit - height) / 2));
  image.style.transform = `translate3d(${view.x + dragX}px,${view.y + dragY}px,0) scale(${scale})`;
  dialog.style.cursor = scale === 1 ? 'zoom-in' : 'grab';
  view.counter.textContent = `${view.index + 1} / ${view.photos.length} · ${Number(scale.toFixed(1))}×`;
}

function zoom(view, amount, from, to = from) {
  const scale = Math.max(1, Math.min(4, amount));
  const factor = scale / view.scale;
  view.x = (view.x - from.x) * factor + to.x;
  view.y = (view.y - from.y) * factor + to.y;
  view.scale = scale;
  draw(view);
}

function show(view, index) {
  view.index = (index + view.photos.length) % view.photos.length;
  const photo = view.photos[view.index];
  Object.assign(view, { x: 0, y: 0, scale: 1, tap: null, start: null });
  view.pointers.clear();
  view.note.hidden = true;
  const image = new Image();
  image.alt = 'Photo ' + (view.index + 1);
  image.referrerPolicy = 'no-referrer';
  image.onload = () => {
    if (view.image === image) draw(view);
  };
  image.onerror = () => {
    if (view.image !== image) return;
    image.hidden = true;
    view.note.hidden = false;
    view.note.textContent = 'Photo unavailable. ';
    if (photo.link) {
      const link = document.createElement('a');
      link.href = photo.link;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.textContent = 'Open in Drive';
      view.note.append(link);
    }
  };
  view.image.replaceWith(image);
  view.image = image;
  image.src = photo.master;
  draw(view);
}

function point(view, event) {
  return { x: event.clientX - view.dialog.clientWidth / 2, y: event.clientY - view.dialog.clientHeight / 2 };
}

function down(view, event) {
  if (event.button !== 0 || event.target.closest('a') || view.pointers.size >= 2) return;
  const p = point(view, event);
  view.dialog.setPointerCapture(event.pointerId);
  view.pointers.set(event.pointerId, p);
  view.start = view.pointers.size === 1 ? p : null;
  if (!view.start) view.tap = null;
}

function move(view, event) {
  const old = view.pointers.get(event.pointerId);
  if (!old) return;
  const p = point(view, event);
  view.pointers.set(event.pointerId, p);
  if (view.pointers.size === 2) {
    const other = [...view.pointers.values()].find(value => value !== p);
    const ratio = distance(p, other) / Math.max(1, distance(old, other));
    return zoom(view, view.scale * ratio, mid(old, other), mid(p, other));
  }
  if (view.scale > 1) {
    view.x += p.x - old.x;
    view.y += p.y - old.y;
    return draw(view);
  }
  if (!view.start) return;
  const dx = p.x - view.start.x, dy = p.y - view.start.y;
  if (Math.abs(dx) > Math.abs(dy)) draw(view, dx, 0);
  else draw(view, 0, Math.max(0, dy));
}

function tap(view, p) {
  const time = performance.now();
  if (view.tap && time - view.tap.time < 320 && distance(view.tap, p) < 32) {
    view.tap = null;
    return zoom(view, view.scale > 1 ? 1 : 2.5, p);
  }
  view.tap = { ...p, time };
}

function release(view, event) {
  if (!view.pointers.delete(event.pointerId)) return;
  const start = view.start;
  view.start = null;
  draw(view);
  if (!start || event.type !== 'pointerup') return;
  const p = point(view, event);
  if (distance(start, p) < 10) return tap(view, p);
  view.tap = null;
  if (view.scale > 1) return;
  const dx = p.x - start.x, dy = p.y - start.y;
  if (dy > 75 && dy > Math.abs(dx)) return view.dialog.close();
  if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy)) show(view, view.index - Math.sign(dx));
}

function listen(view) {
  const { dialog } = view;
  const lifetime = new AbortController();
  const signal = lifetime.signal;
  dialog.onpointerdown = event => down(view, event);
  dialog.onpointermove = event => move(view, event);
  dialog.onpointerup = dialog.onpointercancel = dialog.onlostpointercapture = event => release(view, event);
  dialog.addEventListener('wheel', event => {
    event.preventDefault();
    const delta = event.deltaY * (event.deltaMode ? 20 : 1);
    zoom(view, view.scale * Math.exp(-delta * 0.002), point(view, event));
  }, { passive: false });
  dialog.onkeydown = event => {
    if (event.key === 'ArrowLeft') show(view, view.index - 1);
    if (event.key === 'ArrowRight') show(view, view.index + 1);
    if (event.key === 'Escape') {
      event.preventDefault();
      dialog.close();
    }
  };
  window.addEventListener('resize', () => draw(view), { signal });
  window.addEventListener('hashchange', () => dialog.close(), { signal });
  dialog.onclose = () => {
    lifetime.abort();
    dialog.remove();
  };
}

export function openGesturePhotoViewer(photos, startIndex = 0) {
  const entries = photos.map(photoSource).filter(Boolean);
  if (!entries.length) throw Error('No photos to view.');
  const dialog = document.createElement('dialog');
  dialog.className = 'gesture-viewer';
  dialog.setAttribute('aria-label', 'Photos · Swipe or use arrow keys. Pinch to zoom. Swipe down or press Escape to close.');
  dialog.innerHTML = `<style>${styles}</style><img alt=""><p hidden></p><output aria-live="polite"></output>`;
  const view = { dialog, photos: entries, pointers: new Map(), image: dialog.querySelector('img'),
    note: dialog.querySelector('p'), counter: dialog.querySelector('output') };
  document.body.append(dialog);
  listen(view);
  dialog.showModal();
  show(view, Number.isInteger(startIndex) ? Math.max(0, Math.min(startIndex, entries.length - 1)) : 0);
  return dialog;
}
