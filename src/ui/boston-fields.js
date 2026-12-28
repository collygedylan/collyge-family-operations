export const esc = value => String(value ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;');

export function title(value) {
  const label = String(value);
  if (label === 'US') return 'With Us';
  if (label === 'MOM') return 'With Mom';
  if (label === 'CLOTHES_SHOES') return 'Clothes & Shoes';
  if (label === 'FOOD_ACTIVITIES') return 'Food & Activities';
  if (!label.includes('_') && /[a-z]/.test(label)) return label;
  return label.toLowerCase().replaceAll('_', ' ').replace(/\b\w/g, char => char.toUpperCase()).replace(/\bPo\b/g, 'PO');
}

export function field(label, name, value = '', type = 'text', props = '') {
  return `<label>${esc(label)}<input type="${type}" name="${esc(name)}" value="${esc(value)}" ${props}></label>`;
}

export function number(label, name, value = 0, max = 99999999, step = 0.01) {
  return field(label, name, value, 'number', `min="0" max="${max}" step="${step}"`);
}

export function area(label, name, value = '', props = '') {
  return `<label class="wide">${esc(label)}<textarea rows="3" name="${esc(name)}" ${props}>${esc(value)}</textarea></label>`;
}

export function select(label, name, choices, value = '') {
  const options = choices.map(item => {
    const [key, text] = Array.isArray(item) ? item : [item, title(item)];
    return `<option value="${esc(key)}" ${key === value ? 'selected' : ''}>${esc(text)}</option>`;
  });
  return `<label>${esc(label)}<select name="${esc(name)}">${options.join('')}</select></label>`;
}

export function button(text, action, value = '', attrs = '') {
  return `<button type="button" data-act="${action}" data-value="${esc(value)}" ${attrs}>${esc(text)}</button>`;
}

export function form(action, content, submit = 'Save') {
  return `<form autocomplete="off" data-form="${action}">${content}
    <button type="submit">${esc(submit)}</button><p role="alert" class="wide"></p></form>`;
}

export function file(label = 'PDF or image', camera = false) {
  const accept = camera ? 'accept="image/*" capture="environment"' : 'accept="application/pdf,image/png,image/jpeg,image/gif,image/webp"';
  return field(label, 'file', '', 'file', accept);
}

export function evidence(row, table) {
  const attached = row.file_data_url || row.receipt_photo_url || row.attachment_url;
  return attached ? button('View ' + (row.file_name || 'attachment'), 'view', table + ':' + row.id) : '';
}

export const audit = row => `<small>Logged by ${esc(row.logged_by)} · ${esc(row.created_at)}</small>`;
export const dollars = cents => (cents / 100).toLocaleString('en-US', { style: 'currency', currency: 'USD' });

export function download(blob, name) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}
