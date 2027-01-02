import { icon, keyButton } from './icons.js';
const keys = ['1', '2', '3', '+1', '4', '5', '6', '+5', '7', '8', '9', '+10', 'Clear', '0', '⌫'];

export function fieldStyles(view) {
  const styles = ['field-keypad', view];
  return styles.map(name => '<link rel="stylesheet" href="./src/styles/' + name + '.css">').join('');
}

export function metricTile(label, value, field, disabled = false) {
  return `<button type="button" class="field-metric" data-field="${field}" aria-haspopup="dialog"
    ${disabled ? 'disabled' : ''}><span>${label}</span><b>${value}</b></button>`;
}

function entryText(text, key, fresh, decimal) {
  if (key === 'Clear') return '0';
  if (key === '⌫') return text.slice(0, -1) || '0';
  if (key.startsWith('+')) {
    const amount = Number(text) + Number(key.slice(1));
    return String(Number.isInteger(amount) ? amount : Number(amount.toPrecision(15)));
  }
  const prior = fresh ? '' : text;
  if (key === '.') return decimal && !prior.includes('.') ? (prior || '0') + '.' : text;
  return prior === '0' ? key : prior + key;
}

function option(label, i) {
  return `<div role="option" id="field-option-${i}" data-index="${i}">
    <span>${label}</span><input readonly tabindex="-1" inputmode="none" aria-hidden="true"></div>`;
}

function markup(options) {
  const numbers = [...keys, options.decimal ? '.' : 'Save'];
  const buttons = numbers.map(keyButton);
  const pills = options.labels.map(option);
  return `<div class="field-heading"><div><small></small><strong></strong></div>
    <button aria-label="Close keypad" data-dismiss>${icon('close')}</button></div>
    <div class="field-values" role="listbox" aria-label="Counts" aria-orientation="horizontal" tabindex="0" autofocus>${pills.join('')}</div>
    <output aria-live="polite"></output>
    <div class="field-digits">${buttons.join('')}</div>
    <div class="field-actions"><button data-advance>Next Field ${icon('arrow')}</button>
    <button class="cfo-btn-primary" data-commit>${icon('check')} ${options.mark ? 'MARK DONE' : 'SAVE'}</button></div>`;
}

function message(pad, error = '') {
  pad.output.textContent = error || pad.options.hint;
  pad.output.classList.toggle('field-warning', Boolean(error));
}

function select(pad, index) {
  pad.index = index;
  pad.fresh = true;
  const done = index === pad.inputs.length;
  pad.next.disabled = done;
  pad.submit.classList.toggle('is-ready', done);
  pad.inputs.forEach((input, i) => input.parentElement.setAttribute('aria-selected', String(i === index)));
  if (done) {
    pad.list.removeAttribute('aria-activedescendant');
    pad.output.textContent = 'Ready · ' + pad.submit.textContent;
  } else {
    pad.list.setAttribute('aria-activedescendant', pad.inputs[index].parentElement.id);
    message(pad);
  }
}

function press(pad, key) {
  const { index, inputs, options } = pad;
  if (index === inputs.length) return;
  const before = inputs.map(field => Number(field.value));
  const text = entryText(inputs[index].value, key, pad.fresh, options.decimal);
  if (Number(text) > Number.MAX_SAFE_INTEGER) return message(pad, 'Enter a smaller amount.');
  const changes = index < options.labels.length && options.project?.(before, index, Number(text));
  if (changes) inputs.forEach((input, i) => { input.value = changes[i]; });
  inputs[index].value = text;
  pad.fresh = false;
  describe(pad);
  message(pad);
}

function describe(pad) {
  pad.inputs.forEach(input => {
    input.parentElement.setAttribute('aria-label', input.previousElementSibling.textContent + ' ' + input.value);
  });
}

function completionField(pad) {
  const { label, value, hint } = pad.options.completion;
  pad.list.insertAdjacentHTML('beforeend', option(label, pad.inputs.length));
  const field = pad.list.lastElementChild.querySelector('input');
  field.value = value;
  pad.inputs.push(field);
  pad.options.hint = hint;
  describe(pad);
  select(pad, pad.inputs.length - 1);
}

function save(pad, mark) {
  pad.options.signal.throwIfAborted();
  if (mark && pad.options.completion && pad.inputs.length === pad.options.labels.length) return completionField(pad);
  const values = pad.inputs.map(input => Number(input.value));
  pad.options.commit(values, mark);
  pad.dialog.close();
}

function operate(pad, key) {
  if (key === 'Save') return save(pad, false);
  if (key === 'Next') return select(pad, pad.index + 1);
  if (key === 'Commit') return save(pad, Boolean(pad.options.mark));
  press(pad, key);
}

function activate(pad, key) {
  try {
    operate(pad, key);
  } catch (error) {
    if (pad.next.disabled) select(pad, pad.inputs.length - 1);
    message(pad, error.message);
  }
}

function wire(pad) {
  const { dialog, inputs, options } = pad;
  dialog.querySelector('small').textContent = options.context;
  dialog.querySelector('strong').textContent = options.title;
  dialog.querySelector('[data-dismiss]').onclick = () => dialog.close();
  dialog.querySelector('.field-digits').onclick = event => {
    const key = event.target.dataset.key;
    if (key) activate(pad, key);
  };
  dialog.onpointerdown = event => {
    if (event.target.closest('button')) event.preventDefault();
  };
  pad.list.onclick = event => {
    const option = event.target.closest('[data-index]');
    if (option) select(pad, Number(option.dataset.index));
  };
  dialog.onkeydown = event => {
    if (event.key === 'ArrowLeft') return select(pad, Math.max(0, pad.index - 1));
    if (event.key === 'ArrowRight') return select(pad, Math.min(inputs.length - 1, pad.index + 1));
    const key = { Backspace: '⌫', Delete: 'Clear', Enter: pad.next.disabled ? 'Commit' : 'Next' }[event.key] ?? event.key;
    if (event.key === 'Enter' && event.target.tagName === 'BUTTON') return;
    if (!keys.includes(key) && !(options.decimal && key === '.') && !['Next', 'Commit'].includes(key)) return;
    event.preventDefault();
    activate(pad, key);
  };
  pad.next.onclick = () => activate(pad, 'Next');
  pad.submit.onclick = () => activate(pad, 'Commit');
  inputs.forEach((input, i) => {
    input.value = options.values[i];
  });
  describe(pad);
}

export function openFieldKeypad(options) {
  options.signal.throwIfAborted();
  if (document.querySelector('dialog.field-keypad[open]')) return;
  const dialog = document.createElement('dialog');
  dialog.className = 'field-keypad';
  dialog.setAttribute('aria-label', options.title + ' counts');
  dialog.innerHTML = markup(options);
  const inputs = [...dialog.querySelectorAll('input')];
  const pad = {
    dialog, inputs, options, list: dialog.querySelector('[role=listbox]'), output: dialog.querySelector('output'),
    next: dialog.querySelector('[data-advance]'), submit: dialog.querySelector('[data-commit]')
  };
  wire(pad);
  const close = () => dialog.close();
  options.signal.addEventListener('abort', close, { once: true });
  dialog.onclose = () => {
    options.signal.removeEventListener('abort', close);
    dialog.remove();
  };
  const first = options.start ?? 0;
  document.body.append(dialog);
  dialog.showModal();
  select(pad, first);
}
