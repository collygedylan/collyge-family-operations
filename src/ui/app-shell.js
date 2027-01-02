import { buttonIcons, chromeLabel } from './icons.js';
import { familySession, resumeFamily } from '../services/family-session.js';
import { warmPrivateView } from '../services/private-vault-sync.js';
import { watchAccess } from './workspace-access.js';
import { initRuntimeWatchdog, reportIncident } from '../core/runtime-watchdog.js';
import { APP_NAME } from '../core/env-config.js';
import { setOffline, state } from '../core/state.js';
import { accounts, getVaultPin, savedLogin, storageKey, isHouseholdFinanceAuthorized, moduleAccess, expireLogin } from '../core/family-auth.js';
import { syncCard, paintFamily, paintOperations, watchUnread } from './home-dashboard.js';
import { serviceLogs } from '../views/ops-equipment-view.js';
import { updateTiles, wireCustomControls } from './cfo-custom-controls.js';
import { getSnapshot, restoreDevice, subscribe, revalidate } from '../core/cfo-data-client.js';
import { createLoginModal, syncMessage, renderConnection } from './login-modal.js';
import { loadView, resolveRoute } from '../core/module-registry.js';
import { openKeypad } from './fast-keypad.js';
import { renderVision } from '../views/property-media-hub.js';
import { wireInstaller } from './pwa-install-modal.js';
import { cameraActive, createVersionCheck, runningVersion } from '../core/version-check.js';
import { wireNavigation, describeHomeTiles } from './mobile-nav.js';
import { initDeviceScreenDetector } from './device-screen-detector.js';
import { initIncomingCallOverlay } from './incoming-call-overlay.js';
import { applyQuickFind, wireQuickFind } from './quick-find.js';

const syncTools = () => import('./sync-progress-modal.js');
const byId = id => document.getElementById(id);
const home = byId('view-home');
const panel = byId('workspace');
const back = byId('global-header-inline-back');
const member = byId('member');
const badge = byId('connection');
const release = createVersionCheck(() => state.cameraCaptureInFlight, renderRelease);
let markRoute;
const watchdog = initRuntimeWatchdog(state, () => release.refresh());
let updateComms;
let active, painted, metrics, metricsPermissions, operationalSummary;
const prepared = new Map();

let showLogin;
function activeUser() {
  return state.username && savedLogin()?.username === state.username ? state.username : null;
}
function renderRelease({ live, message, busy, capturing, update }) {
  const banner = byId('release-banner');
  banner.hidden = !update;
  banner.querySelector('strong').textContent = update ? 'New version v' + live + ' is live' : '';
  byId('live-version').textContent = live ? 'v' + live : 'Unavailable';
  byId('release-message').textContent = capturing ? 'Finish camera capture before updating.' : message;
  byId('check-version').disabled = busy;
  byId('update-now').disabled = byId('reload-version').disabled = busy || capturing;
}
async function refreshFamilyViews() {
  if (shellRoute()?.public || familySession()) return;
  if (document.hidden || !navigator.onLine || !state.username || state.preview || state.syncing || cameraActive(state.cameraCaptureInFlight)) return;
  try {
    await revalidate();
  } catch (error) {
    if (!state.syncError) reportIncident('rpc');
    showSyncNote(syncMessage(error.message));
  }
}
function wireRelease() {
  const sheet = byId('release-sheet');
  buttonIcons(sheet, { '#check-version': 'refresh', '#reload-version': 'download' });
  const observer = new ResizeObserver(([entry]) => {
    document.documentElement.style.setProperty('--banner-height', entry.target.offsetHeight + 'px');
  });
  observer.observe(byId('release-banner'));
  const version = 'v' + runningVersion;
  byId('version-pill').querySelector('span').textContent = version;
  byId('running-version').textContent = version;
  byId('version-pill').onclick = () => {
    release.refresh();
    sheet.showModal();
  };
  byId('check-version').onclick = release.check;
  byId('reload-version').onclick = release.reload;
  byId('update-now').onclick = () => {
    sheet.showModal();
    release.reload();
  };
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) release.refresh();
    else if (state.username && !activeUser()) expireLogin();
    else {
      release.check();
    }
  });
}
function showSyncNote(note) {
  byId('sync-note').textContent = note;
  byId('sync-note').title = note;
}
function connectionNote() {
  if (state.syncing) return 'Syncing…';
  if (state.pending) return state.pending + ' edits pending · Run sync to retry';
  if (state.syncError) return syncMessage(state.syncError);
  const time = state.lastSync?.toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  return time ? 'Last sync · ' + time : 'Sign in to sync';
}
function shellRoute() {
  const route = resolveRoute(location.hash.replace(/^#table-mgmt(?=\?|$)/, '#table-management'), activeUser());
  return route && { ...route, title: chromeLabel(route.title) };
}
function showOperations() {
  paintFamily(familySession());
  const tables = getSnapshot();
  if (!operationalSummary || (metrics === tables && metricsPermissions === state.permissions)) return showSyncNote(connectionNote());
  metrics = tables;
  metricsPermissions = state.permissions;
  const data = operationalSummary(tables);
  try {
    if (tables) data.equipment = serviceLogs(tables).length;
  } catch (error) {
    data.issues.push(error.message);
  }
  const note = data.issues.length ? connectionNote() + ' · ' + data.issues.join(' · ') : connectionNote();
  showSyncNote(note);
  for (const label of document.querySelectorAll('#menu-links [data-photo-stats]')) {
    label.textContent = data.photos ? data.pending + ' Pending Review · ' + data.approved + ' Live' : 'Review unavailable';
  }
  const authorized = isHouseholdFinanceAuthorized(activeUser());
  paintOperations(data);
  updateTiles(home, data, Boolean(authorized && getVaultPin()));
  describeHomeTiles();
  renderVision(home.querySelector('.hero'), data.photos ?? []);
}
function renderSummary() {
  if (!activeUser() && !shellRoute()?.public) {
    if (state.username) expireLogin();
    return;
  }
  release.refresh();
  const route = shellRoute();
  if (state.workspace && !route && !panel.hidden) return renderRoute();
  if (route && state.workspace && !route.public) {
    const readonly = moduleAccess(state.username, state.workspace) === 'VIEW_ONLY';
    if (readonly !== panel.hasAttribute('data-readonly')) return renderRoute();
  }
  markRoute(route, activeUser());
  if (painted) {
    updateComms(route);
    watchdog();
  }
  if (!route) showOperations();
  renderConnection(badge);
  const account = accounts.find(item => item.username === state.username);
  const name = account?.display_name.split(' ')[0] ?? (state.preview ? 'Preview' : 'Sign in');
  const role = familySession()?.person.role ?? (account?.role === 'SUPER_ADMIN' ? 'Admin' : 'Family');
  member.querySelector('span').textContent = name;
  member.querySelector('small').textContent = role;
  member.querySelector('b').textContent = name[0];
  member.setAttribute('aria-label', name + ' · ' + role + ' account menu');
}
function wireSync() {
  showLogin = createLoginModal(byId('signin'), member, () => {
    if (state.username && !familySession()) return location.reload();
    restoreDevice();
    renderRoute();
    afterPaint(startSession);
  });
  wireCustomControls();
  byId('sync').onclick = () => {
    if (!state.username) return showLogin();
    if (cameraActive(state.cameraCaptureInFlight)) return showSyncNote('Finish camera capture first.');
    release.check();
    syncTools().then(module => module.runSync()).catch(error => showSyncNote(syncMessage(error.message)));
  };
  let frame;
  subscribe(() => {
    cancelAnimationFrame(frame);
    if (painted) frame = requestAnimationFrame(renderSummary);
  }, true);
  window.addEventListener('offline', () => {
    setOffline();
    renderSummary();
  });
  window.addEventListener('online', () => {
    const frame = home.querySelector('[data-vision]');
    metrics = undefined;
    if (frame) delete frame.dataset.source;
    renderSummary();
    refreshFamilyViews();
  });
  localStorage.removeItem('collyge.family.login.v1');
  try {
    restoreDevice();
  } catch (error) {
    state.syncError = error.message;
  }
}
function showMessage(container, route, message) {
  const card = document.createElement('section');
  card.className = 'pending';
  const heading = document.createElement('h1');
  heading.textContent = route.title;
  const body = document.createElement('p');
  body.textContent = message;
  const link = document.createElement('a');
  link.href = '#home';
  link.textContent = 'Back to Home';
  card.append(heading, body, link);
  container.replaceChildren(card);
}
function watchVault(container, signal) {
  const notify = text => {
    const status = container.querySelector('[data-note],[role=status]');
    if (status) status.textContent = text;
  };
  signal.addEventListener('vault-error', event => notify('Refresh failed: ' + event.detail), { once: true });
  let editing = false;
  container.addEventListener('input', () => { editing = true; }, { signal });
  signal.addEventListener('vault-ready', () => {
    if (editing || container.querySelector('dialog[open],form:focus-within,details[open],input[type=search]:focus')) {
      return notify('Updated records available. Refresh after editing.');
    }
    container.querySelector('[data-act=refresh]')?.click();
  }, { once: true });
}
async function mountRoute(route, signal) {
  const container = document.createElement('div');
  container.textContent = 'Opening ' + route.title + '…';
  panel.replaceChildren(container);
  try {
    const mount = (!route.mode && prepared.get(route.load)) || await loadView(route);
    if (signal.aborted) return;
    if (!mount) return showMessage(container, route, 'Ready in Next Build Batch');
    container.replaceChildren();
    const ctx = { route, signal, openKeypad, refreshRelease: () => release.refresh() };
    if (!route.public) {
      watchAccess(panel, state.username, signal);
      ctx.state = state;
      const heading = document.createElement('h1');
      heading.textContent = route.title;
      panel.prepend(heading);
    }
    if (['boston-tracker', 'personal-finance'].includes(route.id)) watchVault(container, signal);
    await mount(container, ctx);
    if (signal.aborted) return;
    if (document.activeElement === document.body) panel.focus({ preventScroll: true });
    applyQuickFind(panel, route);
    panel.dataset.mounted = route.id;
  } catch (error) {
    if (!signal.aborted) reportIncident('mount');
    if (!signal.aborted) showMessage(panel, route, 'Could not open this workspace (' + error.name + ').');
  }
}
function renderRoute() {
  window.scrollTo(0, 0);
  active?.abort();
  delete panel.dataset.mounted;
  active = new AbortController();
  const username = activeUser();
  const route = shellRoute();
  const locked = !username && !route?.public;
  document.documentElement.toggleAttribute('data-locked', locked);
  if (locked) {
    panel.replaceChildren();
    return showLogin();
  }
  state.workspace = route?.mode === 'av' ? 'av' : route?.id;
  const readonly = state.workspace && !route.public && moduleAccess(username, state.workspace) === 'VIEW_ONLY';
  panel.toggleAttribute('data-readonly', Boolean(readonly));
  if (!route && location.hash && location.hash.split('?', 1)[0] !== '#home') history.replaceState(null, '', '#home');
  for (const dialog of document.querySelectorAll('dialog[open]:not([data-incoming])')) dialog.close();
  document.title = route ? route.title + ' · ' + APP_NAME : APP_NAME;
  home.hidden = Boolean(route);
  panel.hidden = !route;
  panel.classList.toggle('cfo-dashboard', Boolean(route && !route.public));
  back.disabled = !route;
  badge.hidden = member.hidden = Boolean(route?.public);
  if (!route) panel.replaceChildren();
  renderSummary();
  if (route) return mountRoute(route, active.signal);
  watchUnread(active.signal);
}
async function registerWorker() {
  if (!('serviceWorker' in navigator)) return;
  const hadController = Boolean(navigator.serviceWorker.controller);
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (hadController) release.check();
  });
  try {
    await navigator.serviceWorker.register('./sw.js', { scope: './', updateViaCache: 'none' });
  } catch (error) {
    showSyncNote('Offline storage unavailable (' + error.name + ').');
  }
}
function drawerBack() {
  const drawer = panel.querySelector('.zone-sheet[open]');
  const takeoff = drawer?.querySelector('[data-takeoff]:not([hidden])');
  if (takeoff) {
    takeoff.hidden = true;
    drawer.querySelector('[data-build]').hidden = false;
    drawer.scrollTop = 0;
    return true;
  }
  if (drawer) drawer.close();
  return Boolean(drawer);
}
function goBack() {
  if (drawerBack()) return;
  const route = shellRoute();
  const cancelPhoto = panel.querySelector('.farm-photos [data-new]:not([hidden]) [data-cancel]');
  if (cancelPhoto) return cancelPhoto.click();
  const tabs = panel.querySelector('.cfo-tab-bar[aria-label]:not([role=radiogroup])');
  const first = tabs?.querySelector('button');
  const selected = tabs?.querySelector('button[aria-pressed=true]');
  if (!route?.plantId && first && selected && first !== selected) {
    first.click();
    first.scrollIntoView({ block: 'center', inline: 'nearest' });
    return;
  }
  if (history.state?.previousView) return history.back();
  if (route?.zoneCode || route?.plantId || route?.tagId) return location.replace('#' + route.id);
  if (route?.sku && state.username) return location.replace('#woodshop');
  location.replace('#home');
}
function wireBack() {
  back.onclick = goBack;
  const brand = document.querySelector('.bar .brand');
  const place = () => {
    const top = panel.querySelector('.zone-sheet[open] .zone-heading');
    if (top && back.parentElement !== top) top.prepend(back);
    if (!top && back.parentElement !== brand.parentElement) brand.before(back);
  };
  const observer = new MutationObserver(place);
  observer.observe(panel, { subtree: true, attributeFilter: ['open'] });
  window.addEventListener('hashchange', () => brand.before(back));
}
function wireShell() {
  initDeviceScreenDetector(({ keyboardOpen }) => document.documentElement.toggleAttribute('data-keyboard', keyboardOpen));
  document.querySelector('main').id = 'app';
  syncCard(home);
  byId('menu-links').before(byId('install'));
  back.append('Back');
  member.querySelector('svg').replaceWith(document.createElement('b'));
  member.querySelector('span').after(document.createElement('small'));
  markRoute = wireNavigation(wireQuickFind(state));
  updateComms = initIncomingCallOverlay(state);
}
function afterPaint(callback) {
  requestAnimationFrame(() => {
    if (window.scheduler) scheduler.postTask(callback, { priority: 'user-visible' });
    else setTimeout(callback, 0);
  });
}
function startSession() {
  const username = activeUser();
  if (!username || shellRoute()?.public) return;
  refreshFamilyViews();
  updateComms(shellRoute());
  watchdog();
  prepared.clear();
  for (const id of ['stockroom', 'drive-mode', 'boston-tracker', 'personal-finance', 'table-management', 'schedule']) {
    const route = resolveRoute('#' + id, username);
    if (!route) continue;
    loadView(route).then(mount => {
      if (mount && username === activeUser()) prepared.set(route.load, mount);
    }).catch(() => reportIncident('mount'));
    if (!familySession() && ['boston-tracker', 'personal-finance'].includes(id)) {
      warmPrivateView(id, username).catch(error => showSyncNote(syncMessage(error.message)));
    }
  }
}
function start() {
  const date = new Date();
  byId('today').dateTime = date.toISOString();
  byId('today').textContent = date.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
  const policy = document.createElement('meta');
  policy.name = 'referrer';
  policy.content = 'no-referrer';
  document.head.append(policy);
  wireBack();
  for (const button of document.querySelectorAll('.dismiss')) {
    button.onclick = () => button.closest('dialog').close();
  }
  wireShell();
  wireInstaller(byId('install'), byId('installer'));
  wireSync();
  wireRelease();
  window.addEventListener('hashchange', renderRoute);
  window.addEventListener('storage', event => {
    if (event.key === storageKey || event.key === null) location.reload();
  });
  window.addEventListener('cfo-sign-out', () => location.reload());
  afterPaint(() => {
    painted = true;
    startSession();
    release.check();
    registerWorker();
    syncTools().then(module => {
      operationalSummary = module.operationalSummary;
      if (activeUser() && !shellRoute()) afterPaint(renderSummary);
    }).catch(error => showSyncNote(syncMessage(error.message)));
  });
  requestAnimationFrame(renderRoute);
}

resumeFamily().catch(() => { state.syncError = 'sign_in'; }).finally(start);
