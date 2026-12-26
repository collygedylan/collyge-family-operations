import { getSnapshot, subscribe } from '../core/cfo-data-client.js';
import { mountView as mountDrawer } from './map-zone-drawer.js';
import { areas, center, mountView as mountPlan, patchPlan } from './property-plan-svg.js';
import { mountView as mountWater, patchWater } from './irrigation-diagram-svg.js';
import { mountView as mountHub } from './property-media-hub.js';
import { mountView as mountEditor } from './map-zone-editor.js';

const tabs = ['🛰️ Live GPS Satellite', '🗺️ Full Property Blueprint', '💧 Well & 2" Layflat Diagram', '🖼️ Vision & Blueprints'];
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
.field-map [data-plan],.field-map [data-irrigation]{border-radius:14px;overflow:auto;background:var(--bg-carbon)}
.field-map [data-stops]{margin-top:12px}
@media(max-width:640px){.field-map [data-map]{height:50vh;min-height:300px;max-height:440px}}
.field-map [data-map].scroll-page{touch-action:pan-y}
.field-map [data-stops] button{display:block;text-align:left;border-left:4px solid var(--zone);padding:10px}
`;

function layout() {
  return `<style>${css}</style>
    <b>472620 &amp; 472648 S 4725 Rd</b> <span class="cfo-pill">Westville</span>
    <nav class="cfo-tab-bar" aria-label="Property views">${tabs.map((name, i) => `<button data-tab="${i}">${name}</button>`).join('')}</nav>
    <div role="status" data-message></div>
    <div class="cfo-card" data-ground>
      <small>Approximate layout · boundaries are unsurveyed. West ENE → WSW · East NNE → SSW</small>
      <div data-live>
        <div class="field-line"><button data-track>📍 Track My Phone GPS</button><button data-gestures hidden></button>
          <span data-gps role="status"></span></div>
        <div data-editor></div>
        <div data-map aria-label="Satellite imagery of the property"></div>
      </div>
      <div data-plan hidden></div>
      <div class="cfo-badge-grid" data-stops>${areas.map(a => `<button data-stop="${a.id}" style="--zone:${a.color}">${a.label}</button>`).join('')}</div>
    </div>
    <div data-irrigation hidden></div>
    <div data-hub hidden></div>`;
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

function imagery(state, map, L) {
  const tiles = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
    maxNativeZoom: 19, maxZoom: 21, attribution: 'Imagery © Esri, Maxar, Earthstar Geographics, GIS User Community'
  });
  let loaded = false;
  tiles.on('loading', () => { loaded = false; });
  tiles.on('tileload', () => { loaded = true; });
  tiles.on('load', () => {
    if (!loaded && state.map === map) {
      if (state.editor?.keepDraft()) {
        state.root.querySelector('[data-message]').textContent = 'Imagery unavailable. Your edits remain on the map.';
        return;
      }
      state.editor?.dispose();
      state.editor = null;
      state.map = null;
      map.remove();
      fallback(state, 'Satellite tiles unavailable.');
    }
  });
  tiles.addTo(map);
}

function bindGestures(root, map) {
  const toggle = root.querySelector('[data-gestures]');
  const canvas = map.getContainer();
  const setActive = active => {
    const action = active ? 'enable' : 'disable';
    map.dragging[action]();
    map.touchZoom[action]();
    canvas.classList.toggle('scroll-page', !active);
    toggle.setAttribute('aria-pressed', String(active));
    toggle.textContent = active ? 'Scroll page' : 'Pan & zoom map';
  };
  toggle.hidden = false;
  toggle.onclick = () => setActive(canvas.classList.contains('scroll-page'));
  const mobile = window.matchMedia('(max-width: 640px), (pointer: coarse)').matches;
  setActive(!mobile);
  let previous;
  return editing => {
    if (editing) previous = map.dragging.enabled();
    setActive(editing || previous);
  };
}

function drawSatellite(state) {
  const L = window.L;
  const map = L.map(state.root.querySelector('[data-map]'), { maxZoom: 21, scrollWheelZoom: false }).setView(center, 17);
  state.map = map;
  const editGestures = bindGestures(state.root, map);
  state.editor = mountEditor(state.root.querySelector('[data-editor]'), {
    map, L, editGestures, root: state.root, session: state.ctx.state, openArea: state.openArea
  });
  imagery(state, map, L);
}

function fallback(state, message) {
  if (state.active !== 0) return;
  state.root.querySelector('[data-gestures]').hidden = true;
  switchTab(state, 1);
  state.root.querySelector('[data-message]').textContent = message + ' Showing the offline blueprint.';
}

async function showMap(state) {
  if (state.map) {
    state.map.invalidateSize();
    state.editor.refresh(getSnapshot());
    return;
  }
  if (!navigator.onLine) return fallback(state, 'Offline.');
  const message = state.root.querySelector('[data-message]');
  message.textContent = 'Loading satellite…';
  try {
    await leaflet();
    if (state.active !== 0 || state.map) return;
    message.textContent = '';
    drawSatellite(state);
  } catch (error) {
    state.editor?.dispose();
    state.map?.remove();
    state.map = null;
    fallback(state, error.message);
  }
}

function renderPlan(container, rows, openArea) {
  if (container.firstChild) patchPlan(container, rows);
  else mountPlan(container, { rows, openArea });
}

function switchTab(state, index) {
  const { root, plan, water } = state;
  state.active = index;
  if (index !== 0) state.editor?.stopTracking();
  root.querySelector('[data-message]').textContent = '';
  for (const tab of root.querySelectorAll('[data-tab]')) {
    tab.setAttribute('aria-pressed', String(Number(tab.dataset.tab) === index));
  }
  root.querySelector('[data-ground]').hidden = index >= 2;
  root.querySelector('[data-live]').hidden = index !== 0;
  plan.hidden = index !== 1;
  water.hidden = index !== 2;
  state.hub.hidden = index !== 3;
  if (index === 0) showMap(state);
  const snapshot = getSnapshot();
  if (!snapshot && (index === 1 || index === 2)) {
    root.querySelector('[data-message]').textContent = 'Open a family session to load this diagram.';
    return;
  }
  if (index === 1) renderPlan(plan, snapshot.Crop_Blocks, state.openArea);
  if (index === 3) {
    state.refreshHub ??= mountHub(state.hub, {
      ...state.ctx, renderPlan: (container, rows) => renderPlan(container, rows, state.openArea)
    });
  }
  if (index === 2) {
    const rows = snapshot.Irrigation_Zones;
    if (water.firstChild) patchWater(water, rows);
    else mountWater(water, { rows });
  }
}

function monitor(state, signal) {
  const offline = () => !state.editor?.keepDraft() && fallback(state, 'Offline.');
  const unsubscribe = subscribe(() => {
    const snapshot = getSnapshot();
    if (!snapshot) {
      dispose();
      state.root.textContent = 'Open a family session to use the map.';
      return;
    }
    if (state.active === 0) state.editor?.refresh(snapshot);
    state.refreshHub?.(snapshot);
    state.drawer.refresh(snapshot.Crop_Blocks);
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
    state.editor?.dispose();
    state.map?.remove();
    state.drawer.close();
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
  root.className = 'cfo-page field-map';
  root.innerHTML = layout();
  container.replaceChildren(root);
  const drawer = mountDrawer(root, { message: root.querySelector('[data-message]') });
  const state = {
    root, drawer, ctx, hub: root.querySelector('[data-hub]'),
    plan: root.querySelector('[data-plan]'), water: root.querySelector('[data-irrigation]'),
    openArea: drawer.open
  };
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
