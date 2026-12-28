import { icon } from './stockroom-icons.js';

export function photoPicker(multiple = false, label = 'Upload photo') {
  return `<button type="button" data-native>${icon('Camera')} Take photo</button>
    <button type="button" data-replace>${label}</button>
    <input type="file" accept="image/*" data-gallery ${multiple ? 'multiple' : ''} hidden>
    <input type="file" accept="image/*" capture="environment" hidden>`;
}

export function wirePicker(region, receive) {
  const native = region.querySelector('input[capture]');
  const gallery = region.querySelector('[data-gallery]');
  region.querySelector('[data-native]').onclick = () => native.click();
  region.querySelector('[data-replace]').onclick = () => gallery.click();
  for (const input of [native, gallery]) {
    input.onchange = () => {
      const files = Array.from(input.files);
      input.value = '';
      if (files.length) receive(files);
    };
  }
}
