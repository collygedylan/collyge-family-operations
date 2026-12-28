import { filePhoto, photoSource } from '../services/intake-media.js';
import { upload } from '../services/intake-client.js';
import { escapeHtml as h } from './stockroom-icons.js';
import { photoPicker, wirePicker } from './photo-picker.js';

export function photoControls(item) {
  const controls = !item.id || item.intake ? '' : `
    <div class="sr-photo-actions">
      <button type="button" data-reclean ${item.raw_photo_url ? '' : 'disabled'}>Re-Clean Studio Photo</button>
      ${photoPicker(false, 'Upload New Photo')}
      <button type="button" data-toggle-photo ${item.stock_photo_url && item.raw_photo_url ? '' : 'disabled'}>
        Toggle Studio / Original Photo</button>
    </div>`;
  return `<div class="sr-item-photo"><img hidden alt="Product photo">
    <span>${h(item.photo_status)}</span>${controls}</div>`;
}

export function wirePhotoControls(view, item) {
  const dialog = view.root.querySelector('dialog');
  const region = dialog.querySelector('.sr-item-photo');
  const img = region.querySelector('img');
  const raw = dialog.querySelector('[name=use_raw]');
  const alert = dialog.querySelector('[role=alert]');
  const show = async () => {
    const url = raw.checked ? item.raw_photo_url : item.stock_photo_url || item.raw_photo_url;
    if (!url) return;
    img.src = await photoSource(url);
    img.hidden = false;
  };
  const report = error => { alert.textContent = error.message; };
  show().catch(report);
  raw.onchange = () => show().catch(report);
  if (!region.querySelector('[data-replace]')) return;
  const queue = async image => {
    const raw_photo_url = image ? await upload(view.adapter, await filePhoto(image)) : item.raw_photo_url;
    const row = await view.adapter.dispatch('queuePhoto', { id: item.id, raw_photo_url });
    view.queue.clean(row);
    dialog.close();
  };
  wirePicker(region, ([image]) => queue(image).catch(report));
  region.onclick = event => {
    event.stopPropagation();
    const button = event.target.closest('button');
    if (!button) return;
    if ('reclean' in button.dataset) queue().catch(report);
    if ('togglePhoto' in button.dataset) {
      raw.checked = !raw.checked;
      dialog.querySelector('form').requestSubmit();
    }
  };
}

export function pendingCards(root, jobs) {
  root.querySelector('.sr-queue').innerHTML = jobs.map(job => `
    <div data-status="${job.photo_status}">
      ${job.photo ? '<img alt="" src="' + h(job.photo) + '">' : ''}
      <b>${h(job.label)}</b><small>Cleaning</small>
    </div>`).join('');
}
