import { clusters, hydraulics, landmarks, shapes } from '../core/farm-survey.js';
import { plantingZones } from '../core/planting-zones.js';
import { rollup } from '../engine/plant-funnel.js';

const points = pairs => pairs.map(([x, y]) => x + ',' + -y).join(' ');
const line = (pairs, color, width) =>
  `<polyline points="${points(pairs)}" stroke="${color}" stroke-width="${width}" fill="none" pointer-events="none"/>`;
const gps = (lat, lng) => lat.toFixed(7) + ', ' + lng.toFixed(7);

function marker(x, y, label, color) {
  return `<g transform="translate(${x} ${-y})" pointer-events="none">
    <circle r="13" fill="${color}" stroke="#0d1922" stroke-width="2"/>
    <text fill="#10131a" font-size="15" font-weight="800" y="5" text-anchor="middle">${label}</text></g>`;
}

function region([id, coords]) {
  const key = { B3AN: 'B3A', GH: 'PAD' }[id] ?? id;
  const { color, name, length } = plantingZones[key];
  const shape = length ? 'polyline' : 'polygon';
  const style = length ? 'fill="none" stroke-width="18"' : 'fill="' + color + '" fill-opacity=".72" stroke-width="3"';
  return `<${shape} data-zone="${key}" tabindex="0" role="button" aria-label="${name}"
    stroke="${color}" points="${points(coords)}" ${style}><title>${name}</title></${shape}>`;
}

function overview() {
  const roads = [...shapes.N, ...shapes.SE];
  const trunk = shapes.N.slice(2).concat(shapes.SE.slice(0, 9));
  const pins = landmarks.map(([, , , , x, y], i) => marker(x, y, i + 1, '#fff'));
  const valves = Object.entries(clusters).map(([key, [, , x, y]]) => marker(x, y, key, '#69e6ff'));
  return `<div class="survey-scroll" tabindex="0" aria-label="Farm map, scroll to explore">
    <svg viewBox="-310 -605 1360 1080" aria-label="Whole Farm Overview, north up, local feet">
      <defs><pattern id="ft-grid" width="100" height="100" patternUnits="userSpaceOnUse">
        <path d="M100 0H0V100" fill="none" stroke="#375058" stroke-width="1"/></pattern></defs>
      <rect x="-310" y="-605" width="1360" height="1080" fill="url(#ft-grid)"/>
      ${line(roads, '#827d72', 36)}${line(shapes.DRV, '#827d72', 36)}
      ${Object.entries(shapes).map(region).join('')}
      ${line([[0,0],shapes.N[9]], '#70ecff', 8)}${line([[0,0],clusters.A.slice(2)], '#70ecff', 4)}
      ${line(trunk, '#70ecff', 4)}${pins.join('')}${valves.join('')}
      <g fill="white" font-size="24" pointer-events="none"><text x="35" y="-500">↑ N · 100 ft grid</text>
        <text x="330" y="85" transform="rotate(24 330 85)">County Road</text>
        <text x="-258" y="335">Curved S-Driveway</text><path d="M-150 305L-174 113" stroke="white" fill="none"/>
      </g>
    </svg></div>
    <small>White · landmarks &nbsp; Blue · valves &amp; PVC &nbsp; Scroll east for SE bed</small>
    ${surveyKey()}`;
}

function surveyKey() {
  const sites = landmarks.map(([name, lat, lng, elevation, x, y], i) =>
    `<li>${i + 1} · ${name} · ${elevation.toFixed(2)} m<br>${gps(lat, lng)} · (${x}, ${y})</li>`);
  const valves = Object.entries(clusters).map(([key, [lat, lng, x, y, wire]]) =>
    `<li>Cluster ${key} · ${wire}<br>${gps(lat, lng)} · (${x}, ${y})</li>`);
  return `<details><summary>WGS84 · landmarks, clusters &amp; mainline</summary>
    Well House (0, 0) · east, north in ft · 48 PSI supply<br>
    Sch 40 PVC · 1½″ to T0 · 1¼″ to A and along roadside to F2
    <ul>${sites.join('')}${valves.join('')}</ul></details>`;
}

const distance = ft => ft.toFixed(1) + ' ft (' + ft * 12 + '″)';
const tierName = ['', 'Back', 'Mid', 'Front'];

function tierSpec(tier) {
  return 'T' + tier + ' ' + tierName[tier] + ' · ' + distance(4.5 - tier) + (tier === 2 ? ' staggered' : '');
}

export function staking(part, spacings) {
  const { centers, width, length } = plantingZones[part.zone];
  if (length) {
    const tiers = part.tier ? [part.tier] : [1, 2, 3];
    return '48″–54″ bed · 1 lawn-side wiper board · tiers 9″/24″/39″ from back · ' + tiers.map(tierSpec).join(' · ');
  }
  if (!centers) return 'Container bushes · Green House Z2 winter · Citrus Bush Pad Z4 summer';
  const lane = centers * 12 - width - 3;
  const steps = spacings ?? [part.rows[0].spacing];
  return `${width}″ inside / ${width + 3}″ outside · ${lane}″ clear lane · ${distance(centers)} centers · `
    + steps.map(distance).join(' / ') + ' in-row · Turn 14′ off bed, west/perimeter & drives · 18′ east fence';
}

function badge([n, cluster, name, count, flow, start, end, inlet, regulator, last]) {
  const outlet = n === 1 ? 'nozzles' : regulator === 30 ? 'Orbit 12-ft risers @ 10 ft' : '2-GPH risers';
  return `<div class="valve"><b>✓ PASS · Z${n} · Cluster ${cluster} · ${flow.toFixed(1)} GPM</b><br>
    ${name} · ${count} ${outlet}<br>Inlet ${inlet.toFixed(1)} → Reg ${regulator} → Last ${last.toFixed(1)} PSI
    · ${start.toFixed(2)} → ${end.toFixed(2)} m</div>`;
}

function meter(label, count, total) {
  const pct = total ? Math.round(count / total * 100) : 0;
  return `<label>${label} ${pct}% · ${count}/${total}
    <progress value="${count}" max="${total || 1}"></progress></label>`;
}

function diagram(entries, zone) {
  const rows = entries.flatMap(({ part, name }) => (part.rows ?? []).map(row => ({ ...row, name })));
  if (zone.length) return [1, 2, 3].map(tier => {
    const parts = entries.filter(e => e.part.tier === tier).map(e => e.part);
    return `<div class="tier">${tierSpec(tier)} · ${rollup(parts).fullGoal} plants</div>`;
  }).join('');
  if (!rows.length) return entries.map(e => `<div class="tier">${e.name} × ${e.part.fullGoal}</div>`).join('');
  const max = Math.max(...rows.map(r => r.length));
  return rows.sort((a, b) => a.id.localeCompare(b.id)).map(row =>
    `<div class="field-row"><b>${row.id}</b><span>${row.length.toFixed(1)} ft</span>
      <span style="--span:${100 * row.length / max}%">${row.name} × ${row.qty} @ ${distance(row.spacing)}</span></div>`
  ).join('');
}

function layout(id, cards) {
  const zone = plantingZones[id];
  const entries = cards.flatMap(({ row }) => row.allocations.filter(p => p.zone === id).map(part => ({ part, name: row.name })));
  const { liveGot, planted, fullGoal } = rollup(entries.map(e => e.part));
  const spacing = [...new Set(entries.map(e => e.part.rows?.[0].spacing))];
  return `<section style="--zone:${zone.color}"><h3>${zone.name} · ${fullGoal}${zone.length ? ' · ' + zone.length + ' ft' : ''}</h3>
    ${meter('Got', liveGot, fullGoal)}${meter('Planted', planted, fullGoal)}
    <p>${staking({ zone: id }, spacing)}</p>
    ${zone.centers ? '1½″ 2×6 boards · ' + (id === 'B2' ? '7 ft 3 in' : '6 ft 9 in') + ' clear board-to-board · PBM dual 18″ wipers · 60″ Big Dog · 14.0 ft clear from flowerbed inner board, perimeter fences &amp; drives · 18.0 ft from east roadside fence' : ''}
    ${zone.valves.map(n => badge(hydraulics[n - 1])).join('')}
    <div class="diagram">${diagram(entries, zone)}</div></section>`;
}

export function mapDrawer() {
  const keys = Object.entries(plantingZones).map(([id, zone]) =>
    `<button type="button" data-zone="${id}" style="--zone:${zone.color}">${zone.name}</button>`);
  return `<details class="zone-drawer"><summary>Farm &amp; Zone Map</summary>
    <div class="map-modes"><button data-mode="farm">Whole Farm Overview</button>
      <button data-mode="layout">Individual Zone Layout</button></div>
    <div data-overview>${overview()}</div><div data-layout></div>
    <div class="zone-keys">${keys.join('')}</div></details>`;
}

export function showMap(root, id, cards, mode) {
  const single = mode === 'layout';
  root.querySelector('[data-overview]').hidden = single;
  root.querySelector('[data-layout]').innerHTML = single && id ? layout(id, cards) : '';
  for (const button of root.querySelectorAll('[data-mode]')) {
    button.setAttribute('aria-pressed', String(button.dataset.mode === mode));
  }
  for (const button of root.querySelectorAll('button[data-zone]')) {
    button.setAttribute('aria-pressed', String(button.dataset.zone === id));
  }
}
