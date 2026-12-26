import { getSnapshot, subscribe } from '../core/cfo-data-client.js';
import { plantGuide, timeline } from '../engine/agronomy-lifecycle-engine.js';
import { nextValue } from '../ui/fast-keypad.js';
import {
  areas, center, counts, latLng, mountView as mountPlan, patchPlan, satelliteMarkings, setCount, stages
} from './property-plan-svg.js';
import { mountView as mountWater, patchWater } from './irrigation-diagram-svg.js';

const tabs = ['🛰️ Live GPS Satellite', '🗺️ Full Property Blueprint', '💧 Well & 2" Layflat Diagram'];
const css = `
.field-map .field-line{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:10px 0}
.field-map nav{margin:14px 0}
.field-map [data-map]{height:clamp(320px,60vh,710px);isolation:isolate;border-radius:14px;background:var(--slate)}
.field-map [data-map] :is(.leaflet-tooltip,.leaflet-control-attribution,.leaflet-bar a){
  background:#121217eb;color:var(--text-primary);border-color:var(--edge);box-shadow:none}
.field-map [data-map] .leaflet-bar a{width:44px;height:44px;line-height:44px}
.field-map [data-map] .leaflet-control-attribution a{color:#ff9999}
.field-map .leaflet-tooltip:before{display:none}
.field-map [role=status]{position:static}
.field-map dialog .primary{width:auto;margin:0}
.field-map [data-plan],.field-map [data-irrigation]{border-radius:14px;overflow:auto;background:var(--bg-carbon)}
.field-map [data-guide] a{display:flex;align-items:center;min-height:44px;font-weight:650}
.field-map [data-guide]{max-height:155px;overflow:auto;background:var(--slate);border-radius:12px;padding:0 12px}
.field-map dialog p{margin:6px 0}
.field-map [data-stages],.field-map [data-keys]{display:grid;gap:6px;margin:10px 0;grid-template-columns:repeat(3,minmax(0,1fr))}
.field-map [data-stages] button{display:grid;gap:2px;font-size:13px;padding:6px 3px}
.field-map [data-stages] b{font-size:18px}
.field-map output{font-size:22px;font-weight:bold;min-width:3ch;text-align:center;flex:1;color:#ff8585}
.field-map [data-stops]{margin-top:12px}
.field-map [data-stops] button{display:block;text-align:left;border-left:4px solid var(--zone);padding:12px}
`;

function layout() {
  return `<style>${css}</style>
    <b>472620 &amp; 472648 S 4725 Rd</b> <span class="cfo-pill">Westville</span>
    <nav class="cfo-tab-bar" aria-label="Property views">${tabs.map((name, i) => `<button data-tab="${i}">${name}</button>`).join('')}</nav>
    <div role="status" data-message></div>
    <div data-ground>
      <small>Approximate layout · boundaries are unsurveyed. West ENE → WSW · East NNE → SSW</small>
      <div data-live>
        <div class="field-line"><button data-track>📍 Track My Phone GPS</button><span data-gps role="status"></span></div>
        <div data-map aria-label="Satellite imagery of the property"></div>
      </div>
      <div data-plan hidden></div>
      <div class="cfo-badge-grid" data-stops>${areas.map(a => `<button data-stop="${a.id}" style="--zone:${a.color}">${a.label}</button>`).join('')}</div>
    </div>
    <div data-irrigation hidden></div>
    <dialog class="cfo-modal-dark" aria-labelledby="field-title">${drawer()}</dialog>`;
}

function drawer() {
  return `<div class="field-line"><strong id="field-title" style="flex:1;min-width:0"></strong><button data-close>Close</button></div>
    <p data-info></p>
    <div data-log>
      <select aria-label="Crop block"></select><p data-variety></p>
      <progress class="cfo-progress-bar" aria-label="Planted / Target"></progress>
      <div data-guide></div>
      <div data-stages>${stages.map(stage => `<button data-stage="${stage}">${stage}<b>0</b></button>`).join('')}</div>
      <div class="field-line">
        <button data-step="-1">−1</button><output aria-label="New total"></output><button data-step="1">+1</button>
        <button class="primary" data-save>Set total</button>
      </div>
      <div data-keys>${[1,2,3,4,5,6,7,8,9,'Clear',0,'⌫'].map(key => `<button data-key="${key}">${key}</button>`).join('')}</div>
      <span role="status"></span>
    </div>`;
}

function currentBlock(dialog, rows) {
  const id = dialog.querySelector('select').value;
  return rows.find(row => row.id === id);
}

function showGuide(node, id) {
  if (node.dataset.block === id) return;
  node.dataset.block = id;
  const sections = plantGuide(id).map(plant => {
    const section = document.createElement('section');
    const text = document.createElement('p');
    text.textContent = `${plant.name} · Target pH ${plant.phMin}–${plant.phMax} · ${timeline(plant)}`;
    const link = document.createElement('a');
    link.href = '#agronomy/' + plant.id;
    link.textContent = '🌱 Open Full Plant SOP';
    link.setAttribute('aria-label', 'Open Full Plant SOP for ' + plant.name);
    section.append(text, link);
    return section;
  });
  node.hidden = !sections.length;
  node.replaceChildren(...sections);
  node.scrollTop = 0;
}

export function patchDrawer(dialog, rows) {
  if (dialog.querySelector('[data-log]').hidden) return;
  const block = currentBlock(dialog, rows);
  if (!block) return;
  const values = counts(block);
  const buttons = dialog.querySelectorAll('[data-stage]');
  for (const [i, button] of buttons.entries()) {
    const active = stages[i] === dialog.dataset.stage;
    button.setAttribute('aria-pressed', String(active));
    button.querySelector('b').textContent = values[i];
    if (active && !dialog.dataset.editing) dialog.querySelector('output').value = values[i];
  }
  const planted = values[stages.indexOf('Planted')];
  const progress = dialog.querySelector('progress');
  progress.max = block.quantity;
  progress.value = planted;
  dialog.querySelector('[data-variety]').textContent = `${block.variety} · Planted / Target · ${planted} / ${block.quantity}`;
}

function resetInput(dialog, stage) {
  delete dialog.dataset.editing;
  dialog.dataset.stage = stage;
  dialog.querySelector('[role=status]').textContent = '';
  showGuide(dialog.querySelector('[data-guide]'), dialog.querySelector('select').value);
  patchDrawer(dialog, getSnapshot().Crop_Blocks);
}

function openArea(dialog, id) {
  const { Zones, Crop_Blocks } = getSnapshot();
  const zone = Zones.find(item => item.id === id);
  const area = areas.find(item => item.id === id);
  const rows = Crop_Blocks.filter(row => row.zone_id === id && id !== 'DAD_EXCLUSION');
  dialog.querySelector('strong').textContent = zone?.name || area.label;
  const description = zone?.description ?? '';
  const text = description.split(' · ')[1] || description || 'Building · no planting';
  const deck = area.slope === 'east' ? ' BigDog decks · 42″ / 60″ / 72″' : '';
  dialog.querySelector('[data-info]').textContent = text + deck;
  dialog.querySelector('[data-log]').hidden = !rows.length;
  const select = dialog.querySelector('select');
  select.replaceChildren(...rows.map(row => new Option(row.crop + ' · ' + row.variety, row.id)));
  resetInput(dialog, stages[0]);
  dialog.showModal();
  dialog.scrollTop = 0;
}

function commitCount(dialog, step) {
  const row = currentBlock(dialog, getSnapshot().Crop_Blocks);
  const stage = dialog.dataset.stage;
  const message = dialog.querySelector('[role=status]');
  const draft = dialog.querySelector('output').value;
  if (!step && !draft) {
    message.textContent = 'Enter a total, including 0 to reset.';
    return;
  }
  try {
    const value = step ? counts(row)[stages.indexOf(stage)] + step : Number(draft);
    setCount(row.id, stage, value);
    resetInput(dialog, stage);
    message.textContent = stage + ' recorded on this device.';
  } catch (error) {
    message.textContent = error.message;
  }
}

function bindDrawer(dialog) {
  dialog.querySelector('select').onchange = () => resetInput(dialog, dialog.dataset.stage);
  dialog.onclick = event => {
    const data = event.target.closest('button')?.dataset;
    if (!data) return;
    if ('close' in data) dialog.close();
    if (data.stage) resetInput(dialog, data.stage);
    if (data.step || 'save' in data) commitCount(dialog, Number(data.step));
    if (!data.key) return;
    const output = dialog.querySelector('output');
    const prior = dialog.dataset.editing || data.key === '⌫' ? output.value : '';
    output.value = data.key === 'Clear' ? '' : nextValue(prior, data.key).slice(0, 6);
    dialog.dataset.editing = 'yes';
    dialog.querySelector('[role=status]').textContent = 'Set total to record this count.';
  };
}

let leafletLoad;
function asset(tag, file, integrity) {
  return new Promise((resolve, reject) => {
    const node = document.createElement(tag);
    const url = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.' + file;
    node.crossOrigin = 'anonymous';
    node.integrity = 'sha256-' + integrity;
    if (tag === 'link') {
      node.rel = 'stylesheet';
      node.href = url;
    } else node.src = url;
    const deadline = setTimeout(failed, 10000);
    function failed() {
      clearTimeout(deadline);
      node.remove();
      reject(Error('Leaflet unavailable'));
    }
    node.onerror = failed;
    node.onload = () => {
      clearTimeout(deadline);
      resolve();
    };
    document.head.append(node);
  });
}

function leaflet() {
  leafletLoad ??= Promise.all([
    asset('link', 'css', 'p4NxAoJBhIIN+hmNHrzRCf9tD/miZyoHS5obTRR9BMY='),
    asset('script', 'js', '20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo=')
  ]).catch(error => {
    leafletLoad = undefined;
    throw error;
  });
  return leafletLoad;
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

function imagery(state, map, L) {
  const tiles = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
    maxNativeZoom: 19, maxZoom: 21, attribution: 'Imagery © Esri, Maxar, Earthstar Geographics, GIS User Community'
  });
  let loaded = false;
  tiles.on('loading', () => { loaded = false; });
  tiles.on('tileload', () => { loaded = true; });
  tiles.on('load', () => {
    if (!loaded && state.map === map) {
      state.map = null;
      map.remove();
      fallback(state, 'Satellite tiles unavailable.');
    }
  });
  tiles.addTo(map);
}

function drawSatellite(state) {
  const L = window.L;
  const map = L.map(state.root.querySelector('[data-map]'), { maxZoom: 21 }).setView(center, 17);
  state.map = map;
  const { svg, bounds } = satelliteMarkings();
  map.fitBounds(bounds, { padding: [14, 14], maxZoom: 18 });
  imagery(state, map, L);
  for (const area of areas) {
    const polygon = L.polygon(area.corners.map(latLng), { color: area.color, weight: 3, fillOpacity: .34 });
    polygon.addTo(map).on('click', () => state.openArea(area.id));
    const title = area.slope ? area.label.split(' · ')[0] : area.label;
    polygon.bindTooltip(title, { direction: 'center', permanent: Boolean(area.slope || area.id === 'DAD_EXCLUSION') });
  }
  L.svgOverlay(svg, bounds, { interactive: false }).addTo(map);
  state.stop = locator(state.root, map, L);
}

function fallback(state, message) {
  if (state.active !== 0) return;
  switchTab(state, 1);
  state.root.querySelector('[data-message]').textContent = message + ' Showing the offline blueprint.';
}

async function showMap(state) {
  if (!navigator.onLine) return fallback(state, 'Offline.');
  if (state.map) return state.map.invalidateSize();
  const message = state.root.querySelector('[data-message]');
  message.textContent = 'Loading satellite…';
  try {
    await leaflet();
    if (state.active !== 0 || state.map) return;
    message.textContent = '';
    drawSatellite(state);
  } catch (error) {
    fallback(state, error.message);
  }
}

function switchTab(state, index) {
  const { root, plan, water } = state;
  state.active = index;
  if (index !== 0) state.stop?.();
  root.querySelector('[data-message]').textContent = '';
  for (const tab of root.querySelectorAll('[data-tab]')) {
    tab.setAttribute('aria-pressed', String(Number(tab.dataset.tab) === index));
  }
  root.querySelector('[data-ground]').hidden = index === 2;
  root.querySelector('[data-live]').hidden = index !== 0;
  plan.hidden = index !== 1;
  water.hidden = index !== 2;
  if (index === 0) showMap(state);
  if (index === 1) {
    const rows = getSnapshot().Crop_Blocks;
    if (plan.firstChild) patchPlan(plan, rows);
    else mountPlan(plan, { rows, openArea: state.openArea });
  }
  if (index === 2) {
    const rows = getSnapshot().Irrigation_Zones;
    if (water.firstChild) patchWater(water, rows);
    else mountWater(water, { rows });
  }
}

function monitor(state, signal) {
  const offline = () => fallback(state, 'Offline.');
  const unsubscribe = subscribe(() => {
    const snapshot = getSnapshot();
    if (!snapshot) return dispose();
    if (state.dialog.open) patchDrawer(state.dialog, snapshot.Crop_Blocks);
    if (state.active === 1) patchPlan(state.plan, snapshot.Crop_Blocks);
    if (state.active === 2) patchWater(state.water, snapshot.Irrigation_Zones);
  });
  const observer = new MutationObserver(() => {
    if (!state.root.isConnected) dispose();
  });
  function dispose() {
    if (state.active === -1) return;
    state.active = -1;
    observer.disconnect();
    unsubscribe();
    state.stop?.();
    state.map?.remove();
    state.dialog.close();
    window.removeEventListener('offline', offline);
    signal?.removeEventListener('abort', dispose);
  }
  observer.observe(document.body, { childList: true, subtree: true });
  window.addEventListener('offline', offline);
  signal?.addEventListener('abort', dispose, { once: true });
  return dispose;
}

export function mountView(container, ctx) {
  const root = document.createElement('section');
  root.className = 'field-map';
  root.innerHTML = layout();
  container.replaceChildren(root);
  const dialog = root.querySelector('dialog');
  const state = {
    root, dialog, plan: root.querySelector('[data-plan]'), water: root.querySelector('[data-irrigation]'),
    openArea: id => openArea(dialog, id)
  };
  bindDrawer(dialog);
  root.querySelector('nav').onclick = event => {
    const tab = event.target.closest('[data-tab]');
    if (tab) switchTab(state, Number(tab.dataset.tab));
  };
  root.querySelector('[data-stops]').onclick = event => {
    if (event.target.dataset.stop) state.openArea(event.target.dataset.stop);
  };
  switchTab(state, 0);
  return monitor(state, ctx?.signal);
}
