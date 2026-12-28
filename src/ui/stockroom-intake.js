import { modes } from './stockroom-catalog.js';
import { escapeHtml as h, icon } from './stockroom-icons.js';
import { filePhoto, frame } from '../services/intake-media.js';
import { analyzeCapture, upload } from '../services/intake-client.js';
import { productDraft } from '../services/intake-queue.js';
import { visibleCategories } from '../engine/inventory-catalog.js';
import { showReceipt } from './receipt-checklist.js';
import { photoPicker, wirePicker } from './photo-picker.js';

function pills(name, values) {
  return values.map((value, index) =>
    `<button type="button" data-${name}="${value}" aria-pressed="${index === 0}">${value}</button>`).join('');
}

function quickControls() {
  return `<div class="sr-quick"><label>Quantity on hand<input name="qty" type="number" min="1" step="1" value="1" required></label>
    <div>${pills('qty', [1, 2, 3, 4, 5, '+'])}</div>
    <div>${pills('place', ['Wood Shop', 'Paint Shelf', 'Barn', 'Garage'])}</div></div>`;
}

function captureLayout(mode, provider) {
  const rapid = mode === 'rapid';
  const receipt = mode === 'receipt';
  const action = rapid ? 'Queue & Snap Next' : receipt ? 'Review receipt' : 'Review item';
  const note = provider === 'ai' ? 'Photos are sent to the configured AI provider for review.' :
    'Manual mode · No AI key connected. Original photos are kept.';
  const hint = receipt ? 'Optional lines, one per row. Example: 3 x Caulk | 12345 | 4.99' : 'Item name, # or notes';
  return `<form><div class="sr-dialog-head"><h2>${modes[mode]}</h2>
    <button type="button" data-exit aria-label="Close">${icon('Close')}</button></div>
    <div class="sr-fields"><p>${note}</p>
      <div class="sr-camera"><video muted autoplay playsinline hidden></video>
        <div class="sr-empty-shot">${icon('Camera', 38)}<b>${mode === 'single' ? 'Add 1–3 photos' : 'Take or choose a photo'}</b></div>
        <div class="sr-shots"></div></div>
      <div class="sr-capture-actions">
        ${navigator.mediaDevices?.getUserMedia ? '<button type="button" data-snap>Live camera</button>' : ''}
        ${photoPicker(mode === 'single')}</div>
      ${rapid ? quickControls() : ''}
      <label>${receipt ? 'Receipt notes or manual lines' : 'Item hint'}<textarea name="hint" rows="${receipt ? 3 : 1}"
        maxlength="${receipt ? 3000 : 180}" placeholder="${hint}"></textarea></label>
      <p role="status"></p></div><div class="sr-footer"><p role="alert"></p>
      <button type="submit" class="sr-primary">${action}</button></div></form>`;
}

function stopStream(session) {
  session.video.srcObject?.getTracks().forEach(track => track.stop());
  session.video.srcObject = null;
  session.video.hidden = true;
  session.view.current.cameraCaptureInFlight = false;
}

function shots(session, added = []) {
  const { form, photos, limit, video } = session;
  if (added.length + photos.length > limit) throw Error('Remove a photo first. Limit: ' + limit);
  photos.push(...added);
  form.querySelector('.sr-empty-shot').hidden = photos.length > 0 || !video.hidden;
  form.querySelector('.sr-shots').innerHTML = photos.map((src, index) =>
    `<button type="button" data-delete="${index}" aria-label="Remove photo ${index + 1}">
      <img alt="" src="${h(src)}">${icon('Close', 16)}</button>`).join('');
  for (const button of form.querySelectorAll('.sr-capture-actions button')) {
    button.disabled = photos.length >= limit;
  }
}

async function snap(session, button) {
  const { video, form } = session;
  if (video.srcObject) return shots(session, [frame(video)]);
  button.disabled = true;
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } } });
    if (!form.isConnected || !session.dialog.open) return stream.getTracks().forEach(track => track.stop());
    video.srcObject = stream;
    video.hidden = false;
    session.view.current.cameraCaptureInFlight = true;
    button.textContent = 'Snap photo';
    shots(session);
  } finally {
    button.disabled = false;
  }
}

function selectPill(form, button) {
  const { qty, place } = button.dataset;
  if (!qty && !place) return;
  const input = form.elements.qty;
  if (qty) input.value = qty === '+' ? Number(input.value) + 1 : qty;
  for (const choice of button.parentElement.children) choice.setAttribute('aria-pressed', String(button === choice));
}

function enqueue(session, category) {
  const { view, form, photos } = session;
  const location = form.querySelector('[data-place][aria-pressed=true]').dataset.place;
  view.queue.rapid(photos[0], form.elements.hint.value, category, {
    qty_on_hand: Number(form.elements.qty.value), storage_location: location
  });
  form.elements.hint.value = '';
  selectPill(form, form.querySelector('[data-qty]'));
  photos.length = 0;
  shots(session);
  session.count++;
  form.querySelector('[role=status]').textContent = session.count + ' queued this walk · Ready for the next photo';
}

async function review(session) {
  const { view, mode, form, photos, dialog } = session;
  if (!photos.length) throw Error('Choose or take a photo first.');
  const category = visibleCategories(view.catalog, view.filter)[0]?.id;
  if (mode === 'rapid') return enqueue(session, category);
  stopStream(session);
  form.querySelector('[role=status]').textContent = 'Preparing review…';
  const result = await analyzeCapture(view.adapter, mode, photos, form.elements.hint.value, category);
  if (!form.isConnected || !dialog.open) return;
  const url = await upload(view.adapter, photos[0]);
  if (!form.isConnected || !dialog.open) return;
  if (mode === 'receipt') {
    dialog.setAttribute('aria-label', 'Receipt Import Checklist');
    return showReceipt(dialog, view, result, url, photos[0]);
  }
  const draft = productDraft(view.adapter, result, url, { intake: 'SINGLE_PHOTO' });
  dialog.close();
  view.review(draft, result.manual);
}

function bindCamera(session) {
  const { form, photos } = session;
  const error = form.querySelector('[role=alert]');
  const submit = form.querySelector('[type=submit]');
  const run = async task => {
    if (submit.disabled) return;
    error.textContent = '';
    submit.disabled = true;
    try {
      await task();
    } catch (failure) {
      form.querySelector('[role=status]').textContent = '';
      error.textContent = failure.message;
    } finally {
      submit.disabled = false;
    }
  };
  form.onsubmit = event => {
    event.preventDefault();
    run(() => review(session));
  };
  form.onclick = event => {
    const button = event.target.closest('button');
    if (!button || submit.disabled) return;
    if ('snap' in button.dataset) run(() => snap(session, button));
    if ('delete' in button.dataset) {
      photos.splice(Number(button.dataset.delete), 1);
      shots(session);
    }
    selectPill(form, button);
  };
  wirePicker(form, files => {
    run(async () => {
      if (files.length + photos.length > session.limit) throw Error('Choose up to ' + session.limit + ' photos.');
      shots(session, await Promise.all(files.map(filePhoto)));
    });
  });
}

export function openCapture(view, mode) {
  const dialog = document.createElement('dialog');
  dialog.className = 'sr-intake';
  dialog.setAttribute('aria-label', modes[mode]);
  dialog.innerHTML = captureLayout(mode, view.adapter.mode);
  view.root.append(dialog);
  const session = { view, mode, dialog, form: dialog.querySelector('form'), video: dialog.querySelector('video'),
    photos: [], count: 0, limit: mode === 'single' ? 3 : 1 };
  const close = () => {
    stopStream(session);
    dialog.remove();
    view.signal.removeEventListener('abort', close);
  };
  dialog.onclick = event => {
    event.stopPropagation();
    if (event.target.closest('[data-exit]')) dialog.close();
  };
  dialog.onclose = close;
  view.signal.addEventListener('abort', close, { once: true });
  bindCamera(session);
  dialog.showModal();
}
