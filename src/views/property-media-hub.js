import { icon, iconLabel } from '../ui/icons.js';
import { mountView as mountPool } from './pool-hangout-panel.js';
import { getSnapshot, syncNow, uploadPhotoToDrive } from '../core/cfo-data-client.js';
import { badge, driveId, photoCatalog, plans, farmPhotos, getApprovedPhotoForSlotOrBlock } from '../core/farm-photos-catalog.js';

export { driveId };

const photoStyle = 'display:block;min-width:0;width:100%;padding:0;cursor:zoom-in;overflow:hidden;border-radius:13px;background:#0e121a';
const placeholder = `<svg viewBox="0 0 520 235" style="display:block;width:100%;height:auto;fill:none;stroke:#816676;stroke-width:2" aria-hidden="true">
  <path d="M0 176L95 112L155 150L270 64L410 170L478 123L520 149M0 177H520M210 176V124L270 80L330 124V176M244 176V138H296V176M70 177V68M58 82L70 56L82 82M55 113L70 81L85 113"/>
  <circle cx="382" cy="62" r="22" stroke="#e78478"/>
  <text x="260" y="213" font-family="sans-serif" font-size="17" text-anchor="middle" stroke="none" fill="#e0c8be">Awaiting photo</text></svg>`;

function viewer(photo) {
  const dialog = document.createElement('dialog');
  dialog.setAttribute('aria-label', photo.alt);
  dialog.style.cssText = 'inset:0;margin:0;width:100vw;height:100dvh;max-width:none;max-height:none;padding:0;border:0;background:#09090b;overflow:hidden';
  dialog.innerHTML = `<div style="position:absolute;z-index:1;top:env(safe-area-inset-top);right:0;padding:12px;display:flex;gap:8px">
    <button data-less aria-label="Zoom out">−</button><button data-more aria-label="Zoom in">+</button><button data-dismiss>Close</button></div>
    <div class="canvas" style="height:100%;display:flex;justify-content:center;align-items:center;touch-action:none;cursor:grab;overflow:hidden">
      <img alt="" style="max-width:100%;max-height:100dvh;pointer-events:none;user-select:none"></div>`;
  document.body.append(dialog);
  dialog.addEventListener('close', () => dialog.remove(), { once: true });
  lightbox(dialog, photo);
}

const bundled = new Set(photoCatalog.filter(item => item.hasBundledAsset).map(item => item.src));
for (const file of Object.keys(plans)) bundled.add('./assets/' + file);

export function mediaSources(photo) {
  if (!photo) return [];
  const id = driveId(photo.driveUrl);
  if (id) return ['https://drive.google.com/thumbnail?id=' + id + '&sz=w2048'];
  return !photo.driveUrl && bundled.has(photo.src) ? [photo.src] : [];
}

function loadPhoto(target, photo, display) {
  const [src] = mediaSources(photo);
  if (target.dataset.source === src && (target.childElementCount || target.hasAttribute('aria-busy'))) return;
  if (target.tagName === 'BUTTON') {
    target.disabled = true;
    target.onclick = null;
  }
  target.removeAttribute('aria-busy');
  target.dataset.source = src || '';
  target.replaceChildren();
  if (!src) return display(null);
  target.setAttribute('aria-busy', 'true');
  const image = new Image();
  image.alt = photo.title;
  image.decoding = 'async';
  image.referrerPolicy = 'no-referrer';
  image.onload = () => {
    if (target.dataset.source !== src) return;
    target.removeAttribute('aria-busy');
    target.replaceChildren(image);
    display(image);
  };
  image.onerror = () => {
    if (target.dataset.source !== src) return;
    target.removeAttribute('aria-busy');
    display(null);
  };
  image.src = src;
}

export function photoPreview(button, photo, staging = false, ready) {
  button.type = 'button';
  button.style.cssText = photoStyle;
  button.setAttribute('aria-label', 'Enlarge ' + photo.title);
  if (!button.childElementCount) button.disabled = true;
  loadPhoto(button, photo, image => {
    button.disabled = !image;
    button.hidden = !staging && !image;
    if (!image && staging) button.innerHTML = placeholder;
    if (image) image.style.cssText = 'display:block;width:100%;max-height:48vh;object-fit:contain';
    button.onclick = image ? () => viewer(image) : null;
    ready?.(Boolean(image));
  });
}

export function placePhoto(host, photos, target) {
  const photo = getApprovedPhotoForSlotOrBlock(photos, target);
  host.hidden = !photo;
  if (!photo) return host.replaceChildren();
  const button = host.querySelector('button') ?? document.createElement('button');
  if (!button.parentNode) host.append(button);
  photoPreview(button, photo);
}

export function renderVision(hero, photos) {
  const barn = hero.querySelector('svg.landscape');
  const photo = getApprovedPhotoForSlotOrBlock(photos, 'HOME_HERO');
  let frame = hero.querySelector('[data-vision]');
  if (!photo) {
    frame?.remove();
    if (barn) barn.style.visibility = '';
    return;
  }
  if (!frame) {
    frame = document.createElement('div');
    frame.dataset.vision = '';
    frame.style.cssText = 'position:absolute;inset:0;z-index:-2;pointer-events:none';
    hero.prepend(frame);
  }
  loadPhoto(frame, photo, image => {
    if (barn) barn.style.visibility = image ? 'hidden' : '';
    if (!image) return;
    image.style.cssText = 'width:100%;height:100%;object-fit:cover;object-position:65% center';
    const shade = document.createElement('div');
    shade.style.cssText = 'position:absolute;inset:0;background:linear-gradient(108deg,#3b0719e0,#74051b45 62%,#09090b14)';
    frame.append(shade);
  });
}

async function jpeg(file) {
  if (!file?.type.startsWith('image/')) throw Error('Choose an image file.');
  const start = performance.now();
  const image = await createImageBitmap(file);
  const canvas = document.createElement('canvas');
  const scale = Math.min(1, 1600 / Math.max(image.width, image.height));
  canvas.width = Math.max(1, Math.round(image.width * scale));
  canvas.height = Math.max(1, Math.round(image.height * scale));
  try {
    const context = canvas.getContext('2d', { alpha: false });
    context.fillStyle = 'white';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
  } finally {
    image.close();
  }
  const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', .82));
  if (!blob) throw Error('JPEG conversion failed. Try another image.');
  const elapsed = Math.round(performance.now() - start);
  return { blob, elapsed };
}

function encodePhoto(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error);
    reader.onload = () => resolve(reader.result.split(',')[1]);
    reader.readAsDataURL(blob);
  });
}

function beginCapture(ctx) {
  const { state, signal } = ctx;
  if (state.cameraCaptureInFlight) throw Error('Finish the current photo first.');
  state.cameraCaptureInFlight = true;
  ctx.refreshRelease?.();
  let active = true;
  function finish() {
    if (!active) return;
    active = false;
    signal?.removeEventListener('abort', finish);
    state.cameraCaptureInFlight = false;
    ctx.refreshRelease?.();
  }
  signal?.addEventListener('abort', finish, { once: true });
  return finish;
}

export function bindPhotoPicker(input, ctx, status) {
  let finish;
  const release = () => {
    finish?.();
    finish = null;
  };
  input.addEventListener('cancel', release);
  input.addEventListener('change', release);
  input.onclick = event => {
    try {
      finish = beginCapture(ctx);
    } catch (error) {
      event.preventDefault();
      status.textContent = error.message;
    }
  };
}

export async function uploadPhoto(file, folderKey, name, ctx) {
  ctx.signal?.throwIfAborted();
  const finish = beginCapture(ctx);
  try {
    return await sendPhoto(file, folderKey, name, ctx);
  } finally {
    if (!ctx.signal?.aborted) finish();
  }
}

async function sendPhoto(file, folderKey, name, ctx) {
  const owner = ctx.state?.username;
  if (!owner || ctx.state.preview) throw Error('Sign in to upload a photo.');
  const [{ blob, elapsed }] = await Promise.all([jpeg(file), syncNow()]);
  const base64 = await encodePhoto(blob);
  ctx.signal?.throwIfAborted();
  if (ctx.state.username !== owner) throw Error('Session changed. Select the photo again.');
  const fileName = name + '_' + Date.now() + '.jpg';
  const receipt = await uploadPhotoToDrive({ folderKey, fileName, mimeType: 'image/jpeg', base64 });
  if (!/^[\w-]+$/.test(receipt?.fileId ?? '')) throw Error('Drive did not confirm the photo.');
  return { url: 'https://drive.google.com/file/d/' + receipt.fileId + '/view', elapsed };
}

function gesture(points) {
  const [a, b = a] = points.values();
  return {
    x: (a.clientX + b.clientX) / 2, y: (a.clientY + b.clientY) / 2,
    distance: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)
  };
}

function lightbox(dialog, photo) {
  const canvas = dialog.querySelector('.canvas');
  const image = canvas.querySelector('img');
  const points = new Map();
  let scale = 1;
  let x = 0;
  let y = 0;
  function zoom(value, dx = 0, dy = 0) {
    scale = Math.max(1, Math.min(8, value));
    const maxX = Math.max(0, (image.clientWidth * scale - canvas.clientWidth) / 2);
    const maxY = Math.max(0, (image.clientHeight * scale - canvas.clientHeight) / 2);
    x = Math.max(-maxX, Math.min(maxX, x + dx));
    y = Math.max(-maxY, Math.min(maxY, y + dy));
    image.style.transform = `translate(${x}px,${y}px) scale(${scale})`;
  }
  canvas.onpointerdown = event => {
    canvas.setPointerCapture(event.pointerId);
    points.set(event.pointerId, event);
  };
  canvas.onpointermove = event => {
    if (!points.has(event.pointerId)) return;
    const before = gesture(points);
    points.set(event.pointerId, event);
    const after = gesture(points);
    const ratio = before.distance ? after.distance / before.distance : 1;
    const factor = Math.max(1, Math.min(8, scale * ratio)) / scale;
    const dx = (before.x - canvas.clientWidth / 2 - x) * (1 - factor);
    const dy = (before.y - canvas.clientHeight / 2 - y) * (1 - factor);
    zoom(scale * ratio, after.x - before.x + dx, after.y - before.y + dy);
  };
  canvas.onlostpointercapture = event => points.delete(event.pointerId);
  dialog.querySelector('[data-more]').onclick = () => zoom(scale * 1.5);
  dialog.querySelector('[data-less]').onclick = () => zoom(scale / 1.5);
  dialog.querySelector('[data-dismiss]').onclick = () => dialog.close();
  dialog.onclose = () => points.clear();
  image.onerror = () => dialog.close();
  image.referrerPolicy = 'no-referrer';
  image.src = photo.src;
  image.alt = photo.alt;
  dialog.showModal();
  zoom(1);
}

function card(photo) {
  const article = document.createElement('article');
  article.className = 'cfo-card';
  const title = document.createElement('h3');
  title.textContent = photo.title;
  const preview = document.createElement('button');
  const caption = document.createElement('small');
  caption.textContent = photo.blockCodes.map(badge).join(' / ');
  article.append(title, preview, caption);
  photoPreview(preview, photo);
  if (photo.driveUrl) {
    const link = document.createElement('a');
    link.href = photo.driveUrl;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    iconLabel(link, 'external', 'Open original in Drive');
    article.append(link);
  }
  return article;
}

export function mountView(container, ctx) {
  container.innerHTML = `<div class="field-line"><h2>Vision &amp; blueprints</h2>
    <a class="cfo-btn-primary" href="#farm-photos">${icon('camera')} Stage &amp; review farm photos</a></div>
    <details class="cfo-card"><summary>${icon('waves')} Open 27.PH-POOL Build Plan &amp; Takeoff</summary>
      <div data-pool-photo></div><div data-build-plan></div></details>
    <div role="status"></div><div class="cfo-grid-2" data-gallery></div>
    <details class="cfo-card"><summary>Compare with interactive plan</summary><div data-vector></div></details>`;
  const refreshPool = mountPool(container.querySelector('[data-build-plan]'), ctx);
  const vector = container.querySelector('[data-vector]');
  const gallery = container.querySelector('[data-gallery]');
  const message = container.querySelector(':scope > [role=status]');
  const renderVector = () => {
    if (vector.parentElement.open) ctx.renderPlan(vector, getSnapshot()?.Crop_Blocks ?? []);
  };
  vector.parentElement.ontoggle = renderVector;
  function refresh(snapshot) {
    refreshPool();
    renderVector();
    let photos = [];
    try {
      photos = farmPhotos(snapshot);
      message.textContent = '';
    } catch (error) {
      message.textContent = error.message;
    }
    placePhoto(container.querySelector('[data-pool-photo]'), photos, 'POOL_BUILD');
    const live = photos.filter(photo => photo.status === 'APPROVED');
    const signature = JSON.stringify(live);
    if (!live.length && !message.textContent) message.textContent = 'Approved farm photos will appear here.';
    if (signature === gallery.dataset.photos) return;
    gallery.dataset.photos = signature;
    gallery.replaceChildren(...live.map(card));
  }
  refresh(getSnapshot());
  return refresh;
}
