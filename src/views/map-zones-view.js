import { icon, chromeLabel } from '../ui/icons.js';
import { getSnapshot, subscribe } from '../core/cfo-data-client.js';
import { mountView as mountDrawer } from './map-zone-drawer.js';
import { areas, filters, matchesFilter, parcel, resolveZone } from '../core/zone-code-registry.js';
import { badgeLayout, mountView as mountPlan, patchPlan } from './property-plan-svg.js';
import { mountView as mountWater, patchWater } from './irrigation-diagram-svg.js';
import { mountView as mountHub } from './property-media-hub.js';
import { mountView as mountEditor } from './map-zone-editor.js';

const tabs = ['Live GPS Satellite', 'Full Property Blueprint', 'Well & 2" Layflat Diagram', 'Vision & Blueprints'];
const mobile = () => window.matchMedia('(max-width: 640px), (pointer: coarse)').matches;
const css = `
.field-map .field-line{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:10px 0}
.field-map nav{margin:14px 0}
.field-map [data-filters]{display:flex;gap:6px;overflow:auto;padding:6px 0 10px;scrollbar-width:thin}
.field-map [data-filters] button{flex:none;border-radius:24px;font-size:13px}
.field-map .zone-badge{background:#101116ef;color:#fff;border-radius:6px;white-space:nowrap;
  font:700 10.5px/19px ui-monospace,monospace;text-align:center;box-shadow:0 2px 5px #0007}
.field-map .zone-badge span{display:block;border:1px solid;border-radius:inherit}
.field-map [data-stop] small{display:block;font-size:12px;margin-top:3px}
.field-map [data-map]{height:clamp(320px,60vh,710px);isolation:isolate;border-radius:14px;background:var(--slate)}
.field-map [data-map] :is(.leaflet-tooltip,.leaflet-control-attribution,.leaflet-bar a){
  background:#121217eb;color:var(--text-primary);border-color:var(--edge);box-shadow:none}
.field-map [data-map] .leaflet-bar a{width:44px;height:44px;line-height:44px}
.field-map [data-map] .leaflet-control-attribution a{color:#ff9999}
.field-map .leaflet-tooltip:before{display:none}
.field-map [role=status]{position:static}
.field-map [data-plan],.field-map [data-irrigation]{border-radius:14px;overflow:auto;background:var(--bg-carbon)}
.field-map [data-stops]{margin-top:12px}
@media(max-width:640px){.field-map [data-map]{height:50vh;min-height:370px;max-height:440px}}
.field-map [data-map].scroll-page{touch-action:pan-y}
.field-map [data-stops] button{display:block;text-align:left;border-left:4px solid var(--zone);padding:10px}
`;

function zoneChoices(item) {
  const lots = item.lots.map(lot => `<option value="${lot.code}">${lot.code} · ${lot.quantity} · ${lot.crop}</option>`);
  const block = `<option value="${item.code}">${item.label} · ${item.name}</option>`;
  return block + lots.join('');
}

function layout() {
  return `<style>${css}</style>
    <b>${parcel.address.replace('&', '&amp;')}</b> <a href="https://earth.google.com/web/@${parcel.earth.join(',')},0a,900d,35y,0h,0t,0r" target="_blank" rel="noopener noreferrer">Google Earth ${icon('external')}</a>
    <nav class="cfo-tab-bar" aria-label="Property views">${tabs.map((name, i) => `<button data-tab="${i}">${icon(['pin', 'map', 'drop', 'aperture'][i])} ${name}</button>`).join('')}</nav>
    <div role="status" data-message></div>
    <div class="cfo-card" data-ground>
      <small>Planning boundaries · unsurveyed. Landscape, well and mist bench outlines are estimated.</small>
      <div data-filters role="group" aria-label="Filter zones">${filters.map(([id, title]) =>
        `<button data-filter="${id}">${chromeLabel(title)}</button>`).join('')}</div>
      <div class="field-line"><button data-fit>${icon('tracker')} Fit Whole Parcel</button>
        <select aria-label="Zoom to zone or planting lot" data-jump style="min-width:0;max-width:100%;flex:1 1 180px">
          <option value="">Zoom to zone or planting lot…</option>${areas.map(zoneChoices).join('')}
        </select>
      </div>
      <b data-focus></b>
      <div data-live>
        <div class="field-line"><button data-track>${icon('pin')} Track My Phone GPS</button><button data-gestures hidden></button>
          <span data-gps role="status"></span></div>
        <div data-editor></div>
        <div data-map aria-label="Satellite imagery of the property"></div>
      </div>
      <div data-plan hidden></div>
      <div class="cfo-badge-grid" data-stops>${areas.map(a => `<button data-stop="${a.id}" style="--zone:${a.color}">${a.label}<small>${a.name}</small></button>`).join('')}</div>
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
    maxNativeZoom: 19, maxZoom: parcel.maxZoom, attribution: 'Imagery (c) Esri, Maxar, Earthstar Geographics, GIS User Community'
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
  setActive(!mobile());
  let previous;
  return editing => {
    if (editing) previous = map.dragging.enabled();
    setActive(editing || previous);
  };
}

function drawBadges(state, layer, group, shape) {
  const { map } = state;
  const L = window.L;
  const size = map.getSize();
  const project = point => map.latLngToContainerPoint(point);
  const obstacles = [{ x: 28, y: 55, half: 29, height: 67 }];
  const labels = badgeLayout(group, shape.polygons, project, size.x, size.y - 20, obstacles);
  for (const { item, origin, x, y, size: width, distance } of labels) {
    const position = map.containerPointToLatLng([x, y]);
    if (distance > 12) {
      const start = map.containerPointToLatLng([origin.x, origin.y]);
      L.polyline([start, position], { color: item.color, weight: 1.5, interactive: false }).addTo(layer);
    }
    const html = `<span style="border-color:${item.color}">${item.label}</span>`;
    const icon = L.divIcon({ html, className: 'zone-badge', iconSize: [width, 21] });
    L.marker(position, { icon, title: item.name }).addTo(layer).on('click', () => state.openArea(item.id));
  }
}

function drawSatellite(state) {
  const L = window.L;
  const zoom = mobile() ? parcel.mobileZoom : parcel.desktopZoom;
  const map = L.map(state.root.querySelector('[data-map]'), { maxZoom: parcel.maxZoom, scrollWheelZoom: false });
  map.setView(parcel.center, zoom);
  state.map = map;
  const editGestures = bindGestures(state.root, map);
  state.editor = mountEditor(state.root.querySelector('[data-editor]'), {
    map, L, zoom, editGestures, root: state.root, session: state.ctx.state, openArea: state.openArea,
    visible: state.visible, target: state.target, badges: (layer, group, shape) => drawBadges(state, layer, group, shape),
    onEdit: editing => {
      state.root.querySelector('[data-filters]').hidden = editing;
      state.root.querySelector('[data-fit]').disabled = editing;
      state.root.querySelector('[data-jump]').disabled = editing;
      state.root.querySelector('[data-stops]').hidden = editing;
    }
  });
  if (state.camera) {
    map.setView(state.camera, 19, { animate: false });
    const icon = L.divIcon({ className: 'camera-pin', iconSize: [38, 42], iconAnchor: [19, 42],
      html: '<span style="display:grid;place-items:center;background:#9f1239;border:2px solid white;border-radius:50% 50% 50% 5%;width:36px;height:36px;transform:rotate(-45deg)"><b style="transform:rotate(45deg);font-size:18px">' + icon('camera') + '</b></span>' });
    state.pin = L.marker(state.camera, { icon, title: 'Camera position', zIndexOffset: 1500 }).addTo(map);
    state.pin.bindPopup('Camera · ' + state.camera.join(', '));
  }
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
    if (state.refit) state.editor.focus(state.visible);
    state.refit = false;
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

function renderPlan(container, rows, openArea, group = areas) {
  if (container.firstChild) patchPlan(container, rows, group);
  else mountPlan(container, { rows, openArea, group });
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
  if (!snapshot && index === 2) {
    root.querySelector('[data-message]').textContent = 'Open a family session to load this diagram.';
    return;
  }
  if (index === 1) renderPlan(plan, snapshot?.Crop_Blocks ?? [], state.openArea, state.visible);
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
    if (state.active === 1) patchPlan(state.plan, snapshot.Crop_Blocks, state.visible);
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

function selectGroup(state, filter, target = null) {
  if (state.active !== undefined) {
    state.pin?.remove();
    state.pin = null;
    state.camera = null;
  }
  state.target = target;
  state.visible = target?.areas ?? areas.filter(item => matchesFilter(item, filter));
  for (const pill of state.root.querySelectorAll('[data-filter]')) {
    pill.setAttribute('aria-pressed', String(pill.dataset.filter === filter));
  }
  for (const stop of state.root.querySelectorAll('[data-stop]')) {
    stop.hidden = !state.visible.some(item => item.id === stop.dataset.stop);
  }
  const label = target?.lot ? target.lot.code + ' · ' + target.lot.quantity : target?.areas.map(item => item.label).join(' / ');
  const pin = state.camera ? 'Camera · ' + state.camera.join(', ') : '';
  state.root.querySelector('[data-focus]').textContent = [label, pin].filter(Boolean).join(' · ');
  const single = target?.areas.length === 1 ? target.areas[0].code : '';
  state.root.querySelector('[data-jump]').value = target?.lot?.code ?? single;
  if (state.active === 0) state.editor?.focus(state.visible);
  if (state.active === 1) {
    state.refit = true;
    renderPlan(state.plan, getSnapshot()?.Crop_Blocks ?? [], state.openArea, state.visible);
    state.plan.resetPlan();
  }
}

function bindZones(state) {
  const { root } = state;
  root.querySelector('[data-filters]').onclick = event => {
    const filter = event.target.closest('[data-filter]')?.dataset.filter;
    if (filter) selectGroup(state, filter);
  };
  root.querySelector('[data-fit]').onclick = () => selectGroup(state, 'all');
  root.querySelector('[data-jump]').onchange = event => {
    const target = resolveZone(event.target.value);
    selectGroup(state, target ? null : 'all', target);
  };
  root.querySelector('[data-stops]').onclick = event => {
    const id = event.target.closest('[data-stop]')?.dataset.stop;
    if (!id) return;
    if (state.active === 0) state.editor?.focus(state.visible, resolveZone(id).areas);
    state.openArea(id);
  };
}

export function mountView(container, ctx) {
  const root = document.createElement('section');
  root.className = 'cfo-page field-map';
  root.innerHTML = layout();
  container.replaceChildren(root);
  const state = {
    root, ctx, camera: ctx.route?.camera, hub: root.querySelector('[data-hub]'),
    plan: root.querySelector('[data-plan]'), water: root.querySelector('[data-irrigation]'),
    openArea: id => state.drawer.open(id, state.target?.lot?.id)
  };
  state.drawer = mountDrawer(root, {
    message: root.querySelector('[data-message]'),
    focus: code => {
      if (state.active >= 2) switchTab(state, 1);
      selectGroup(state, null, resolveZone(code));
      root.querySelector('[data-ground]').scrollIntoView({ block: 'start' });
    }
  });
  root.querySelector('nav').onclick = event => {
    const tab = event.target.closest('[data-tab]');
    if (tab) switchTab(state, Number(tab.dataset.tab));
  };
  bindZones(state);
  const target = resolveZone(ctx.route?.zoneCode);
  selectGroup(state, target ? null : 'all', target);
  switchTab(state, 0);
  return monitor(state, ctx?.signal);
}
