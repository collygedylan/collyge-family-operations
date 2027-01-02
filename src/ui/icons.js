const paths = {
  route: 'M3 20 8 9m1 11 2-11m4 11-2-11m8 11L16 9M2 6h10a2 2 0 0 0 0-4H8m9 4h5',
  layers: 'm2 7 10-5 10 5-10 5zM2 12l10 5 3-1.5M2 17l10 5 2-1m2-3 2 2 4-5',
  inbox: 'M4 7 2 14v6h20v-6l-2-7M2 14h6l2 3h4l2-3h6M8 6l3 3 5-6',
  truck: 'M3 16H2V5h12v11H8m6-8h4l4 5v3h-2m-6 0h2M8 17a2 2 0 1 1-4 0 2 2 0 1 1 4 0m12 0a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
  map: 'M8 5 2 3v15l6 3 8-3 6 3V9m-14 2v10m8-7v4m4-12c0 3-4 7-4 7s-4-4-4-7a4 4 0 0 1 8 0m-4 0h.01',
  leaf: 'M4 17C-1 5 14 7 20 2c2 12-1 21-12 17M3 22 16 9M9 16v-5m3 2h5',
  calendar: 'M4 5h16q1 0 1 1v14q0 1-1 1H4q-1 0-1-1V6q0-1 1-1M8 3v4m8-4v4M3 10h18M7 14h1m3 0h1m3 0h1M7 17h1m3 0h1',
  gauge: 'M14 13V5a3 3 0 0 0-6 0v8a5 5 0 1 0 6 0M11 9v8m0 0v1m7-13h3m-3 4h2m-2 4h3',
  tag: 'M3 3h10l9 9-10 10-9-9zM8 7a1 1 0 1 0 0 2 1 1 0 0 0 0-2m2 8 5-5m-4 0h4v4',
  aperture: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0M14.3 8l5 8.7M9.7 8h11M7.4 12l5.6-9.7M9.7 16 4.6 7.2M14.3 16H3.2M16.6 12 11 21.7',
  brain: 'M10 4a3 3 0 0 0-5 2v2a5 5 0 0 0 0 9v1a3 3 0 0 0 5 2ZM14 4v16m0-13h4m-4 5h6m-6 5h4M21 7a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0m0 10a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0M5 8q3 0 3 3m-3 6q0-3 3-3',
  comms: 'M4 3h10q2 0 2 2v6q0 2-2 2H8l-5 4v-4H2V5q0-2 2-2Zm15 5h1q2 0 2 2v11l-5-3h-6q-2 0-2-2M6 7h6m-6 3h3',
  bell: 'M5 10a7 7 0 0 1 14 0q0 5 2 7H3q2-2 2-7Zm5 10q2 3 4 0M12 3V2',
  vault: 'M12 2 3 6v5q0 7 9 11 9-4 9-11V6ZM9 11h6v5H9zM10 11V9a2 2 0 1 1 4 0v2',
  bolt: 'M14 2 4 14h7l-1 8 10-12h-7z',
  refresh: 'M3 10a9 9 0 0 1 15-5l3 3m0-6v6h-6m6 6a9 9 0 0 1-15 5l-3-3m0 6v-6h6',
  printer: 'M6 8V3h12v5M6 17H3V8h18v9h-3M6 14h12v7H6zM17 11h1',
  thumbUp: 'M7 10v11H3V10h4l5-8q3 0 2 6h5q3 0 2 4l-2 7q-.4 2-3 2H7',
  heart: 'M12 21 4 13C-3 5 7-1 12 6c5-7 15-1 8 7Z',
  smile: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM8 14q4 6 8 0M8.5 9h.1m6.8 0h.1',
  sparkle: 'M10 3q1 8 8 9-7 1-8 9-1-8-8-9 7-1 8-9Zm9-1v6m-3-3h6m-3 12v4m-2-2h4',
  award: 'M19 9A7 7 0 1 1 5 9a7 7 0 1 1 14 0ZM8 15l-2 7 6-3 6 3-2-7m-7-6 2 2 4-4',
  care: 'M3 13h3v8H3zm3 1h7a2 2 0 0 1 0 4h-3m5-1 4-3q3-1 3 2l-7 5H6M13 11 9 7c-3-4 2-7 4-4 2-3 7 0 4 4z',
  flame: 'M9 3c2 5-5 7-5 12a8 8 0 0 0 16 0q0-4-3-7l-2 4Q15 6 9 3Zm3 11c-1 2-3 3-3 5a3 3 0 0 0 6 0q0-2-3-5Z',
  house: 'M2 11 12 3l10 8m-17-2v12h5v-7h4v7h5V9',
  box: 'm3 7 9-5 9 5v10l-9 5-9-5zm0 0 9 5 9-5M12 12v10M7.5 4.5l9 5',
  basket: 'M2 10h20l-3 10H5zM6 10l4-7m8 7-4-7M9 14v2m6-2v2',
  camera: 'M3 7h4l2-3h6l2 3h4v13H3zM16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
  wall: 'M3 3h18v18H3zM3 10h18m-11 0v11m4-7h3m-3 3h3',
  tracker: 'M12 22a10 10 0 1 0 0-20 10 10 0 1 0 0 20Zm5-10a5 5 0 1 1-10 0 5 5 0 1 1 10 0Zm-5 0h.1',
  wallet: 'M20 8V3L5 6Q3 6 3 9v10q0 2 2 2h16V8H4m17 4h-6v5h6m-3-2.5h.1',
  bank: 'M2 8 12 3l10 5zM5 11v7m5-7v7m4-7v7m5-7v7M2 21h20',
  cash: 'M2 5h20v14H2zM15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0M6 12h.1m11.8 0h.1',
  hammer: 'm12 10-9 9 2 2 9-9m-5-6 3-3h5l5 5-5 5-3-3-2 2-4-4z',
  labor: 'M15 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0M3 21v-2q0-5 7-5m8-1a4 4 0 1 0 .01 0m0 2v2l1 1',
  wrench: 'M13 4a6 6 0 0 0-2 6l-8 8 3 3 8-8a6 6 0 0 0 7-7l-4 4-3-3 4-4q-3-1-5 1Z',
  panel: 'M3 5h18l2 12H1zm6 0-1 12m7-12 1 12M2 11h20M12 17v4m-4 0h8',
  tree: 'M12 2 5 11h3l-5 7h18l-5-7h3zM12 18v4',
  kitchen: 'M4 3v6q0 3 4 3t4-3V3M8 3v18M20 3q-5 2-5 11h5zm0 11v7',
  hub: 'M3 3h7v7H3zm11 0h7v7h-7zM3 14h7v7H3zm11 0h7v7h-7z',
  table: 'M3 4h18v16H3zM3 10h18M3 15h18M10 10v10',
  saw: 'M3 4h15l4 4-5 6-3-3H3zM3 11v3l2 2 2-2 2 2 2-2 2 2 3-3m0-6h2l1 1-1 1',
  list: 'M9 5h12M9 12h12M9 19h12M3 5l1 1 2-2m-3 8 1 1 2-2m-3 8 1 1 2-2',
  gift: 'M3 9h18v4H3zm2 4v8h14v-8M12 9v12m0-12C0 9 7-4 12 9c5-13 12 0 0 0',
  waves: 'M2 7q2-3 5 0t5 0 5 0 5 0M2 12q2-3 5 0t5 0 5 0 5 0M2 17q2-3 5 0t5 0 5 0 5 0',
  pin: 'M20 10q0 5-8 12-8-7-8-12a8 8 0 1 1 16 0ZM15 10a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
  mic: 'M9 5a3 3 0 1 1 6 0v7a3 3 0 0 1-6 0zM5 11v1a7 7 0 0 0 14 0v-1m-7 8v3',
  check: 'm5 12 5 5L20 6',
  close: 'M6 6l12 12M6 18 18 6',
  next: 'm9 6 6 6-6 6',
  back: 'M21 12H3m7-7-7 7 7 7',
  arrow: 'M3 12h18m-7-7 7 7-7 7',
  external: 'M10 5H4v15h15v-6M13 3h8v8m0-8L10 14',
  backspace: 'M9 5h13v14H9l-7-7zm3 4 6 6m0-6-6 6',
  lock: 'M5 10h14v11H5zm3 0V7a4 4 0 1 1 8 0v3m-4 4v3',
  unlock: 'M5 10h14v11H5zm3 0V7a4 4 0 1 1 8 0m-4 7v3',
  clock: 'M22 12a10 10 0 1 0-20 0 10 10 0 1 0 20 0M12 6v6l4 2',
  play: 'M6 4v16l14-8z',
  stop: 'M5 5h14v14H5z',
  phone: 'M4 3h5l1 5-3 2q2 5 7 7l2-3 5 1v5q-1 3-7 0Q4 16 3 6Z',
  radio: 'M5 6h14v15H5ZM6 6l12-4M9 10h6m-1 5a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
  alert: 'M12 3 2 21h20L12 3Zm0 6v5m0 3v.1',
  speaker: 'M3 9h4l5-5v16l-5-5H3zm13 0q3 3 0 6m3-9q6 6 0 12',
  download: 'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',
  book: 'M12 6Q8 3 2 4v15q6-1 10 2 4-3 10-2V4q-6-1-10 2Zm0 0v15',
  edit: 'M4 16 17 3l4 4L8 20l-5 1zM14 6l4 4',
  save: 'M4 3h12l5 5v13H3V3Zm3 0v6h9V3m1 18v-8H7v8',
  shear: 'M9 7a3 3 0 1 1-6 0 3 3 0 1 1 6 0m0 10a3 3 0 1 1-6 0 3 3 0 1 1 6 0M8 9l13 11M8 15 21 4',
  drop: 'M12 2Q5 11 5 15a7 7 0 1 0 14 0q0-4-7-13ZM9 15q0 2 2 3',
  chart: 'M3 20V4m0 16h18M6 15l5-6 4 3 6-8',
  flag: 'M5 22V3q4-2 8 0t8 0v10q-4 2-8 0t-8 0'
};

const workspaces = {
  'drive-mode': 'route', av: 'layers', que: 'inbox', storefront: 'truck', 'map-zones': 'map',
  agronomy: 'leaf', schedule: 'calendar', 'smart-field': 'gauge', 'profit-mulch': 'tag', 'farm-photos': 'aperture',
  'farm-brain': 'brain', comms: 'comms', 'personal-finance': 'vault', 'private-finance': 'wallet',
  'household-banking': 'bank', finance: 'cash', 'boston-tracker': 'tracker', 'table-management': 'table',
  inventory: 'basket', stockroom: 'box', woodshop: 'hammer', labor: 'labor', 'ops-equipment': 'wrench',
  'materials-bom': 'panel', 'holiday-decor': 'tree', kitchen: 'kitchen', hub: 'hub', wall: 'wall', flash: 'camera',
  'stockroom?tab=TOOLS': 'saw', 'stockroom?tab=SUPPLIES': 'list', 'stockroom?tab=HOLIDAY_DECOR': 'gift',
  'map-zones/27.PH-POOL': 'waves'
};

export function icon(name, size = 16) {
  if (!Object.hasOwn(paths, name) || ![16, 18, 20].includes(size)) throw Error('Invalid icon');
  return `<svg class="cfo-icon" data-icon="${name}" width="${size}" height="${size}" viewBox="0 0 24 24"
    aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.75"
    stroke-linecap="round" stroke-linejoin="round"><path d="${paths[name]}"/></svg>`;
}

export function workspaceIcon(id) {
  return icon(workspaces[id], 20);
}

export function iconLabel(node, name, label = '') {
  node.innerHTML = icon(name);
  if (label) node.append(' ' + label);
  return node;
}

// Only for labels supplied by the legacy registry and rule engines.
export function chromeLabel(label) {
  return String(label ?? '').replace(/[\p{Extended_Pictographic}\uFE0F]+ */gu, '').trim();
}

export function keyButton(key) {
  if (key === '⌫') return '<button type="button" data-key="⌫" aria-label="Backspace">' + icon('backspace') + '</button>';
  return `<button type="button" data-key="${key}">${key}</button>`;
}

// Decorate fixed controls supplied by templates outside the shell.
export function buttonIcons(root, icons) {
  for (const [selector, name] of Object.entries(icons)) {
    const button = root.querySelector(selector);
    iconLabel(button, name, chromeLabel(button.textContent));
  }
}

const reactionIcons = {
  like: 'thumbUp', love: 'heart', haha: 'smile', wow: 'sparkle', congrats: 'award', care: 'care'
};

export function reactionIcon(key) {
  return icon(reactionIcons[key]);
}
