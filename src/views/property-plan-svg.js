import { getSnapshot, upsertRow } from '../core/cfo-data-client.js';
import { areas, geometry, parcel, rawGeometry } from '../core/zone-code-registry.js';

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

// Pick a point inside the polygon even for narrow, curved beds.
function anchor(points) {
  const heights = points.map(p => p.y);
  const y = (Math.min(...heights) + Math.max(...heights)) / 2;
  const intersections = [];
  for (const [i, a] of points.entries()) {
    const b = points[(i + 1) % points.length];
    if ((a.y > y) === (b.y > y)) continue;
    intersections.push(a.x + (b.x - a.x) * (y - a.y) / (b.y - a.y));
  }
  intersections.sort((a, b) => a - b);
  return { x: (intersections[0] + intersections[1]) / 2 || points[0].x, y };
}

function labelSpot(origin, used, width, height, size) {
  const half = size / 2;
  const base = Math.max(half + 2, Math.min(width - half - 2, origin.x));
  const slots = [base, half + 2, width - half - 2, width / 2, base - size - 4, base + size + 4];
  let best;
  for (const x of slots) {
    if (x < half || x > width - half) continue;
    for (let y = 13; y <= height - 13; y += 5) {
      const distance = Math.hypot(x - origin.x, y - origin.y);
      if (best && distance >= best.distance) continue;
      if (overlap(used, x, y, half)) continue;
      best = { x, y, half, distance };
    }
  }
  return best;
}

function overlap(used, x, y, half) {
  return used.some(p => Math.abs(p.x - x) < p.half + half + 3 && Math.abs(p.y - y) < (p.height || 24));
}

export function badgeLayout(group, polygons, project, width, height, obstacles = []) {
  const labels = [];
  const used = [...obstacles];
  for (const item of group) {
    const origin = anchor(polygons[item.id].map(project));
    if (origin.x < 0 || origin.y < 0 || origin.x > width || origin.y > height) continue;
    const size = Math.ceil(item.label.length * 6.25) + 12;
    const spot = labelSpot(origin, used, width, height, size);
    if (!spot) continue;
    used.push(spot);
    labels.push({ item, origin, size, ...spot });
  }
  return labels;
}

function projection(points, width, height) {
  const factor = Math.cos(parcel.center[0] * Math.PI / 180);
  const lat = points.map(pair => pair[0]);
  const lng = points.map(pair => pair[1]);
  const midLat = (Math.max(...lat) + Math.min(...lat)) / 2;
  const midLng = (Math.max(...lng) + Math.min(...lng)) / 2;
  const scale = Math.min((width - 58) / (Math.max(.0001, Math.max(...lng) - Math.min(...lng))) / factor,
    (height - 88) / (Math.max(.0001, Math.max(...lat) - Math.min(...lat))));
  const project = ([y, x]) => ({ x: width / 2 + (x - midLng) * factor * scale, y: height / 2 + (midLat - y) * scale });
  return { project, scale };
}

function footprint(item, points) {
  const path = points.map(({ x, y }) => x + ',' + y).join(' ');
  if (item.line) return `<polyline points="${path}" data-area="${item.id}" stroke="${item.color}" stroke-width="5" fill="none"/>`;
  if (points.length === 1) return `<circle cx="${points[0].x}" cy="${points[0].y}" r="4" fill="${item.color}" data-area="${item.id}"/>`;
  const dash = item.code === 'EX-DAD' ? 'stroke-dasharray="7 5"' : '';
  return `<polygon points="${path}" data-area="${item.id}" stroke="${item.color}" stroke-width="2" ${dash}
    vector-effect="non-scaling-stroke" fill="${item.color}" fill-opacity="0.18"><title>${item.label}</title></polygon>`;
}

function caption({ item, origin, x, y, size, half }) {
  const bar = item.quantity ? `<rect data-bar="${item.zoneId}" x="-${half}" y="8" width="0" height="2" fill="${item.color}"/>` : '';
  return `<g data-area="${item.id}" role="button" tabindex="0" aria-label="${item.label}" style="cursor:pointer">
    <path d="M${origin.x} ${origin.y} L${x} ${y}" stroke="${item.color}" pointer-events="none"/>
    <g transform="translate(${x} ${y})">
      <rect x="-${half}" y="-10" width="${size}" height="20" rx="5" fill="#111118" stroke="${item.color}"/>
      <text y="3.5" font-size="10.5" font-weight="700" text-anchor="middle" fill="#f8fafc">${item.label}</text>${bar}
    </g></g>`;
}

function site(width, height, scale) {
  const feet = [100, 50, 20, 10, 5, 1].find(value => scale * value / 364000 <= 74);
  const length = scale * (feet || 0) / 364000;
  return `<g fill="#cbd5e1" font-weight="bold" font-size="11">
    <path d="M${width - 22} 9l-7 21 7-5 7 5Z"/><text x="${width - 26}" y="43">N</text>
    <path d="M14 ${height - 17}v6h${length}v-6" fill="none" stroke="#cbd5e1" stroke-width="2"/>
    <text x="14" y="${height - 23}">${feet ? feet + ' ft' : ''}</text></g>`;
}

function drawPlan(container, group, shape) {
  const svg = container.querySelector('svg');
  const width = Math.max(320, container.clientWidth || 650);
  const height = Math.max(385, Math.round(width * .78));
  const { polygons } = shape;
  const { project, scale } = projection(group.flatMap(item => polygons[item.id]), width, height);
  const outlines = group.map(item => footprint(item, polygons[item.id].map(project)));
  const obstacles = [{ x: width - 22, y: 22, half: 20, height: 36 }, { x: 44, y: height - 19, half: 36, height: 30 }];
  const badges = badgeLayout(group, polygons, project, width, height, obstacles);
  svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
  svg.innerHTML = site(width, height, scale) + outlines.join('') + badges.map(caption).join('');
}

export function patchPlan(container, rows, group = areas) {
  const snapshot = getSnapshot();
  const key = JSON.stringify([rawGeometry(snapshot), group.map(item => item.id)]);
  if (container.planKey !== key) {
    const warning = container.querySelector('[data-warning]');
    let shape;
    try {
      shape = geometry(snapshot);
      warning.textContent = '';
    } catch (error) {
      shape = geometry(null);
      warning.textContent = 'Using registry outlines. ' + error.message;
    }
    drawPlan(container, group, shape);
    container.planKey = key;
    container.resetPlan();
  }
  for (const bar of container.querySelectorAll('[data-bar]')) {
    const pct = progress(rows, bar.dataset.bar);
    const width = -2 * Number(bar.getAttribute('x'));
    bar.setAttribute('width', width * (pct ?? 0) / 100);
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
      <b>S 4725 Rd · North up</b>
      <button data-zoom=".75" aria-label="Zoom out">−</button><button data-zoom="1.4" aria-label="Zoom in">+</button>
    </div>
    <p data-warning></p>
    <div style="overflow:auto;max-height:72vh;touch-action:none;border-radius:14px;background:#11151c">
      <svg style="width:100%;display:block;user-select:none;cursor:pointer;font-family:ui-monospace,monospace"
        aria-label="Property blueprint, north up"></svg>
    </div>
    <small>Pinch to zoom · drag to pan · bars show the share planted in each Sheets zone.</small>`;
  const svg = container.querySelector('svg');
  const zoom = zoomPlan(svg.parentElement, svg);
  container.resetPlan = () => zoom(0);
  container.onclick = event => {
    const factor = event.target.dataset.zoom;
    if (factor) zoom(Number(factor));
    const area = event.target.closest('[data-area]');
    if (area) ctx.openArea(area.dataset.area);
  };
  svg.onkeydown = event => {
    if (!['Enter', ' '].includes(event.key) || !event.target.dataset.area) return;
    event.preventDefault();
    ctx.openArea(event.target.dataset.area);
  };
  patchPlan(container, ctx.rows, ctx.group);
}
