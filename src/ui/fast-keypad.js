import { iconLabel } from './icons.js';
const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', '⌫'];

export function nextValue(value, key) {
  if (key === '⌫') return value.slice(0, -1);
  if (value.length >= 15 || (key === '.' && value.includes('.'))) return value;
  if (key === '.' && !value) return '0.';
  return value + key;
}

function createKeys(output) {
  const grid = document.createElement('div');
  grid.className = 'keys';
  for (const key of keys) {
    const button = document.createElement('button');
    button.dataset.key = key;
    if (key === '⌫') {
      button.setAttribute('aria-label', 'Backspace');
      iconLabel(button, 'backspace');
    } else button.textContent = key;
    grid.append(button);
  }
  bindKeys(grid, output);
  return grid;
}

export function bindKeys(grid, output) {
  const press = event => {
    const key = event.target.dataset?.key ?? event.target.textContent;
    if (keys.includes(key)) output.value = nextValue(output.value, key);
  };
  grid.addEventListener('pointerdown', event => {
    if (event.isPrimary && event.button === 0) press(event);
  });
  grid.addEventListener('click', event => {
    if (event.detail === 0 || !window.PointerEvent) press(event);
  });
}

// Views await a decimal string or null when cancelled. Key presses never trigger a view render.
export function openKeypad(initial = '', label = 'Enter amount') {
  const dialog = document.createElement('dialog');
  dialog.setAttribute('aria-label', label);
  const title = document.createElement('h2');
  title.textContent = label;
  const output = document.createElement('output');
  output.className = 'key-value';
  output.value = String(initial);
  const cancel = document.createElement('button');
  cancel.textContent = 'Cancel';
  cancel.onclick = () => dialog.close();
  const done = document.createElement('button');
  done.className = 'primary';
  done.textContent = 'Done';
  done.onclick = () => dialog.close('done');
  dialog.append(title, output, createKeys(output), cancel, done);
  document.body.append(dialog);
  return new Promise(resolve => {
    dialog.onclose = () => {
      dialog.remove();
      resolve(dialog.returnValue === 'done' ? output.value : null);
    };
    dialog.showModal();
  });
}
