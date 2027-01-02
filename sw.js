const CACHE_VERSION = 'cfo-v01.02.27.08';
const prefix = 'collyge-family-operations-';
const cacheName = prefix + CACHE_VERSION;
const files = [
  './src/styles/theme-obsidian.css', './src/styles/shell-glass.css', './src/styles/home-bento.css',
  './src/styles/field-keypad.css', './src/styles/drive-workspace.css', './src/styles/stock-workspace.css',
  './src/ui/field-keypad.js', './src/ui/field-keypad-drive.js', './src/ui/field-keypad-stock.js',
  './src/ui/icons.js', './src/ui/home-dashboard.js', './src/ui/quick-find.js',
  './src/services/password-guard.js', './src/views/user-access-view.js', './src/views/shopping-view.js',
  './src/styles/user-access.css', './src/styles/social.css',
  './src/services/family-session.js', './src/services/family-commands.js', './src/services/ops-sync.js',
  './src/services/family-workspace.js', './src/services/workspace-records.js', './src/views/family-hub-client.js',
  './assets/inventory-stock/kobalt-9023832.webp', './assets/inventory-stock/project-source-6565079.webp',
  './assets/inventory-stock/general-atc12-2416790.webp',
  './src/services/plaid-arvest-client.js', './src/services/plaid-arvest.js', './src/views/household-finance-arvest.js',
  './src/services/household-finance-store.js', './src/views/household-finance-view.js', './src/styles/household-finance.css',
  './src/core/planting-zones.js', './src/core/farm-survey.js', './src/engine/plant-funnel.js',
  './src/engine/drive-build.js', './src/ui/drive-build.js', './src/ui/drive-cut-sheet.js',
  './src/ui/drive-zone-map.js', './src/ui/drive-planting.js', './src/ui/drive-zone.css',
  './src/ui/hub.css', './src/ui/hub-docs.js', './src/ui/finance-dashboard.js',
  './src/services/hub-portals.js', './src/services/hub-docs.js', './src/services/finance-source.js',
  './src/core/finance-pin.js', './src/core/finance-report.js', './src/core/finance-session.js',
  './src/views/hub-view.js', './src/views/private-finance-view.js',
  './src/ui/family.css', './src/ui/family-feed.js', './src/services/family-sync.js',
  './src/core/family-board.js', './src/services/family-photo.js',
  './src/views/kitchen-view.js', './src/views/wall-view.js', './src/views/flash-view.js',
  './src/engine/bill-auto-matcher.js', './src/engine/cashflow-ledger-engine.js', './src/engine/finance-tax-engine.js',
  './src/services/bank-csv-importer.js', './src/services/household-banking-client.js', './src/services/receipt-photo-service.js',
  './src/ui/qr-svg-generator.js', './src/views/container-par-card.js', './src/views/finance-tax-view.js',
  './src/views/household-banking-view.js', './src/views/household-bills-panel.js', './src/views/inventory-containers-view.js',
  './src/views/labor-view.js', './src/views/manual-reader-view.js', './src/views/storefront-view.js', './src/views/woodshop-view.js',
  './src/core/access-matrix.js', './src/services/sheets-auth-client.js', './src/services/private-vault-sync.js',
  './src/core/personal-finance.js', './src/views/personal-finance-view.js', './src/ui/account.css', './src/ui/workspace-access.js',
  './src/core/tile-order.js', './src/core/stockroom-overview.js', './src/ui/home-layout.js', './src/ui/launcher.css',
  './src/core/boston-access.js', './src/core/boston-csv.js', './src/core/boston-dates.js', './src/core/boston-commands.js', './src/core/boston-events.js',
  './src/core/boston-stats.js', './src/core/boston-storage.js', './src/core/boston-verizon.js',
  './src/ui/boston-calendar.js', './src/ui/boston-calls.js', './src/ui/boston-fields.js',
  './src/ui/boston-ledger.js', './src/ui/boston-report.js', './src/ui/boston.css',
  './src/views/boston-tracker-view.js',
  './src/core/uuid.js', './src/core/inventory-store.js', './src/core/inventory-locations.js', './src/core/inventory-seed.js',
  './src/core/inventory-audit.js', './src/core/inventory-taxonomy.js',
  './src/engine/intake-commands.js', './src/engine/intake-matching.js',
  './src/engine/inventory-catalog.js', './src/engine/project-readiness.js',
  './src/services/intake-client.js', './src/services/intake-media.js',
  './src/services/intake-queue.js', './src/services/inventory-persistence.js', './src/services/inventory-sync.js',
  './src/ui/item-photos.js', './src/ui/photo-picker.js', './src/ui/receipt-checklist.js',
  './src/ui/stockroom-catalog.js', './src/ui/stockroom-forms.js', './src/ui/stockroom-locations.js', './src/ui/stockroom-icons.js',
  './src/ui/stockroom-intake.js', './src/ui/stockroom-projects.js', './src/ui/stockroom.css',
  './src/views/stockroom-view.js',
  './src/engine/plant-vision-ml-engine.js', './src/engine/shear-state-engine.js',
  './src/engine/collyge-farm-brain.js', './src/views/farm-brain-assistant.js',
  './src/services/tag-print-studio.js',
  './src/views/family-comms-view.js', './src/ui/incoming-call-overlay.js', './src/services/push-notification-service.js',
  './src/services/family-comms-client.js', './src/services/webrtc-call-engine.js',
  './src/engine/plant-profitability-engine.js', './src/views/plant-profit-mulch-view.js',
  './src/engine/self-funding-phase-engine.js',
  './src/core/homestead-master-bom.js', './src/core/holiday-decor-catalog.js', './src/views/materials-bom-view.js',
  './src/views/holiday-decor-view.js', './src/ui/gesture-photo-viewer.js',
  './src/views/table-management-view.js', './src/views/user-role-access-panel.js',
  './src/engine/weather-gdd-guard-engine.js', './src/views/smart-field-guard-view.js',
  './src/engine/que-lifecycle-engine.js', './src/views/que-workspace-view.js',
  './src/engine/dynamic-cutting-engine.js',
  './src/engine/gdd-growth-disease-engine.js', './src/views/plant-card-tabs-panel.js',
  './src/core/plant-tag-registry.js', './src/core/mulch-calculator-engine.js',
  './src/views/drive-av-view.js', './src/views/item-detail-keypad-sheet.js',
  './src/ui/cfo-custom-controls.js', './src/ui/sync-progress-modal.js',
  './src/engine/inventory-par-engine.js', './src/engine/store-shipping-engine.js', './src/engine/woodshop-bom-engine.js',
  './src/views/ops-equipment-view.js',
  './assets/homestead-vision.jpg', './assets/pool-hangout-render.jpg', './assets/homestead-blueprint.jpg', './assets/google-earth-zones.jpg',
  './assets/sunken-terrace.jpg', './assets/entrance-solar-gate.jpg', './assets/fence-solar-christmas.jpg',
  './assets/farmhouse-front.jpg', './assets/greenhouse-berries.jpg', './assets/farm-driveway.jpg',
  './assets/north-wedge-trees.jpg', './assets/wood-shop.jpg', './assets/orchard-southeast.jpg', './assets/road-fence-headland.jpg',
  './assets/homestead-vision.svg', './assets/pool-hangout-render.svg', './assets/homestead-blueprint.svg', './assets/google-earth-zones.svg',
  './src/core/block-owner-resolver.js', './src/engine/canonical-farm-row.js', './src/engine/publish-farm-evaluation.js',
  './src/core/farm-photos-catalog.js', './src/views/farm-photos-view.js',
  './src/core/pool-hangout-plan.js', './src/views/pool-hangout-panel.js',
  './index.html', './manifest.webmanifest', './version.json',
  './src/ui/device-screen-detector.js',
  './src/ui/theme-red-black.css', './src/ui/workspace-components.css', './src/ui/app-shell.js',
  './src/ui/mobile-nav.js', './src/ui/pwa-install-modal.js', './src/ui/install-invite.js',
  './src/ui/fast-keypad.js', './src/ui/login-modal.js',
  './src/core/runtime-watchdog.js', './src/core/version-check.js', './src/core/module-registry.js', './src/core/state.js', './src/core/env-config.js',
  './src/core/family-auth.js', './src/core/cfo-data-client.js', './src/core/seed-blueprint-data.js',
  './src/core/zone-code-registry.js', './src/core/seed-schedule-and-shop.js',
  './src/views/map-zones-view.js', './src/views/map-zone-editor.js',
  './src/views/property-plan-svg.js', './src/views/irrigation-diagram-svg.js',
  './src/core/production-cultivar-specs.js',
  './src/views/property-media-hub.js', './src/core/agronomy-production-catalog.js',
  './src/core/agronomy-landscape-catalog.js', './src/engine/agronomy-lifecycle-engine.js',
  './src/core/monthly-ops-roadmap.js',
  './src/engine/planting-schedule-engine.js', './src/views/schedule-view.js', './src/views/auger-field-card.js',
  './src/views/crop-agronomy-view.js', './src/views/map-zone-drawer.js'
];
const scope = self.registration.scope;

self.addEventListener('install', event => {
  event.waitUntil(precache());
});

// Fetch the store and its seed dependencies under the same release key,
// including when the CDN still holds unversioned scripts from the last build.
function stockAsset(url) {
  if (/\/(?:inventory-[\w-]+|cfo-data-client|stockroom-[\w-]+)\.js$/.test(url.pathname)) {
    url.searchParams.set('v', CACHE_VERSION);
  }
  return url.href;
}

async function precache() {
  const cache = await caches.open(cacheName);
  await cache.addAll(files.map(file => new Request(stockAsset(new URL(file, scope)), {
    cache: 'no-store', referrerPolicy: 'no-referrer'
  })));
  await self.skipWaiting();
}

self.addEventListener('activate', event => {
  event.waitUntil(activate());
});

async function activate() {
  const installed = await caches.match(scope + 'version.json', { cacheName });
  if (installed?.status !== 200) throw Error('Release cache incomplete.');
  const names = await caches.keys();
  const old = names.filter(name => name.startsWith(prefix) && name !== cacheName);
  await Promise.all(old.map(name => caches.delete(name)));
  await self.clients.claim();
}

function shellKey(request) {
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  const revision = url.searchParams.get('v');
  url.search = '';
  url.hash = '';
  if (!url.href.startsWith(scope)) return;
  const path = url.href.slice(scope.length);
  if (revision && /^assets\/inventory-stock\/[\w-]+\.webp$/.test(path)) {
    url.searchParams.set('v', revision);
    return url.href;
  }
  if (!path || path === 'index.html') return scope + 'index.html';
  if (path === 'manifest.webmanifest' || path === 'version.json') return url.href;
  if (/^(assets|src)\/[\w./-]+\.(css|js|html|webp|jpe?g|png|svg)$/i.test(path)) return stockAsset(url);
}

self.addEventListener('fetch', event => {
  const request = event.request;
  const target = new URL(request.url);
  if (target.hostname === 'script.google.com') return;
  const key = shellKey(request);
  if (!key) return;
  const options = { cache: 'no-store', referrerPolicy: 'no-referrer' };
  // Explicit timestamp probes and the release manifest must observe deployments.
  if (key !== scope + 'version.json' && !target.searchParams.has('t')) {
    event.respondWith(cacheFirst(request, key, options));
    return;
  }
  const network = fetch(request, options)
    .then(response => ({ response }), error => ({ error }));
  event.waitUntil(network.then(({ response }) => storeResponse(key, response)));
  event.respondWith(networkFirst(network, key));
});

async function cacheFirst(request, key, options) {
  const cached = await fallback(key);
  if (cached) return cached;
  const response = await fetch(request, options);
  await storeResponse(key, response);
  return response;
}

async function storeResponse(key, response) {
  if (response?.status !== 200 || response.redirected) return;
  try {
    const copy = response.clone();
    const cache = await caches.open(cacheName);
    await cache.put(key, copy);
  } catch (error) {
    console.warn('Shell cache write failed', error.name);
  }
}

async function fallback(key) {
  try {
    const cached = await caches.match(key, { cacheName });
    if (!cached || key !== scope + 'version.json') return cached;
    const headers = new Headers(cached.headers);
    headers.set('X-CFO-Offline', '1');
    return new Response(cached.body, { headers });
  } catch (error) {
    console.warn('Shell cache read failed', error.name);
  }
}

async function networkFirst(network, key) {
  let timer;
  const deadline = new Promise(resolve => {
    timer = setTimeout(resolve, 1200);
  });
  try {
    const result = await Promise.race([network, deadline]);
    if (result?.response?.ok) return result.response;
    const cached = await fallback(key);
    if (cached) return cached;
    const { response, error } = result ?? await network;
    if (error) throw error;
    return response;
  } finally {
    clearTimeout(timer);
  }
}

async function familyWindows() {
  const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  return windows.filter(client => client.url.startsWith(scope));
}

async function openFamilyRoute(route) {
  const hash = route === 'que' ? '#que' : '#comms';
  const windows = await familyWindows();
  const client = windows.find(item => item.focused) || windows[0];
  if (!client) return self.clients.openWindow(scope + hash);
  client.postMessage({ type: 'cfo-open', hash });
  return client.focus();
}

self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil(openFamilyRoute(event.notification.data?.route));
});

async function wakeFamily() {
  const clients = await familyWindows();
  for (const client of clients) client.postMessage({ type: 'cfo-wake' });
}

self.addEventListener('periodicsync', event => {
  if (event.tag === 'cfo-family') event.waitUntil(wakeFamily());
});

async function pushNotice(data) {
  const settings = await caches.open('cfo-family-notifications');
  if (!await settings.match(scope + 'enabled')) return;
  const kind = String(data.kind || '').toUpperCase();
  const titles = new Map([['CALL', 'Incoming family call'], ['PTT_AUDIO', 'New voice clip'],
    ['URGENT', 'Urgent family message'], ['QUE', 'New Que assignment'],
    ['FROST', 'Critical frost alert'], ['DISEASE', 'Critical disease alert']]);
  const route = ['QUE', 'FROST', 'DISEASE'].includes(kind) ? 'que' : 'comms';
  await self.registration.showNotification(titles.get(kind) || 'Family update', {
    tag: 'cfo-' + kind, requireInteraction: kind === 'CALL', data: { route },
    body: route === 'que' ? 'Open Action Que' : 'Open family communications'
  });
  await wakeFamily();
}

self.addEventListener('push', event => {
  let data;
  try {
    data = event.data?.json();
  } catch {
    data = { kind: 'UPDATE' };
  }
  event.waitUntil(pushNotice(data || {}));
});
