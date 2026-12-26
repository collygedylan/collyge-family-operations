import { mountView as mountPool } from './pool-hangout-panel.js';
import { getSnapshot, syncNow, uploadPhotoToDrive, upsertRow } from '../core/cfo-data-client.js';

const key = 'property_media_json';
const slots = {
  vision: 'Aerial Property Vision Photo',
  pool: '27.PH-POOL · Pool Hangout',
  blueprint: 'Master Site & Planting Blueprint',
  zones: 'Aerial Zone Map',
  greenhouse: '30×84 Greenhouse',
  woodshop: '32×30 East-Hill Wood Shop',
  stand: '52×58 Roadside Stand'
};

const css = `
.property-hub{display:grid;gap:16px;margin-top:14px}
.property-hub [data-slot]{min-width:0;gap:12px}
.property-hub .media-grid{display:grid;gap:12px;grid-template-columns:minmax(0,1fr)}
.property-hub .media-grid.compare{grid-template-columns:repeat(auto-fit,minmax(min(100%,330px),1fr))}
.property-hub .media-grid > div{overflow:auto}
.property-hub .photo{width:100%;padding:0;overflow:hidden;cursor:zoom-in;background:#09090b;border-radius:12px}
.property-hub .photo img{display:block;width:100%;max-height:65vh;object-fit:contain}
.property-hub .empty{padding:24px;background:var(--slate);border-radius:12px;text-align:center;color:var(--text-muted)}
.property-hub .buttons{display:flex;flex-wrap:wrap;align-items:center;gap:10px}
.property-hub .lightbox{width:100vw;height:100dvh;max-height:none;max-width:none;
  padding:0;border:none;border-radius:0;background:#09090b;overflow:hidden}
.property-hub .lightbox .buttons{position:absolute;z-index:1;top:env(safe-area-inset-top);right:0;padding:12px}
.property-hub .canvas{height:100%;display:flex;justify-content:center;align-items:center;touch-action:none;cursor:grab;overflow:hidden}
.property-hub .canvas img{max-width:100%;max-height:100dvh;pointer-events:none;user-select:none}
`;

function media(snapshot) {
  const raw = snapshot?.App_Settings.find(row => row.key === key)?.value;
  const pins = raw ? JSON.parse(raw) : {};
  if (!pins || Array.isArray(pins) || typeof pins !== 'object') throw Error('Invalid property media setting.');
  return pins;
}

export function driveId(url) {
  if (typeof url !== 'string' || !url.startsWith('https://drive.google.com/')) return;
  const link = new URL(url);
  const id = /^\/file\/d\/([\w-]+)(?:\/|$)/.exec(link.pathname)?.[1] ?? link.searchParams.get('id');
  if (id && /^[\w-]+$/.test(id)) return id;
}

export function mediaSources(slot, pin) {
  const id = driveId(pin);
  const urls = id ? ['https://drive.google.com/thumbnail?id=' + id + '&sz=w2048'] : [];
  const file = { vision: 'homestead-vision', blueprint: 'homestead-blueprint', pool: 'pool-hangout-render', zones: 'google-earth-zones' }[slot];
  if (file) urls.push('./assets/' + file + '.jpg', './assets/' + file + '.png');
  return urls;
}

function loadPhoto(target, slot, pin, display) {
  const urls = mediaSources(slot, pin);
  const source = JSON.stringify(urls);
  const drawing = urls.find(url => url.endsWith('.jpg'));
  if (drawing) urls.splice(urls.indexOf(drawing) + 1, 0, drawing.replace('.jpg', '.svg'));
  const sketch = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 280"><rect width="600" height="280" fill="#131820"/>'
    + '<path d="M40 213H560 M116 130L216 60L316 130V212H116V130L345 130L445 60L216 60 M445 60L515 130V212H316 M186 212V156H232V212 M368 157H463V188H368Z" fill="none" stroke="#deac88" stroke-width="3"/>'
    + '<text x="300" y="255" text-anchor="middle" font-family="sans-serif" fill="#fbd4b4">' + slots[slot] + ' · concept</text></svg>';
  urls.push('data:image/svg+xml,' + encodeURIComponent(sketch));
  if (target.dataset.sources === source) return;
  target.dataset.sources = source;
  target.replaceChildren();
  display(false);
  const image = new Image();
  image.alt = slots[slot];
  image.referrerPolicy = 'no-referrer';
  image.onload = () => {
    if (target.dataset.sources !== source) return;
    target.replaceChildren(image);
    display(true, image.src.startsWith('https://drive.google.com/'));
  };
  function tryNext() {
    if (target.dataset.sources !== source || !urls.length) return;
    image.src = urls.shift();
  }
  image.onerror = tryNext;
  tryNext();
}

export function renderVision(hero, snapshot) {
  const barn = hero.querySelector('svg.landscape');
  let frame = hero.querySelector('[data-vision]');
  if (!frame) {
    frame = document.createElement('div');
    frame.dataset.vision = '';
    frame.style.cssText = 'position:absolute;inset:0;z-index:-2;pointer-events:none';
    hero.prepend(frame);
  }
  const pin = media(snapshot).vision;
  loadPhoto(frame, 'vision', pin, visible => {
    if (barn) barn.style.visibility = visible ? 'hidden' : '';
    if (!visible) return;
    frame.firstChild.style.cssText = 'width:100%;height:100%;object-fit:cover;object-position:65% center';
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

async function pinPhoto(slot, file, ctx) {
  const previous = media(getSnapshot())[slot];
  const user = ctx.state.username;
  const photo = await uploadPhoto(file, 'Zones', slot, ctx);
  ctx.signal?.throwIfAborted();
  const pins = media(getSnapshot());
  if (user !== ctx.state.username || previous !== pins[slot]) {
    throw Error('Drive upload complete. The session or pin changed, so the prior pin was kept.');
  }
  upsertRow('App_Settings', { key, value: JSON.stringify({ ...pins, [slot]: photo.url }) });
  return photo.elapsed;
}

function gesture(points) {
  const [a, b = a] = points.values();
  return {
    x: (a.clientX + b.clientX) / 2, y: (a.clientY + b.clientY) / 2,
    distance: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)
  };
}

function lightbox(dialog) {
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
  return photo => {
    image.onerror = () => {
      image.removeAttribute('src');
      dialog.close();
      delete photo.parentElement.dataset.sources;
      photo.closest('.property-hub').querySelector('[data-retry]').click();
    };
    image.src = photo.src;
    image.alt = photo.alt;
    dialog.showModal();
    zoom(1);
  };
}

function card(slot) {
  const compare = slot === 'blueprint' ? '<button class="cfo-btn-secondary" aria-pressed="false" data-compare>Compare with interactive plan</button>' : '';
  return `<article class="cfo-card" data-slot="${slot}">
    <h3>${slots[slot]}</h3>
    <div class="media-grid">
      <div>
        <button class="photo" type="button" hidden></button>
        <small data-source></small>
        <p class="empty">No preview available. Pin an image or check Drive access.</p>
      </div>
      ${compare ? '<div data-vector hidden></div>' : ''}
    </div>
    <div class="buttons">
      <button class="cfo-btn-primary" data-upload>📷 Upload / Replace Photo</button>
      <input type="file" accept="image/*" hidden>
      ${compare}
      <a data-drive hidden target="_blank" rel="noopener noreferrer">Open original in Drive ↗</a>
    </div>
    <div role="status"></div>
  </article>`;
}

function gallery() {
  const extra = Object.keys(slots).slice(4).map(card).join('');
  return `<style>${css}</style>
    <div class="buttons"><h2>Property vision &amp; master blueprints</h2><button data-retry>Reload images</button></div>
    <p>Tap an image to zoom. Pinning a new image replaces the displayed version and keeps the old file in Drive.</p>
    <div data-warning role="status"></div>
    <details class="cfo-card"><summary>🏊 Open 27.PH-POOL Build Plan &amp; Takeoff</summary><div data-build-plan></div></details>
    <div class="cfo-grid-2">${['vision','pool','blueprint','zones'].map(card).join('')}</div>
    <h2>Building &amp; Zone Blueprints</h2>${extra}
    <dialog class="lightbox" aria-label="Full-screen property image">
      <div class="buttons"><button data-less aria-label="Zoom out">−</button>
        <button data-more aria-label="Zoom in">+</button><button data-dismiss>Close</button></div>
      <div class="canvas"><img alt=""></div>
    </dialog>`;
}

function patchSlot(article, pins) {
  const slot = article.dataset.slot;
  const link = article.querySelector('[data-drive]');
  const id = driveId(pins[slot]);
  link.hidden = !id;
  if (id) link.href = 'https://drive.google.com/file/d/' + id + '/view';
  const button = article.querySelector('.photo');
  loadPhoto(button, slot, pins[slot], (visible, drive) => {
    button.hidden = !visible;
    article.querySelector('.empty').hidden = visible;
    const fallback = id ? 'Concept shown. Check access to the pinned Drive file.' : 'Concept drawing · replace with a property photo';
    article.querySelector('[data-source]').textContent = visible ? (drive ? 'Pinned in Drive' : fallback) : '';
  });
}

function patchGallery(root, snapshot, ctx) {
  const warning = root.querySelector('[data-warning]');
  let pins = {};
  try {
    pins = media(snapshot);
    warning.textContent = ctx.state.preview ? 'Sign in to pin photos to Drive.' : '';
  } catch (error) {
    warning.textContent = 'Could not read the pinned photos. ' + error.message;
  }
  try {
    for (const article of root.querySelectorAll('[data-slot]')) patchSlot(article, pins);
    const vector = root.querySelector('[data-vector]');
    if (!vector.hidden && snapshot) ctx.renderPlan(vector, snapshot.Crop_Blocks);
  } catch (error) {
    warning.textContent = error.message;
  }
}

async function upload(article, file, ctx) {
  const button = article.querySelector('[data-upload]');
  const status = article.querySelector('[role=status]');
  if (!file || button.disabled) return;
  button.disabled = true;
  status.textContent = 'Preparing JPEG and uploading to Drive…';
  try {
    const elapsed = await pinPhoto(article.dataset.slot, file, ctx);
    const timing = elapsed < 150 ? 'JPEG' : 'JPEG · above 150 ms target';
    status.textContent = `Drive upload confirmed · ${timing} · ${elapsed} ms · Pin saved locally for Sheets sync.`;
  } catch (error) {
    status.textContent = error.message;
  } finally {
    button.disabled = false;
  }
}

export function mountView(container, ctx) {
  const root = document.createElement('section');
  root.className = 'property-hub';
  root.innerHTML = gallery();
  container.replaceChildren(root);
  const show = lightbox(root.querySelector('dialog'));
  root.querySelector('[data-retry]').onclick = () => {
    for (const photo of root.querySelectorAll('.photo')) delete photo.dataset.sources;
    patchGallery(root, getSnapshot(), ctx);
  };
  for (const article of root.querySelectorAll('[data-slot]')) {
    const file = article.querySelector('input');
    article.querySelector('[data-upload]').onclick = () => {
      file.value = '';
      file.click();
    };
    bindPhotoPicker(file, ctx, article.querySelector('[role=status]'));
    file.addEventListener('change', () => upload(article, file.files[0], ctx));
    const photo = article.querySelector('.photo');
    photo.onclick = () => show(photo.querySelector('img'));
  }
  const compare = root.querySelector('[data-compare]');
  const vector = root.querySelector('[data-vector]');
  compare.onclick = () => {
    vector.hidden = !vector.hidden;
    compare.setAttribute('aria-pressed', String(!vector.hidden));
    vector.parentElement.classList.toggle('compare', !vector.hidden);
    patchGallery(root, getSnapshot(), ctx);
  };
  const refreshPool = mountPool(root.querySelector('[data-build-plan]'), ctx);
  const refresh = snapshot => {
    refreshPool();
    patchGallery(root, snapshot, ctx);
  };
  refresh(getSnapshot());
  return refresh;
}
