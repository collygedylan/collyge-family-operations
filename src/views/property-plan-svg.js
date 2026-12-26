import { getSnapshot, upsertRow } from '../core/cfo-data-client.js';

export const center = [36.0141, -94.6068];
const height = 1150;
const width = 12.18 * 43560 / height;
const feetPerDegree = 364000;
const longitudeScale = feetPerDegree * Math.cos(center[0] * Math.PI / 180);

// Approximate footprints in feet from the northwest corner, shared by both maps.
function footprint(id, label, color, x, y, w, h, slope = '') {
  const corners = [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
  return { id, label, color, x, y, w, h, slope, corners };
}

export const areas = [
  footprint('ZONE_1A', '1A · North trees', '#177657', 12, 18, 200, 174, 'west'),
  footprint('ZONE_1B', '1B · Berries & figs', '#7444a2', 12, 207, 200, 294, 'west'),
  footprint('GH_30X84', 'Greenhouse', '#007f8a', 114, 522, 30, 84),
  footprint('ZONE_2', '2 · Romeo / Juliet', '#b33665', 247, 125, 164, 93, 'east'),
  footprint('DAD_EXCLUSION', 'Dad · 0 plants', '#b42328', 10, 708, 195, 430),
  footprint('ZONE_3A', '3A · Orchard', '#a25908', 234, 318, 184, 343, 'east'),
  footprint('ZONE_3B', '3B · South trees', '#24639d', 220, 686, 212, 454, 'east'),
  footprint('WOOD_SHOP', '32×30 Wood Shop', '#475569', 169, 522, 32, 30),
  footprint('STAND', '52×58 Roadside Stand', '#885239', 350, 30, 52, 58),
  footprint('LANDSCAPE_HEADER', '64×32 Wood-Wall Sunken Pool Hangout', '#006fa4', 36, 645, 64, 32)
];

export function latLng([x, y]) {
  return [center[0] + (height / 2 - y) / feetPerDegree, center[1] + (x - width / 2) / longitudeScale];
}

export const stages = ['Staked', 'Augered', 'Mulched', 'Irrigated', 'Planted'];
const suffix = / \[Field: Staked (\d+), Augered (\d+), Mulched (\d+), Irrigated (\d+), Planted (\d+)\]$/;

export function counts(row) {
  const match = row.status?.match(suffix);
  return stages.map((_, i) => Number(match?.[i + 1] ?? 0));
}

export function setCount(id, stage, value) {
  const block = getSnapshot()?.Crop_Blocks.find(row => row.id === id);
  if (!block || block.zone_id === 'DAD_EXCLUSION' || !stages.includes(stage)) throw Error('Invalid block or stage');
  if (!Number.isInteger(value) || value < 0 || !(value <= block.quantity)) throw Error('Enter 0 to ' + block.quantity);
  const next = counts(block);
  next[stages.indexOf(stage)] = value;
  const fields = stages.map((name, i) => name + ' ' + next[i]).join(', ');
  const status = (block.status || 'Planned').replace(suffix, '') + ' [Field: ' + fields + ']';
  upsertRow('Crop_Blocks', { ...block, status });
}

export function progress(rows, id) {
  let total = 0;
  let planted = 0;
  for (const row of rows) {
    if (row.zone_id !== id || id === 'DAD_EXCLUSION') continue;
    total += Number(row.quantity);
    planted += counts(row).at(-1);
  }
  return total ? Math.min(100, Math.floor(100 * planted / total)) : null;
}

function patterns(prefix) {
  return `<defs>
    <pattern id="${prefix}exclude" width="18" height="18" patternUnits="userSpaceOnUse">
      <path d="M0 0L18 18M0 18L18 0" stroke="#b42328" opacity=".56" stroke-width="2"/>
    </pattern>
    ${['west', 'east'].map((side, i) => `<pattern id="${prefix}${side}" width="12" height="12"
      patternTransform="rotate(${i ? -67.5 : -22.5})" patternUnits="userSpaceOnUse">
      <path d="M0 6H12" stroke="#163829" opacity=".3" stroke-width="2"/></pattern>`).join('')}
  </defs>`;
}

function markings({ id, x, y, w, h, slope, color }, prefix) {
  if (id === 'DAD_EXCLUSION') return `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="url(#${prefix}exclude)"/>`;
  if (!slope) return '';
  const west = slope === 'west';
  const loop = id === 'ZONE_2' ? '<rect x="253" y="131" width="152" height="81" rx="38" fill="none" stroke="#963052" stroke-width="3"/>' : '';
  return `${loop}<g transform="translate(${x + w / 2} ${y + h * .77})">
    <g transform="rotate(${west ? 157.5 : 112.5})">
      <path d="M-20 -3H5V-10L23 0L5 10V3H-20Z" fill="${color}" stroke="white" stroke-width="1.5"/>
    </g></g>`;
}

export function satelliteMarkings() {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
  svg.setAttribute('preserveAspectRatio', 'none');
  svg.style.pointerEvents = 'none';
  svg.innerHTML = patterns('sat-') + areas.map(area => markings(area, 'sat-')).join('');
  return { svg, bounds: [latLng([0, 0]), latLng([width, height])] };
}

function caption(area) {
  const { id, label, x, y, w, h, color } = area;
  const labels = {
    GH_30X84: [60, 544, '30×84 GH'], WOOD_SHOP: [182, 570, 'Shop'],
    STAND: [375, 101, 'Stand'], LANDSCAPE_HEADER: [154, 653, '64×32 Pool']
  };
  const [cx, cy, name] = labels[id] ?? [x + w / 2, y + h * .42, label];
  const plantable = !['DAD_EXCLUSION', 'WOOD_SHOP', 'STAND'].includes(id);
  const size = labels[id] ? 100 : w - 14;
  return `<g transform="translate(${cx} ${cy})" text-anchor="middle" fill="#fff">
    <rect x="${-size / 2}" y="-16" width="${size}" height="${plantable ? 44 : 30}" rx="6" fill="${color}"/>
    <text y="4" font-size="15" font-weight="700">${name}</text>
    ${plantable ? `<rect x="-43" y="13" width="48" height="6" rx="3" opacity=".35"/>
      <rect data-bar="${id}" x="-43" y="13" width="0" height="6" rx="3"/>
      <text data-pct="${id}" x="26" y="20" font-size="12"></text>` : ''}
  </g>`;
}

function parcel(area) {
  const { id, x, y, w, h, color, slope, label } = area;
  const box = `x="${x}" y="${y}" width="${w}" height="${h}"`;
  return `<g data-area="${id}" role="button" tabindex="0" aria-label="${label}" style="cursor:pointer">
    <rect ${box} stroke="${color}" stroke-width="2" fill="${color}" fill-opacity="${slope ? .2 : .42}"/>
    ${slope ? `<rect ${box} fill="url(#plan-${slope})"/>` : ''}
    ${markings(area, 'plan-')}${caption(area)}
  </g>`;
}

function site() {
  return `<rect width="${width}" height="1150" fill="#f5f2e3" stroke="#8c937e" stroke-width="2"/>
    <path d="M477 0V1150" stroke="#d4c5ad" stroke-width="28"/>
    <text transform="translate(471 513) rotate(90)" font-size="19" letter-spacing="3">S 4725 RD</text>
    <path d="M449 0V1150" stroke="#57946b" stroke-width="12" stroke-dasharray="4 2"/>
    <path d="M478 269H318Q223 269 223 371V559Q223 621 151 621H59" fill="none" stroke="#59626a" stroke-width="15"/>
    <path d="M449 246V293" stroke="#073753" stroke-width="15"/>
    <path d="M449 0V1150" stroke="#1498cb" stroke-width="4"/>
    <text x="290" y="252" font-size="15">Asphalt · sleeve →</text>
    <rect x="24" y="589" width="59" height="39" fill="#e1d9c9" stroke="#625041" stroke-width="2"/>
    <text x="31" y="614" font-size="15">House</text>
    <path d="M241 52L253 18L265 52L253 44Z" fill="#1a4538"/>
    <text x="246" y="71" font-weight="700">N</text>
    <path d="M235 86V94H335V86" fill="none" stroke="#1a4538" stroke-width="3"/>
    <text x="260" y="111" font-size="14">100 ft</text>`;
}

export function patchPlan(container, rows) {
  for (const bar of container.querySelectorAll('[data-bar]')) {
    const id = bar.dataset.bar;
    const pct = progress(rows, id);
    bar.setAttribute('width', 48 * (pct ?? 0) / 100);
    container.querySelector(`[data-pct="${id}"]`).textContent = pct === null ? '—' : pct + '%';
  }
}

function gesture(points) {
  const [a, b = a] = points.values();
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, gap: Math.hypot(a.x - b.x, a.y - b.y) };
}

function zoomPlan(frame, paper) {
  const points = new Map();
  let scale = 1;
  let dragged = false;
  function zoom(factor, from, to) {
    const next = Math.min(5, Math.max(1, scale * factor));
    const ratio = next / scale;
    const left = (frame.scrollLeft + from.x) * ratio - to.x;
    const top = (frame.scrollTop + from.y) * ratio - to.y;
    scale = next;
    paper.style.width = scale * 100 + '%';
    frame.scrollTo(left, top);
  }
  function point(event) {
    const rect = frame.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }
  frame.onpointerdown = event => {
    if (!points.size) dragged = false;
    points.set(event.pointerId, point(event));
    event.target.setPointerCapture(event.pointerId);
  };
  frame.onpointermove = event => {
    const prior = points.get(event.pointerId);
    if (!prior) return;
    const current = point(event);
    if (!dragged && points.size === 1 && Math.hypot(current.x - prior.x, current.y - prior.y) < 6) return;
    dragged = true;
    const from = gesture(points);
    points.set(event.pointerId, current);
    const to = gesture(points);
    zoom(from.gap ? to.gap / from.gap : 1, from, to);
  };
  frame.onlostpointercapture = event => points.delete(event.pointerId);
  frame.onclick = event => {
    if (dragged) event.stopPropagation();
  };
  return factor => {
    const focus = { x: frame.clientWidth / 2, y: frame.clientHeight / 2 };
    zoom(factor, focus, focus);
  };
}

export function mountView(container, ctx) {
  container.innerHTML = `<div class="field-line">
      <b>12.18 ac · % planted</b>
      <button data-zoom=".75" aria-label="Zoom out">−</button><button data-zoom="1.4" aria-label="Zoom in">+</button>
    </div>
    <div style="max-width:540px;margin:auto;overflow:auto;height:62vh;touch-action:none;border-radius:14px">
      <svg viewBox="-5 -5 500 1160" style="width:100%;display:block;user-select:none" fill="#173f32"
        aria-label="Approximate property blueprint, north up">${patterns('plan-')}${site()}${areas.map(parcel).join('')}</svg>
    </div>
    <small>Pinch to zoom · drag to pan · blue line marks the layflat inside the flowerbed.</small>`;
  const svg = container.querySelector('svg');
  const zoom = zoomPlan(svg.parentElement, svg);
  container.onclick = event => {
    const factor = event.target.dataset.zoom;
    if (factor) zoom(Number(factor));
    const area = event.target.closest('[data-area]');
    if (area) ctx.openArea(area.dataset.area);
  };
  svg.onkeydown = event => {
    if (!['Enter', ' '].includes(event.key)) return;
    event.preventDefault();
    ctx.openArea(event.target.dataset.area);
  };
  patchPlan(container, ctx.rows);
}
