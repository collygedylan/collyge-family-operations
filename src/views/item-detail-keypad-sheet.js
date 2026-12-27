import { focusPlantTag, mountPlantPanel } from '../core/mulch-calculator-engine.js';
import { savePlantTags } from '../core/plant-tag-registry.js';
import * as client from '../core/cfo-data-client.js';
import { canAccess, canEditRow, canUnlock, requireCapability } from '../core/family-auth.js';
import { driveId } from '../core/farm-photos-catalog.js';
import { farmKey, resolveCanonicalFarmRow } from '../engine/canonical-farm-row.js';
import { publishFarmRowEvaluation } from '../engine/publish-farm-evaluation.js';
import { bindPhotoPicker } from './property-media-hub.js';
import { nextValue } from '../ui/fast-keypad.js';
import { mountView as mountCommands } from './plant-card-tabs-panel.js';

const fields = ['spec', 'plantedQty', 'matchPct', 'soilPh', 'avNote'];
const labels = ['SPEC', 'PLANTED / ON HAND', 'LOC MATCH %', 'SOIL pH', 'AV / FIELD NOTE'];
const keys = ['1','2','3','4','5','6','7','8','9','.','0','⌫'];
const units = ["' H", '#', ' Pot', ' gal'];
const css = `
html:has(.item-sheet[open]) { overflow:hidden; overscroll-behavior:none; }
.item-sheet { width:min(100%,490px); height:min(700px,96svh); max-height:96svh; max-width:100%;
  margin:auto auto 0; padding:14px 14px max(14px,env(safe-area-inset-bottom)); border:1px solid #ffffff25;
  border-radius:20px 20px 0 0; background:linear-gradient(165deg,#26090d,#110e12 35%,#09090b);
  overflow:auto; overscroll-behavior:contain; }
.item-sheet[open] { display:grid; grid-template-columns:minmax(0,1fr); grid-template-rows:auto auto auto minmax(125px,1fr) 74px 34px auto; gap:10px; }
.item-sheet:has(.plant-panel[hidden]) { grid-template-rows:auto auto minmax(125px,1fr) 74px 34px auto; }
.item-sheet .line { display:flex; gap:7px; align-items:center; justify-content:space-between; }
.item-sheet .line b { overflow:hidden; white-space:nowrap; text-overflow:ellipsis; }
.item-sheet .line small { color:var(--rose); }
.item-sheet .line button { flex:none; }
.item-sheet label { margin:0; color:var(--rose); font-size:12px; font-weight:700; }
.item-sheet input { font-size:16px; min-height:44px; height:46px; margin:3px 0; }
.item-sheet .num { display:grid; gap:6px; grid-template-columns:repeat(3,1fr); grid-template-rows:repeat(4,1fr) 36px; }
.item-sheet .num button { touch-action:none; min-height:0; border-radius:10px; font-size:21px; padding:1px;
  background:#211d24; border-color:#ffffff20; }
.item-sheet .units { grid-column:1/-1; display:flex; gap:6px; }
.item-sheet .units button { flex:1; font-size:14px; }
.item-sheet .files { min-width:0; max-width:100%; justify-content:start; }
.item-sheet .drive-photos{display:flex;gap:8px;max-width:100%;overflow:auto}.item-sheet .drive-photos:empty{display:none}
.item-sheet .drive-photos a{display:grid;gap:3px;flex:none;color:#79e7b2;font-size:10px;text-decoration:none;font-weight:700}
.item-sheet .drive-photos img{width:78px;height:48px;border-radius:7px;object-fit:cover}
.item-sheet .files button { font-size:12px; padding:8px; }
.item-sheet [data-status] { font-size:12px; line-height:1.35; color:#ffd4d6; margin:0; overflow:auto; }
.item-sheet footer button { flex:1; padding:8px; }
.item-sheet footer [data-next] { flex:2; }
.item-sheet .field-note { font-size:14px; color:#d9c9cf; align-self:center; }
@media(min-width:640px) { .item-sheet { margin:auto; border-radius:20px; } }
`;

export function nextField(field) {
  const index = fields.indexOf(field);
  if (index < 0) throw Error('Unknown field');
  return fields[index + 1] ?? 'markDone';
}

function layout() {
  return `<style>${css}</style>
    <div class="line"><b></b><button data-close aria-label="Close Item Detail" autofocus>✕</button></div>
    <div class="plant-panel" hidden></div>
    <div><div class="line"><small data-zone></small><small data-ready></small></div>
    ${labels.map((label, i) => `<label hidden>${i+1}/5 · ${label}<input name="${fields[i]}" autocomplete="off"></label>`).join('')}</div>
    <div class="num">${keys.map(k => `<button data-key>${k}</button>`).join('')}
      <div class="units">${units.map(k => `<button data-key>${k}</button>`).join('')}<button data-key>Clear</button></div>
    </div>
    <div class="field-note" hidden>Record field observations, availability or picking instructions. A photo is optional.</div>
    <div class="line files"><input type="file" accept="image/*" multiple hidden>
      <button data-photo>📷 Photo</button><button data-retry hidden>Retry</button><div class="drive-photos"></div></div>
    <div data-status aria-live="polite"></div>
    <footer class="line"><button data-prev>Back</button><button data-save>Save</button>
      <button class="cfo-btn-primary" data-next>NEXT ▸</button></footer>`;
}

export function showPhotos(host, photos) {
  const previous = new Map(Array.from(host.children, link => [link.dataset.id, link]));
  for (const photo of photos) {
    const id = driveId(photo.url);
    if (!id || previous.delete(id)) continue;
    const link = document.createElement('a');
    link.href = 'https://drive.google.com/file/d/' + id + '/view';
    link.dataset.id = id;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    const image = document.createElement('img');
    image.referrerPolicy = 'no-referrer';
    image.loading = 'lazy';
    image.alt = 'Open photo';
    image.onerror = () => image.remove();
    image.src = 'https://drive.google.com/thumbnail?id=' + id + '&sz=w160';
    link.append(image, '✓ UPLOADED');
    host.append(link);
  }
  for (const removed of previous.values()) removed.remove();
}

function showReady(view) {
  const count = Number(view.inputs.plantedQty.value);
  const pct = Number(view.inputs.matchPct.value);
  const same = count === view.row.plantedQty && pct === view.row.matchPct;
  const ready = same ? view.row.readyMatchQty : Math.round(pct / 100 * count);
  view.ready.textContent = 'Ready match · ' + (Number.isFinite(ready) ? ready : '—');
}

function step(view, field) {
  view.field = field;
  const note = field === 'avNote';
  const spec = field === 'spec';
  const locked = view.row.completedLock.locked;
  const input = view.inputs[field];
  view.labels.forEach(label => { label.hidden = label.lastChild !== input; });
  view.pad.hidden = note || input.readOnly;
  view.info.hidden = !view.pad.hidden;
  view.units.forEach(button => { button.disabled = !spec; });
  view.next.textContent = note ? '✅ MARK DONE' : 'NEXT ▸';
  view.prev.disabled = spec;
  view.next.hidden = note && (locked || !canAccess(view.actor, 'mark_done') || view.ctx.state.preview);
  view.overwrite = true;
  if (spec) view.close.focus({ preventScroll: true });
  else input.focus({ preventScroll: true });
  if (view.ctx.state.preview) view.status.textContent = 'Preview only · Sign in to evaluate.';
  else if (!locked && input.readOnly) view.status.textContent = 'Finished stock is managed in Wood Shop.';
  else if (!locked && view.status.textContent.startsWith('Finished stock')) view.status.textContent = '';
}

function press(view, key) {
  const input = view.inputs[view.field];
  if (input.readOnly) return;
  const spec = view.field === 'spec';
  if (!spec && key === '.' && view.field === 'plantedQty') return;
  if (spec && units.includes(key) && key !== '#' && !input.value) return;
  const value = view.overwrite && !spec && key !== '⌫' ? '' : input.value;
  view.overwrite = false;
  if (key === 'Clear') input.value = '';
  else if (!spec) input.value = nextValue(value, key);
  else input.value = key === '⌫' ? value.slice(0,-1) : value + key;
  showReady(view);
}

function touch(button, handler) {
  button.onpointerdown = event => {
    if (event.isPrimary && event.button === 0 && !button.disabled) {
      event.preventDefault();
      handler();
    }
  };
  button.onclick = event => {
    if (!event.detail || !window.PointerEvent) handler();
  };
}

function edits(view, action) {
  const change = { key: view.row, ...action };
  if (action.unlock) return change;
  for (const name of fields) {
    const input = view.inputs[name];
    if (input.value !== input.defaultValue) change[name] = input.value;
  }
  return change;
}

function commit(view, action) {
  try {
    assertUser(view);
    const change = edits(view, action);
    const row = publishFarmRowEvaluation(change, view.ctx.state, client);
    if (action.unlock) return populate(view, row);
    if (action.markDone) view.ctx.onMarkDone?.(row);
    view.dialog.close();
  } catch (error) {
    view.status.textContent = error.message;
  }
}

function populate(view, row) {
  view.row = row;
  const locked = row.completedLock.locked;
  const open = !locked && !view.ctx.state.preview;
  const editable = open && canEditRow(row, view.actor);
  for (const name of fields) {
    const input = view.inputs[name];
    input.value = input.defaultValue = row[name] ?? '';
    input.readOnly = !editable || (name === 'plantedQty' && row.category === 'WOODSHOP');
    input.inputMode = name === 'spec' || name === 'avNote' ? 'text' : 'none';
  }
  view.photo.hidden = !open || !canAccess(view.actor, 'upload_photos');
  view.retry.disabled = view.photo.hidden;
  view.save.hidden = !editable && !(locked && canUnlock(row, view.ctx.state.username));
  view.save.textContent = locked ? '🔓 Unlock Row' : 'Save';
  view.status.textContent = locked ? '✅ COMPLETED' : '';
  view.inputs.plantedQty.closest('label').firstChild.textContent = row.isPottedContainerCrop ? '2/5 · IN FINAL POTS' : '2/5 · ' + labels[1];
  view.info.textContent = locked ? 'Completed evaluation · Review each field with Next.' : 'Record observations or picking instructions.';
  mountPlantPanel(view.dialog.querySelector('.plant-panel'), row, editable, (...args) => {
    assertUser(view);
    return savePlantTags(row, view.actor, ...args);
  });
  showPhotos(view.photos, row.photos);
  showReady(view);
  step(view, 'spec');
  if (row.plantingType !== 'WOODSHOP') mountCommands(view, { editable, refreshReady: showReady });
}

function withLimit(work, ms) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(Error('Photo operation timed out.')), ms);
  });
  return Promise.race([work, timeout]).finally(() => clearTimeout(timer));
}

async function compress(file) {
  const start = performance.now();
  if (!file.type.startsWith('image/')) throw Error('Choose an image file.');
  const deadline = AbortSignal.timeout(12000);
  const image = await createImageBitmap(file);
  const canvas = document.createElement('canvas');
  try {
    deadline.throwIfAborted();
    const scale = Math.min(1, 1280 / Math.max(image.width, image.height));
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    const context = canvas.getContext('2d', { alpha: false });
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
  } finally {
    image.close();
  }
  const result = canvas.toDataURL('image/jpeg', 0.80);
  if (!result.startsWith('data:image/jpeg;base64,')) throw Error('JPEG conversion failed.');
  return { base64: result.split(',')[1], ms: Math.round(performance.now() - start) };
}

function queueStore() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('cfo.field-photos', 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore('jobs', { keyPath: 'id' }).createIndex('scope', 'scope');
    };
    request.onblocked = () => reject(Error('Close other photo windows and retry.'));
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve(request.result);
  });
}

async function queue(action) {
  const db = await queueStore();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction('jobs', 'readwrite');
      const result = action(tx.objectStore('jobs'));
      tx.oncomplete = () => resolve(result?.result);
      tx.onabort = () => reject(tx.error ?? Error('Could not save photo locally.'));
    });
  } finally {
    db.close();
  }
}

function assertUser(view) {
  view.ctx.signal.throwIfAborted();
  if (!view.actor || view.actor !== view.ctx.state.username || view.ctx.state.preview) throw Error('Sign in again.');
}

async function transfer(view, job) {
  assertUser(view);
  requireCapability(view.actor, 'upload_photos');
  if (!job.photo) {
    view.status.textContent = 'Preparing JPEG…';
    const { base64, ms } = await withLimit(compress(job.file), 12000);
    assertUser(view);
    view.status.textContent = 'JPEG ' + ms + ' ms · Uploading to Drive…';
    const receipt = await client.uploadPhotoToDrive({ folderKey: 'Crop_Blocks', fileName: job.id + '.jpg', mimeType: 'image/jpeg', base64 });
    if (!/^[\w-]+$/.test(receipt.fileId ?? '')) throw Error('Drive did not confirm this upload.');
    job.photo = { id: job.id, driveFileId: receipt.fileId, uploadedBy: view.actor,
      url: 'https://drive.google.com/file/d/' + receipt.fileId + '/view', uploadedAt: new Date().toISOString() };
    delete job.file;
    await queue(store => store.put(job));
  }
  assertUser(view);
  const current = resolveCanonicalFarmRow(view.row, client.getSnapshot());
  if (!current) throw Error('The selected row is no longer available.');
  const photos = [...current.photos.filter(p => p.url !== job.photo.url), job.photo];
  const row = publishFarmRowEvaluation({ key: view.row, photos }, view.ctx.state, client);
  showPhotos(view.photos, row.photos);
  view.photoSaved?.(row, job.photo.id, job.purpose);
  await queue(store => store.delete(job.id));
  view.status.textContent = '✓ UPLOADED · ' + row.photos.length + ' saved';
}

function busy(view, processing) {
  view.ctx.state.cameraCaptureInFlight = processing;
  view.ctx.refreshRelease?.();
  for (const button of [view.retry, view.photo, view.save, view.next, view.close]) button.disabled = processing;
}

async function enqueuePhotos(scope, files, purpose) {
  await queue(store => {
    for (const file of files) store.put({ scope, file, purpose, id: crypto.randomUUID() });
  });
}

async function retryPhotos(view, ids) {
  let failures = 0;
  let lastError;
  for (const id of ids) {
    assertUser(view);
    const job = await queue(store => store.get(id));
    try {
      if (job) await transfer(view, job);
    } catch (error) {
      lastError = error;
      failures++;
    }
  }
  if (failures) throw Error(failures + ' pending · ' + lastError.message);
}

async function processFiles(view, files) {
  if (view.ctx.state.cameraCaptureInFlight || view.row.completedLock.locked || view.photo.hidden) return;
  busy(view, true);
  try {
    assertUser(view);
    const scope = view.scope;
    if (files.length) await enqueuePhotos(scope, files, view.activeTab);
    const ids = await queue(store => store.index('scope').getAllKeys(scope));
    await retryPhotos(view, ids);
    view.retry.hidden = true;
  } catch (error) {
    view.retry.hidden = false;
    view.status.textContent = error.message + ' · Check storage or retry.';
  } finally {
    busy(view, false);
  }
}

async function pendingCount(scope) {
  return queue(store => store.index('scope').count(scope));
}

function wirePhotos(view) {
  const file = view.photo.parentElement.querySelector('[type=file]');
  bindPhotoPicker(file, view.ctx, view.status);
  view.photo.onclick = () => file.click();
  file.onchange = () => {
    const files = [...file.files];
    file.value = '';
    if (files.length) processFiles(view, files);
  };
  view.retry.onclick = () => processFiles(view, []);
  pendingCount(view.scope).then(count => {
    view.retry.hidden = !count || view.photo.hidden;
    if (count) view.status.textContent = count + ' local photos awaiting retry.';
  }).catch(error => { view.status.textContent = 'Local photo queue unavailable · ' + error.message; });
}

function wireSteps(view) {
  view.dialog.oninput = event => {
    if (!Object.values(view.inputs).includes(event.target)) return;
    view.overwrite = false;
    showReady(view);
  };
  view.close.onclick = () => view.dialog.close();
  view.dialog.oncancel = event => {
    if (view.ctx.state.cameraCaptureInFlight) event.preventDefault();
  };
  view.prev.onclick = () => step(view, fields[fields.indexOf(view.field) - 1]);
  view.save.onclick = () => commit(view, view.row.completedLock.locked ? { unlock: true } : {});
  touch(view.next, () => {
    const next = nextField(view.field);
    if (next === 'markDone') commit(view, { markDone: true });
    else step(view, next);
  });
  for (const button of view.pad.querySelectorAll('button')) touch(button, () => press(view, button.textContent));
}

export function mountView(container, ctx) {
  if (container.querySelector('.item-sheet[open]')) return;
  const dialog = document.createElement('dialog');
  dialog.className = 'item-sheet';
  dialog.setAttribute('aria-label', 'Item Detail');
  dialog.innerHTML = layout();
  const find = key => dialog.querySelector(key);
  const actor = ctx.state.username;
  const view = { ctx, dialog, actor, scope: actor + ':' + farmKey(ctx.row),
    labels: dialog.querySelectorAll('label'), units: dialog.querySelectorAll('.units button:not(:last-child)'),
    ready: find('[data-ready]'), photos: find('.drive-photos'), photo: find('[data-photo]'), retry: find('[data-retry]'),
    status: find('[data-status]'), info: find('.field-note'), pad: find('.num'), next: find('[data-next]'),
    prev: find('[data-prev]'), save: find('[data-save]'), close: find('[data-close]'),
    inputs: Object.fromEntries(fields.map(name => [name, find('[name="' + name + '"]')])) };
  find('b').textContent = ctx.row.name;
  find('[data-zone]').textContent = ctx.row.blockCode;
  populate(view, ctx.row);
  wireSteps(view);
  wirePhotos(view);
  container.append(dialog);
  const close = () => dialog.close();
  ctx.signal.addEventListener('abort', close, { once: true });
  dialog.onclose = () => {
    ctx.signal.removeEventListener('abort', close);
    dialog.remove();
  };
  dialog.showModal();
  if (ctx.tagId) focusPlantTag(dialog, ctx.tagId);
}
