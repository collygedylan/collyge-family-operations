import { icon } from '../ui/icons.js';
import { getSnapshot, subscribe } from '../core/cfo-data-client.js';
import { savedLogin } from '../core/family-auth.js';
import {
  assignable, badge, canReview, farmPhotos, photoStats, plans, savePhoto
} from '../core/farm-photos-catalog.js';
import { pastedPoint, resolveZone } from '../core/zone-code-registry.js';
import { bindPhotoPicker, photoPreview, uploadPhoto } from './property-media-hub.js';

const filters = {
  pending: 'Pending Approval', live: 'Approved & Placed', all: 'All Photos',
  trees: '27.CT–31.CT', beds: '27.LS', pool: '27.PH-POOL'
};

const css = `
.farm-photos {display:grid;gap:14px;grid-template-columns:minmax(0,1fr)}
.farm-photos .fp-line {display:flex;align-items:center;gap:9px;flex-wrap:wrap}
.farm-photos .fp-intro {display:flex;flex-wrap:wrap;gap:12px;align-items:center;justify-content:space-between}
.farm-photos .fp-intro b {display:block;color:#fe9da5;letter-spacing:.1em;text-transform:uppercase;font-size:12px}
.farm-photos .fp-filters {display:flex;gap:6px;overflow-x:auto;padding-bottom:7px}
.farm-photos .fp-filters button {flex:none;font-size:13px;border-radius:24px}
.farm-photos .fp-label {display:inline-block;border-radius:20px;font-size:12px;padding:5px 10px;background:#551425;color:#ffdbdc}
.farm-photos .fp-label[data-state=PENDING] {background:#432e1b;color:#ffd49a}
.farm-photos .fp-label[data-state=APPROVED] {background:#153737;color:#99efda}
.farm-photos .fp-status:not(:empty) {position:sticky;top:var(--photo-clearance);z-index:3;
  padding:12px;border:1px solid #823348;border-radius:10px;background:#301722}
.farm-photos .fp-status[data-error=true] {color:#ffb6bc}
.farm-photos .fp-grid {display:grid;gap:14px;grid-template-columns:repeat(auto-fit,minmax(min(100%,370px),1fr));align-items:start}
.farm-photos .fp-grid article {min-width:0;gap:12px}
.farm-photos .fp-grid form,.farm-photos [data-new] {display:grid;gap:10px;padding:12px;grid-template-columns:minmax(0,1fr)}
.farm-photos .fp-grid h3 {margin:0;font-size:20px}
.farm-photos small,.farm-photos p {color:var(--text-muted);line-height:1.5}
.farm-photos .fp-actions {display:grid;gap:9px;grid-template-columns:minmax(0,1fr)}
.farm-photos .fp-gps {font-variant-numeric:tabular-nums}
.farm-photos :is(input,select,button) {min-width:0;max-width:100%;white-space:normal;overflow-wrap:anywhere}
.farm-photos [data-preview][aria-busy=true] {aspect-ratio:16/9}
.farm-photos .fp-grid [data-preview]:disabled {opacity:1;cursor:default}
.farm-photos a {display:inline-flex;align-items:center;min-height:42px;color:#ffadb6}
.farm-photos [data-new][hidden] {display:none}
`;

function layout() {
  const kpis = ['Total Staged', 'Pending Approval', 'Approved & Placed', 'Custom Uploads'];
  const buttons = Object.entries(filters).map(([key, label]) => `<button data-filter="${key}">${label}</button>`);
  return `<style>${css}</style>
    <div class="fp-intro"><div><b>Property library</b><p>Review a photo and its camera pin before placement.</p></div>
      <button class="cfo-btn-primary" data-add hidden>+ Add New Area Photo</button></div>
    <dl class="cfo-kpi-strip">${kpis.map(label => `<div><dt>${label}</dt><dd>—</dd></div>`).join('')}</dl>
    <div role="status" aria-live="polite" class="fp-status"></div>
    <form data-new hidden>
      <h3>New area photo</h3>
      <label class="cfo-field">Planting lot or area<select name="code"></select></label>
      <label class="cfo-field">Image source<select name="source"><option value="">Phone or computer</option></select></label>
      <input type="file" name="photo" accept="image/*" aria-label="Select or take a photo">
      <label class="cfo-field">Google Earth · Lat, Lng<input class="fp-gps" name="pin" required placeholder="Latitude, longitude"></label>
      <div class="fp-line"><button type="button" data-gps>${icon('pin')} Use phone GPS</button><small data-location></small></div>
      <div class="fp-line"><button class="cfo-btn-primary">Stage for review</button><button type="button" data-cancel>Cancel</button></div>
    </form>
    <nav class="fp-filters" aria-label="Filter farm photos">${buttons.join('')}</nav>
    <p data-empty hidden>No photos match this filter.</p>
    <div class="fp-grid"></div>`;
}

function matches(photo, key) {
  if (key === 'pending') return photo.status === 'PENDING';
  if (key === 'live') return photo.status === 'APPROVED';
  if (key === 'trees') return photo.blockCodes.some(code => /^\d\d\.CT-/.test(code));
  if (key === 'beds') return photo.blockCodes.some(code => code.startsWith('27.LS-'));
  if (key === 'pool') return photo.targetSlot === 'POOL_BUILD';
  return true;
}

function filter(view, key) {
  view.filter = key;
  for (const button of view.root.querySelectorAll('[data-filter]')) {
    button.setAttribute('aria-pressed', String(key === button.dataset.filter));
  }
  for (const card of view.grid.children) card.hidden = !matches(card.photo, key);
  view.root.querySelector('[data-empty]').hidden = Boolean(view.grid.querySelector('article:not([hidden])'));
}

function places(photo) {
  if (photo.targetSlot === 'HOME_HERO') return 'Home Hero Banner + Vision Hub';
  if (photo.targetSlot === 'VISION_HUB') return 'Vision Hub';
  const targets = ['Zone Drawer'];
  if (photo.blockCodes.some(code => resolveZone(code)?.areas[0].quantity)) targets.push('Agronomy Card');
  if (photo.targetSlot === 'POOL_BUILD') targets.push('Pool Build');
  return [...targets, 'Vision Hub'].join(' + ');
}

function canEdit(ctx) {
  const user = ctx.state.username;
  return !ctx.state.preview && canReview(user) && savedLogin()?.username === user;
}

function status(view, text, error = false) {
  view.message.dataset.error = String(error);
  view.message.textContent = text;
}

function pinFields(photo, edit) {
  const pin = photo.lat + ', ' + photo.lng;
  const url = `#map-zones/${photo.blockCodes[0]}?lat=${photo.lat}&lng=${photo.lng}`;
  const input = `<form data-pin><label class="cfo-field">Google Earth · Lat, Lng
    <input name="pin" class="fp-gps" value="${pin}" required></label>
    <button>Save pin &amp; return to review</button></form>`;
  return `${edit ? input : `<span class="fp-gps">Google Earth · ${pin}</span>`}
    <a href="${url}">${icon('map')} Fly to Pin on Satellite Map</a>`;
}

function actions(photo, edit) {
  if (!edit) return '<small>Read only · Dylan and Clarissa review placements.</small>';
  const approve = '<button class="cfo-btn-primary" disabled data-review="approve">Approve &amp; Place in Zone</button>';
  const undo = '<button data-review="unpublish">Unpublish / Back to Review</button>';
  return `<div class="fp-actions">${photo.status === 'APPROVED' ? undo : approve}</div>`;
}

function card(view, photo, edit) {
  const article = document.createElement('article');
  article.className = 'cfo-card';
  article.photo = photo;
  const upload = edit ? '<button data-upload>' + icon('camera') + ' Upload / Replace Photo</button><input type="file" accept="image/*" hidden>' : '';
  const live = photo.status === 'APPROVED';
  const labels = photo.blockCodes.map(code => `<span class="fp-label">${badge(code)}</span>`);
  article.innerHTML = `<div class="fp-line"><span class="fp-label" data-state="${photo.status}">${live ? 'Approved &amp; placed' : 'Pending Review'}</span>
    <small>${photo.driveUrl ? 'Drive upload' : photo.id}</small></div>
    <h3></h3><button data-preview disabled></button>${upload}<small data-detail></small><p></p>
    <div class="fp-line">${labels.join('')}</div><div><b>Places Into:</b> ${places(photo)}</div>
    ${pinFields(photo, edit)}<small data-audit></small>${actions(photo, edit)}`;
  article.querySelector('h3').textContent = photo.title;
  article.querySelector('p').textContent = photo.description;
  if (live) article.querySelector('[data-audit]').textContent = 'Approved by ' + photo.approvedBy + ' · ' + new Date(photo.approvedAt).toLocaleString();
  const approve = article.querySelector('[data-review=approve]');
  photoPreview(article.querySelector('[data-preview]'), photo, true, loaded => {
    if (approve) approve.disabled = !loaded;
    const missing = photo.driveUrl ? 'Check Drive access or replace this photo.' : 'Awaiting ' + photo.src.split('/').pop() + ' or an upload.';
    article.querySelector('[data-detail]').textContent = loaded ? 'Tap to enlarge · pinch to zoom' : missing;
  });
  if (edit) bindReplacement(view, article);
  return article;
}

function refresh(view) {
  if (view.busy || view.ctx.signal?.aborted) return;
  try {
    const photos = farmPhotos(getSnapshot());
    const edit = canEdit(view.ctx);
    const key = JSON.stringify([edit, photos]);
    if (key === view.key) return;
    const totals = Object.values(photoStats(photos));
    view.root.querySelectorAll('dd').forEach((tile, i) => { tile.textContent = totals[i]; });
    view.root.querySelector('[data-add]').hidden = !edit;
    if (!edit) view.form.hidden = true;
    view.grid.replaceChildren(...photos.map(photo => card(view, photo, edit)));
    view.key = key;
    filter(view, view.filter);
  } catch (error) {
    view.key = null;
    view.grid.replaceChildren();
    view.form.hidden = true;
    view.root.querySelector('[data-add]').hidden = true;
    status(view, error.message, true);
  }
}

async function dispatch(view, change, file) {
  if (view.busy || !canEdit(view.ctx)) return;
  view.busy = true;
  view.grid.inert = view.form.inert = true;
  status(view, file ? 'Preparing JPEG and uploading to Drive…' : 'Saving to Sheets…');
  try {
    const receipt = file && await uploadPhoto(file, 'Zones', change.photo?.id ?? 'Farm', view.ctx);
    await savePhoto({ ...change, driveUrl: receipt?.url }, view.ctx.signal);
    if (change.type === 'add') closeForm(view);
    if (['replace', 'add', 'unpublish', 'pin'].includes(change.type)) view.filter = 'pending';
    if (change.type === 'approve') view.filter = 'live';
    const timing = receipt ? ' · JPEG ' + receipt.elapsed + ' ms' : '';
    const result = change.type === 'approve' ? 'Approved and placed.' : 'Saved to Pending Review.';
    status(view, result + timing);
  } catch (error) {
    status(view, error.message, true);
  } finally {
    view.grid.inert = view.form.inert = false;
    view.busy = false;
    refresh(view);
  }
}

function bindReplacement(view, article) {
  const file = article.querySelector('[type=file]');
  bindPhotoPicker(file, view.ctx, view.message);
  article.querySelector('[data-upload]').onclick = () => file.click();
  file.addEventListener('change', () => {
    const image = file.files[0];
    file.value = '';
    if (image) dispatch(view, { type: 'replace', photo: article.photo }, image);
  });
}

function locate(view) {
  const field = view.form.elements.pin;
  const note = view.form.querySelector('[data-location]');
  const request = ++view.request;
  note.textContent = 'Locating…';
  const failure = error => {
    if (request === view.request) note.textContent = error.message + ' Enter a pin manually.';
  };
  if (!navigator.geolocation) return failure(Error('GPS unavailable.'));
  navigator.geolocation.getCurrentPosition(({ coords }) => {
    if (request !== view.request || view.form.hidden) return;
    field.value = coords.latitude.toFixed(7) + ', ' + coords.longitude.toFixed(7);
    note.textContent = 'Accuracy ±' + Math.round(coords.accuracy) + ' m · verify before saving.';
  }, failure, { enableHighAccuracy: true, maximumAge: 0, timeout: 12000 });
}

function closeForm(view) {
  view.request++;
  view.form.reset();
  view.form.elements.photo.hidden = false;
  view.form.hidden = true;
}

function bindNew(view) {
  const { form, root, ctx } = view;
  for (const code of assignable) form.elements.code.add(new Option(badge(code), code));
  for (const [file, name] of Object.entries(plans)) form.elements.source.add(new Option(name, file));
  bindPhotoPicker(form.elements.photo, ctx, view.message);
  form.elements.source.onchange = () => { form.elements.photo.hidden = Boolean(form.elements.source.value); };
  form.elements.pin.oninput = () => {
    view.request++;
    form.querySelector('[data-location]').textContent = 'Manual pin';
  };
  root.querySelector('[data-add]').onclick = () => {
    if (view.busy || !form.hidden) return;
    form.hidden = false;
    locate(view);
    form.scrollIntoView({ block: 'center' });
  };
  form.querySelector('[data-gps]').onclick = () => locate(view);
  form.querySelector('[data-cancel]').onclick = () => closeForm(view);
}

function submit(view, form) {
  try {
    const [lat, lng] = pastedPoint(form.elements.pin.value);
    if (form.dataset.pin !== undefined) return dispatch(view, { type: 'pin', photo: form.closest('article').photo, lat, lng });
    const file = form.elements.source.value;
    const image = file ? null : form.elements.photo.files[0];
    if (!file && !image) throw Error('Choose or take a photo first.');
    return dispatch(view, { type: 'add', code: form.elements.code.value, file, lat, lng }, image);
  } catch (error) {
    status(view, error.message, true);
  }
}

export function mountView(container, ctx) {
  const root = document.createElement('section');
  root.className = 'cfo-page farm-photos';
  root.innerHTML = layout();
  container.replaceChildren(root);
  const view = { root, ctx, request: 0, grid: root.querySelector('.fp-grid'), form: root.querySelector('[data-new]'),
    message: root.querySelector('.fp-status'), filter: 'all' };
  bindNew(view);
  root.onsubmit = event => {
    event.preventDefault();
    submit(view, event.target);
  };
  root.onclick = event => {
    const button = event.target.closest('button');
    if (!button || view.busy) return;
    if (button.dataset.filter) filter(view, button.dataset.filter);
    if (button.dataset.review) dispatch(view, { type: button.dataset.review, photo: button.closest('article').photo });
  };
  const dispose = subscribe(() => refresh(view));
  ctx.signal?.addEventListener('abort', dispose, { once: true });
  refresh(view);
  return dispose;
}
