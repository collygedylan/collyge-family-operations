export async function captureFlow(mode, device) {
  const root = document.querySelector('.stockroom');
  const get = selector => root.querySelector(selector);
  const click = selector => get(selector).click();
  const waitFor = async selector => {
    for (let i = 0; i < 120; i++) {
      if (get(selector)) return get(selector);
      await new Promise(resolve => setTimeout(resolve, 25));
    }
    throw Error('Missing ' + selector + ' for ' + mode + ' ' + get('dialog[open] [role=alert]')?.textContent);
  };
  click('[data-options]');
  click('.sr-options [data-mode=' + mode + ']');
  const canvas = document.createElement('canvas');
  canvas.getContext('2d').fillText('Test item', 40, 50);
  const blob = await new Promise(resolve => canvas.toBlob(resolve));
  const files = new DataTransfer();
  files.items.add(new File([blob], 'capture.png', { type: 'image/png' }));
  const gallery = mode === 'single' && isSecureContext;
  if (gallery) files.items.add(new File([blob], 'label.png', { type: 'image/png' }));
  const input = get(gallery ? 'dialog[open] [data-gallery]' : 'dialog[open] input[capture=environment]');
  if (!input || input.accept !== 'image/*' || input.multiple !== gallery) throw Error('Missing file picker');
  if (Boolean(get('[data-snap]')) !== Boolean(navigator.mediaDevices?.getUserMedia)) throw Error('Camera availability');
  let opened = false;
  input.onclick = event => {
    event.preventDefault();
    opened = true;
  };
  click(gallery ? 'dialog[open] [data-replace]' : 'dialog[open] [data-native]');
  if (!opened) throw Error('Picker not opened');
  input.files = files.files;
  input.dispatchEvent(new Event('change'));
  await waitFor('.sr-shots img');
  const name = 'Capture ' + device + ' ' + mode;
  get('[name=hint]').value = mode === 'receipt' ? '3 x ' + name + ' | ' + device + '0001 | 4.25\nBag fee' : name;
  if (mode === 'receipt' && device === 'server') get('[name=hint]').value += '\n2 x Blower | 961862 | 9';
  if (mode === 'rapid') {
    click('[data-qty="3"]');
    click('[data-place=Garage]');
  }
  click('dialog[open] [type=submit]');
  if (mode === 'rapid') {
    if (!get('.sr-queue [data-status=CLEANING]')) throw Error('Missing optimistic capture');
    click('[data-exit]');
  }
  if (mode === 'single') {
    const field = await waitFor('dialog[open] [name=name]');
    if (field.value !== name) throw Error('Review lost the item hint.');
    click('dialog[open] [type=submit]');
  }
  if (mode === 'receipt') {
    const qty = await waitFor('.sr-line [name=qty]');
    if (qty.value !== '3' || get('.sr-line:nth-child(2) [name=include]').checked) throw Error('Receipt review mismatch');
    qty.value = '2';
    click('.sr-receipt [type=submit]');
  }
  await waitFor('.stockroom:not(:has(dialog[open])) .sr-queue:empty');
  return name;
}

export async function verifyCapture(mode, name) {
  const root = document.querySelector('.stockroom');
  const get = selector => root.querySelector(selector);
  get('[data-page=SUPPLIES]').click();
  const field = get('[type=search]');
  field.value = name;
  field.dispatchEvent(new Event('input'));
  const card = get('.sr-product');
  if (!card) throw Error('Missing ' + name + ' ' + get('.sr-note').textContent);
  const qty = { rapid: '3', single: '1', receipt: '2' };
  if (card.querySelector('.sr-step b').textContent !== qty[mode]) throw Error('Wrong inventory count ' + name);
  if (mode === 'rapid' && !card.textContent.includes('Garage')) throw Error('Lost location');
  const image = card.querySelector('img');
  if (!image) throw Error('Photo missing ' + name);
  for (let i = 0; i < 100 && !image.src; i++) await new Promise(resolve => setTimeout(resolve, 20));
  await image.decode();
  card.querySelector('[data-edit]').click();
  get('.sr-product [data-specs]').click();
  if (!get('.sr-photo-actions input[capture=environment]')) throw Error('Missing native drawer capture');
  if (!get('[data-replace]') || !get('[data-toggle-photo]') || !get('[data-reclean]')) throw Error('Missing photo controls');
  if (mode === 'single') {
    get('[data-reclean]').click();
    for (let i = 0; i < 100 && get('dialog[open],.sr-queue>div'); i++) await new Promise(resolve => setTimeout(resolve, 25));
    if (get('dialog[open],.sr-queue>div')) throw Error('Re-clean did not finish');
  } else get('[data-close]').click();
}
