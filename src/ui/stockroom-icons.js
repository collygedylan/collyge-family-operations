export function escapeHtml(value) {
  return String(value ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;').replaceAll("'", '&#39;');
}

const paths = {
  Home: 'M3 11 12 3l9 8v10h-6v-7H9v7H3Z',
  Tools: 'M4 4l3 1 9 9 2-1 4 4-5 5-4-4 1-2-9-9Z M14 8a5 5 0 0 1 6-6l-3 4 1 1 4-3a5 5 0 0 1-6 6M8 13l-5 5a2 2 0 0 0 3 3l5-5',
  Box: 'm3 7 9-5 9 5v10l-9 5-9-5Z M3 7l9 5 9-5M12 12v10M7.5 4.5l9 5v3',
  TreePine: 'M12 2 5 10h3l-5 8h18l-5-8h3Z M12 18v4',
  Clipboard: 'M8 5H4v16h16V5h-4 M9 3h6v4H9Z M8 12h8M8 16h6',
  Grid: 'M3 3h7v7H3ZM14 3h7v7h-7ZM3 14h7v7H3ZM14 14h7v7h-7Z',
  Drill: 'M3 4h12v8H3ZM15 6h3v4h-3M18 8h4M6 12 5 19h6l1-7M4 19h8v2H4ZM6 7h4',
  Trees: 'M7 21v-5M7 16H4a3 3 0 0 1 0-6 4 4 0 1 1 7 0 3 3 0 0 1-1 6ZM14 9l3-6 5 11h-7M17 14v7',
  Hammer: 'm2 19 11-11 3 3L5 22Zm8-14 3-3 5 2 4 4-4 4-5-5Z',
  SprayCan: 'M5 9h10l1 3v9H4v-9ZM8 9V5h4v4M15 5h1M20 3h1M20 7h1M8 15h4',
  Plug: 'M8 7V2M16 7V2M5 7h14v4a7 7 0 0 1-14 0ZM12 18v4',
  Construction: 'M6 21 9 3h6l3 18M8 9h8M7 14h10M6 19h12',
  Zap: 'M14 2 4 14h7l-1 8 10-12h-7Z',
  Wrench: 'M15 3a6 6 0 0 0-6 7l-6 6a3 3 0 0 0 5 5l6-7a6 6 0 0 0 7-7l-4 4-5-5Z',
  Layers: 'm2 7 10-5 10 5-10 5ZM2 12l10 5 10-5M2 17l10 5 10-5',
  Nut: 'M12 2 3 7v10l9 5 9-5V7ZM16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0',
  PaintBucket: 'm3 13 10-10 8 8-10 10H9l-6-6ZM4 13h15M10 9 4 3M20 16q-4 6 0 6t0-6Z',
  Pipette: 'm4 16 10-10 4 4L8 20H4ZM12 4l8 8M15 7l4-4a2 2 0 0 1 3 3l-4 4M4 20l-2 2',
  Cable: 'M4 3v4h6V3M7 7v10a4 4 0 1 0 8 0V7a3 3 0 0 1 6 0v7M18 14h4v5h-4Z',
  Gift: 'M4 11v10h16V11M2 7h20v4H2ZM12 7v14M12 7Q5-2 4 4q0 3 8 3 8 0 8-3-1-6-8 3',
  Snowman: 'M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0M9 11a6 6 0 1 0 6 0M6 14l-4-4M18 14l4-4M12 15h.1M12 18h.1',
  Search: 'M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0M16 16l6 6',
  Mic: 'M9 5a3 3 0 0 1 6 0v7a3 3 0 0 1-6 0ZM5 11a7 7 0 0 0 14 0M12 18v4M9 22h6',
  Filter: 'M3 7h5m4 0h9M3 17h9m4 0h5M8 5h4v4H8ZM12 15h4v4h-4Z',
  Camera: 'M3 7h4l2-3h6l2 3h4v13H3ZM16 13a4 4 0 1 1-8 0 4 4 0 0 1 8 0',
  Down: 'M6 9l6 6 6-6',
  Pin: 'M12 22S4 15 4 10a8 8 0 1 1 16 0c0 5-8 12-8 12ZM15 10a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
  Bulb: 'M9 17c0-3-4-3-4-8a7 7 0 1 1 14 0c0 5-4 5-4 8ZM10 21h4',
  Plus: 'M4 12h16M12 4v16',
  Studio: 'M13 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7M3 17l6-6 5 5 3-3 4 4M18 2l1.1 3.9L23 7l-3.9 1.1L18 12l-1.1-3.9L13 7l3.9-1.1Z',
  Close: 'M6 6l12 12M18 6 6 18',
  Arrow: 'M4 12h16M14 6l6 6-6 6'
};

export function icon(name, size = 20) {
  const path = Object.hasOwn(paths, name) ? paths[name] : paths.Box;
  return `<svg aria-hidden="true" style="width:${size}px;height:${size}px" viewBox="0 0 24 24" fill="none"
    stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="${path}"/></svg>`;
}
