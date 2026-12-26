import { getSnapshot, syncNow, upsertRow } from '../core/cfo-data-client.js';
import { areas, center, latLng, satelliteMarkings } from './property-plan-svg.js';

const key = 'custom_map_geometry_json';
const rawGeometry = snapshot => snapshot?.App_Settings.find(row => row.key === key)?.value || '';

function point(pair) {
  return Array.isArray(pair) && pair.length === 2 && pair.every(Number.isFinite)
    && Math.abs(pair[0]) <= 85 && Math.abs(pair[1]) <= 180;
}

function turn(a, b, c) {
  return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
}

function crosses(a, b, c, d) {
  return turn(a, b, c) * turn(a, b, d) < 0 && turn(c, d, a) * turn(c, d, b) < 0;
}

function simpleRing(points) {
  const n = points.length;
  if (new Set(points.map(pair => pair.join(','))).size !== n) return false;
  for (let i = 0; i < n; i++) {
    const next = points[(i + 1) % n];
    if (turn(points[i], next, points[(i + 2) % n]) === 0) return false;
    for (let j = i + 2; j < n; j++) {
      if (crosses(points[i], next, points[j], points[(j + 1) % n])) return false;
    }
  }
  return true;
}

function validateGeometry(shape) {
  if (!point(shape?.center)) throw Error('Invalid map center.');
  for (const area of areas) {
    const ring = shape.polygons?.[area.id];
    if (!Array.isArray(ring) || ring.length !== area.corners.length || !ring.every(point) || !simpleRing(ring)) {
      throw Error('Check corners for ' + area.label + '. Use separate points without crossing edges.');
    }
  }
  return shape;
}

export function geometry(snapshot) {
  const raw = rawGeometry(snapshot);
  if (raw) return validateGeometry(JSON.parse(raw));
  const polygons = Object.fromEntries(areas.map(area => [area.id, area.corners.map(latLng)]));
  return validateGeometry({ center: [...center], polygons });
}

export function translateGeometry(shape, target) {
  if (!point(target)) throw Error('Pan to a valid map center.');
  const deltaLat = target[0] - shape.center[0];
  const deltaLng = target[1] - shape.center[1];
  const polygons = {};
  for (const [id, ring] of Object.entries(shape.polygons)) {
    polygons[id] = ring.map(([lat, lng]) => [lat + deltaLat, lng + deltaLng]);
  }
  return validateGeometry({ center: [...target], polygons });
}

const css = `
.field-map .editor{padding:12px;border:1px solid #79272d;background:#1e1118;border-radius:14px;margin:10px 0}
.field-map .editor .field-line > *{flex:1 1 122px;min-width:0;padding:8px;line-height:1.2}
.field-map .editor .field-line{margin-bottom:0}
.field-map .editor select{width:100%;min-width:0}
.field-map .editor [data-action=save]{flex-basis:100%}
.field-map [data-edit][aria-pressed=true]{background:#991b1b;border-color:#fb7185;color:white}
.field-map [data-result]{font-variant-numeric:tabular-nums;overflow-wrap:anywhere}
.field-map .editor .choices{display:grid;grid-template-columns:minmax(0,1fr) 92px;gap:10px}
.field-map .corner span{display:grid;place-items:center;border:2px solid #f8fafc;border-radius:50%;width:32px;height:32px;
  background:#991b1b;color:#f8fafc;box-shadow:0 2px 8px #000a;font:700 15px system-ui;margin:6px}
.field-map .corner.active span{background:#dc2626;box-shadow:0 0 0 5px #dc262676}
.field-map [data-map].calibrating::after{content:"+";position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);
  z-index:450;pointer-events:none;font:700 32px monospace;color:#f8fafc;text-shadow:0 0 4px #09090b}
`;

function toolbar() {
  return `<style>${css}</style>
    <button data-edit aria-pressed="false">✏️ Edit Boundaries</button>
    <section class="editor" hidden>
      <p>Pan north to The Place. Center the crosshair, move all zones, then drag numbered corners.</p>
      <div class="choices">
        <label class="cfo-field">Zone<select data-zone></select></label>
        <label class="cfo-field">Corner<select data-corner></select></label>
      </div>
      <div class="field-line"><button data-action="move">📍 Move All Zones Here</button>
        <button data-action="drop">📍 Drop Corner at My GPS</button></div>
      <div class="field-line"><button class="cfo-btn-primary" data-action="save">💾 Save Boundaries to Sheets</button>
        <button data-action="copy">📋 Copy Coords JSON</button>
        <button data-action="discard">Discard changes</button></div>
      <textarea aria-label="Exact coordinates" rows="3" readonly hidden></textarea>
    </section>
    <div role="status" data-result></div>`;
}

function message(state, text) {
  state.root.querySelector('[data-result]').textContent = text;
}

function focusCorner(state, index) {
  state.corner.value = index;
  state.pins.forEach((pin, i) => {
    pin.getElement()?.classList.toggle('active', i === index);
    pin.setZIndexOffset(i === index ? 1000 : 0);
  });
}

function updatePoint(state, index, coords) {
  const id = state.zone.value;
  const ring = state.shape.polygons[id];
  if (!point(coords)) throw Error('Invalid GPS position.');
  ring[index] = coords;
  state.polygons.get(id).setLatLngs(ring);
  state.dirty = true;
  state.overlay.remove();
  state.root.querySelector('textarea').hidden = true;
  focusCorner(state, index);
  message(state, 'Unsaved corner ' + (index + 1) + ' · ' + coords.join(', '));
}

function cornerPin(state, pair, index) {
  const { L, map } = state;
  const icon = L.divIcon({ className: 'corner', html: '<span>' + (index + 1) + '</span>', iconSize: [44, 44] });
  const marker = L.marker(pair, { icon, draggable: true, title: 'Corner ' + (index + 1) }).addTo(map);
  marker.on('click', () => focusCorner(state, index));
  marker.on('dragend', () => {
    const { lat, lng } = marker.getLatLng();
    try {
      updatePoint(state, index, [lat, lng]);
    } catch (error) {
      marker.setLatLng(state.shape.polygons[state.zone.value][index]);
      message(state, error.message);
    }
  });
  return marker;
}

function showPins(state, index = 0) {
  for (const pin of state.pins) pin.remove();
  state.pins = [];
  const selected = state.zone.value;
  for (const [id, polygon] of state.polygons) {
    polygon.setStyle({ weight: state.editing && selected === id ? 5 : 3 });
  }
  if (!state.editing) return;
  const ring = state.shape.polygons[selected];
  state.corner.replaceChildren(...ring.map((_, i) => new Option(String(i + 1), i)));
  state.pins = ring.map((pair, i) => cornerPin(state, pair, i));
  focusCorner(state, index);
}

function draw(state) {
  for (const [id, polygon] of state.polygons) polygon.setLatLngs(state.shape.polygons[id]);
  if (state.raw || state.dirty || state.editing) state.overlay.remove();
  else state.overlay.addTo(state.map);
  state.root.querySelector('textarea').hidden = true;
  showPins(state);
}

function fit(state) {
  const { map, shape, L } = state;
  const bounds = L.latLngBounds(Object.values(shape.polygons).flat());
  const zoom = Math.min(18, map.getBoundsZoom(bounds, false, L.point(28, 28)));
  map.setView(shape.center, zoom, { animate: false });
}

function restore(state, snapshot) {
  state.shape = geometry(snapshot);
  state.raw = rawGeometry(snapshot);
  state.dirty = false;
  draw(state);
  fit(state);
}

function move(state) {
  const { lat, lng } = state.map.getCenter();
  state.shape = translateGeometry(state.shape, [lat, lng]);
  state.dirty = true;
  draw(state);
  message(state, 'All zones moved. Review corners before saving.');
}

function locator(root, map, L) {
  const button = root.querySelector('[data-track]');
  const message = root.querySelector('[data-gps]');
  const gps = navigator.geolocation;
  let watch;
  let dot;
  function stop() {
    if (watch !== undefined) gps.clearWatch(watch);
    watch = undefined;
    dot?.remove();
    dot = undefined;
    message.textContent = '';
    button.textContent = '📍 Track My Phone GPS';
  }
  function locate({ coords }) {
    if (watch === undefined) return;
    const position = [coords.latitude, coords.longitude];
    if (!dot) {
      dot = L.circleMarker(position, { radius: 9, color: '#fff', fillColor: '#1170ff', fillOpacity: 1, interactive: false });
      dot.addTo(map);
    }
    dot.setLatLng(position);
    map.panInside(position, { padding: [32, 32] });
    message.textContent = 'Accuracy ±' + Math.round(coords.accuracy) + ' m';
  }
  function denied(error) {
    stop();
    message.textContent = 'GPS unavailable. ' + error.message;
  }
  button.onclick = () => {
    if (watch !== undefined) return stop();
    if (!gps) return denied(Error('Use HTTPS and enable location.'));
    button.textContent = 'Stop tracking';
    message.textContent = 'Locating…';
    try {
      watch = gps.watchPosition(locate, denied, { enableHighAccuracy: true, maximumAge: 3000, timeout: 15000 });
    } catch (error) {
      denied(error);
    }
  };
  return stop;
}

function position() {
  if (!navigator.geolocation) throw Error('Location is unavailable on this device.');
  return new Promise((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(resolve, reject, { enableHighAccuracy: true, maximumAge: 0, timeout: 12000 });
  });
}

async function drop(state) {
  const index = Number(state.corner.value);
  const draft = state.shape;
  const { coords } = await position();
  if (state.shape !== draft) throw Error('Boundaries changed during the GPS fix. Select the corner again.');
  if (state.disposed || !state.editing || state.root.closest('[hidden]')) return;
  const pair = [coords.latitude, coords.longitude];
  updatePoint(state, index, pair);
  state.pins[index].setLatLng(pair);
  state.map.panInside(pair);
  message(state, 'Unsaved GPS corner · Accuracy ±' + Math.round(coords.accuracy) + ' m. Verify before saving.');
}

export function saveGeometry(shape, previous) {
  const snapshot = getSnapshot();
  if (!snapshot) throw Error('Open a family session to save.');
  if (rawGeometry(snapshot) !== previous) throw Error('Saved boundaries changed. Copy your draft, then discard and reload.');
  const value = JSON.stringify(validateGeometry(shape));
  upsertRow('App_Settings', { key, value });
  return value;
}

async function save(state) {
  if (!state.session?.preview && navigator.onLine) {
    message(state, 'Checking saved boundaries…');
    await syncNow();
  }
  if (state.disposed) return;
  state.raw = saveGeometry(state.shape, state.raw);
  state.dirty = false;
  if (state.session?.preview) return message(state, 'Saved in offline preview only.');
  if (!navigator.onLine) return message(state, 'Saved on this device. Sync when back online.');
  message(state, 'Saved on this device. Syncing Sheets…');
  try {
    await syncNow();
    if (state.session?.pending || state.session?.syncError) throw Error('Sync is pending.');
    if (!state.disposed) message(state, 'Synced to Sheets. Reopen the map on other phones to refresh.');
  } catch (error) {
    message(state, 'Saved locally. Retry Sheets sync. ' + error.message);
  }
}

async function copy(state) {
  const field = state.root.querySelector('textarea');
  field.value = JSON.stringify(state.shape);
  try {
    await navigator.clipboard.writeText(field.value);
    message(state, 'Exact coordinates copied.');
  } catch (error) {
    field.hidden = false;
    field.select();
    message(state, 'Copy the selected JSON manually. ' + error.message);
  }
}

function lock(state, busy) {
  state.busy = busy;
  for (const control of state.root.querySelectorAll('select, button')) control.disabled = busy;
  for (const pin of state.pins) {
    if (busy) pin.dragging.disable();
    else pin.dragging.enable();
  }
}

function toggle(state) {
  state.editing = !state.editing;
  state.root.querySelector('.editor').hidden = !state.editing;
  state.root.querySelector('[data-edit]').setAttribute('aria-pressed', String(state.editing));
  state.map.getContainer().classList.toggle('calibrating', state.editing);
  if (state.editing) state.stopTracking();
  state.editGestures(state.editing);
  draw(state);
  const draft = state.editing ? 'Unsaved boundaries.' : 'Unsaved boundaries. Reopen the editor to save or discard.';
  message(state, state.dirty ? draft : '');
}

function discard(state) {
  restore(state, getSnapshot());
  message(state, 'Reloaded saved boundaries.');
}

async function dispatch(state, action) {
  if (state.busy || state.disposed) return;
  lock(state, true);
  try {
    await { move, drop, save, copy, discard, toggle }[action](state);
  } catch (error) {
    message(state, error.message);
  } finally {
    if (!state.disposed) lock(state, false);
  }
}

function addZone(state, area) {
  const { L, map } = state;
  const polygon = L.polygon(state.shape.polygons[area.id], { color: area.color, weight: 3, fillOpacity: .34 });
  state.polygons.set(area.id, polygon);
  state.zone.add(new Option(area.label, area.id));
  polygon.addTo(map).on('click', () => {
    if (!state.editing) return state.openArea(area.id);
    if (state.busy) return;
    state.zone.value = area.id;
    showPins(state);
  });
  const title = area.slope ? area.label.split(' · ')[0] : area.label;
  polygon.bindTooltip(title, { direction: 'center', permanent: Boolean(area.slope || area.id === 'DAD_EXCLUSION') });
}

function refresh(state, snapshot) {
  if (state.disposed || state.raw === rawGeometry(snapshot)) return;
  if (state.dirty) return message(state, 'Boundaries changed. Copy the draft before reloading.');
  try {
    restore(state, snapshot);
    state.root.querySelector('[data-edit]').disabled = state.busy;
    message(state, 'Loaded updated boundaries.');
  } catch (error) {
    message(state, error.message);
  }
}

export function mountView(container, ctx) {
  container.innerHTML = toolbar();
  const { svg, bounds } = satelliteMarkings();
  const snapshot = getSnapshot();
  const state = {
    editGestures: ctx.editGestures,
    stopTracking: locator(ctx.root, ctx.map, ctx.L),
    map: ctx.map, L: ctx.L, openArea: ctx.openArea, session: ctx.session, root: container, polygons: new Map(), pins: [], editing: false, dirty: false,
    overlay: ctx.L.svgOverlay(svg, bounds, { interactive: false }), raw: rawGeometry(snapshot),
    zone: container.querySelector('[data-zone]'), corner: container.querySelector('[data-corner]')
  };
  try {
    state.shape = geometry(snapshot);
  } catch (error) {
    state.shape = geometry(null);
    message(state, 'Saved geometry unavailable. Showing the original plan. ' + error.message);
    container.querySelector('[data-edit]').disabled = true;
  }
  for (const area of areas) addZone(state, area);
  if (state.raw) fit(state);
  else ctx.map.fitBounds(bounds, { padding: [14, 14], maxZoom: 18 });
  draw(state);
  container.querySelector('[data-edit]').onclick = () => dispatch(state, 'toggle');
  for (const button of container.querySelectorAll('[data-action]')) {
    button.onclick = () => dispatch(state, button.dataset.action);
  }
  state.zone.onchange = () => showPins(state);
  state.corner.onchange = () => focusCorner(state, Number(state.corner.value));
  return {
    refresh: data => refresh(state, data),
    keepDraft: () => state.dirty || state.busy,
    stopTracking: state.stopTracking,
    dispose() {
      state.disposed = true;
      state.stopTracking();
      ctx.root.querySelector('[data-track]').onclick = null;
      container.replaceChildren();
    }
  };
}
