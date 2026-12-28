import { watchAccess } from './workspace-access.js';
import { initRuntimeWatchdog, reportIncident } from '../core/runtime-watchdog.js';
import { APP_NAME } from '../core/env-config.js';
import { setOffline, state } from '../core/state.js';
import { accounts, getVaultPin, savedLogin, storageKey, isHouseholdFinanceAuthorized, moduleAccess, expireLogin } from '../core/family-auth.js';
import { plantTotals } from '../core/zone-code-registry.js';
import { serviceLogs } from '../views/ops-equipment-view.js';
import { operationalSummary, runSync } from './sync-progress-modal.js';
import { syncCard, updateTiles, wireCustomControls } from './cfo-custom-controls.js';
import { getSnapshot, restoreDevice, subscribe, syncNow } from '../core/cfo-data-client.js';
import { createLoginModal, syncMessage } from './login-modal.js';
import { loadView, resolveRoute } from '../core/module-registry.js';
import { openKeypad } from './fast-keypad.js';
import { renderVision } from '../views/property-media-hub.js';
import { wireInstaller } from './pwa-install-modal.js';
import { cameraActive, createVersionCheck, runningVersion } from '../core/version-check.js';
import { wireNavigation, describeHomeTiles } from './mobile-nav.js';
import { initDeviceScreenDetector } from './device-screen-detector.js';
import { initIncomingCallOverlay } from './incoming-call-overlay.js';
import { wireBrain } from '../views/farm-brain-assistant.js';

const byId = id => document.getElementById(id);
const home = byId('view-home');
const panel = byId('workspace');
const back = byId('global-header-inline-back');
const member = byId('member');
const badge = byId('connection');
const release = createVersionCheck(() => state.cameraCaptureInFlight, renderRelease);
const markRoute = wireNavigation();
const watchdog = initRuntimeWatchdog(state, () => release.refresh());
let updateComms;
const vault = document.createElement('a');
let active;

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

async function refreshFamilyViews(route) {
  if (route && !route.refreshOnOpen) return;
  if (document.hidden || !navigator.onLine || !state.username || state.preview || state.syncing || cameraActive(state.cameraCaptureInFlight)) return;
  try {
    await syncNow();
  } catch (error) {
    if (!state.syncError) reportIncident('rpc');
    showSyncNote(syncMessage(error.message));
  }
}

function wireRelease() {
  const sheet = byId('release-sheet');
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
      if (!shellRoute()?.public) refreshFamilyViews(null);
    }
  });
  release.check();
}

function showSyncNote(note) {
  byId('sync-note').textContent = note;
  byId('sync-note').title = note;
}

function connectionNote() {
  if (state.syncing) return 'Syncing Sheets…';
  if (state.pending) return state.pending + ' edits pending · Run sync to retry';
  if (state.syncError) return syncMessage(state.syncError);
  const time = state.lastSync?.toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  return time ? 'Last sync · ' + time : 'Sign in to sync Google Sheets';
}

function shellRoute() {
  return resolveRoute(location.hash, activeUser());
}

function showOperations() {
  const tables = getSnapshot();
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
  if (!authorized) vault.remove();
  else if (!vault.isConnected) home.querySelector('.actions').append(vault);
  updateTiles(home, data, plantTotals.all, Boolean(authorized && getVaultPin()));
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
  markRoute(route, activeUser());
  updateComms(route);
  watchdog();
  if (!route) showOperations();
  const live = state.online && !state.syncError && !state.pending && !state.syncing;
  badge.classList.toggle('live', live);
  const status = live ? 'Live' : state.pending ? 'Pending' : 'Offline';
  badge.querySelector('b').textContent = state.syncing ? 'Syncing' : status;
  badge.setAttribute('aria-label', 'Google Sheets ' + badge.querySelector('b').textContent);
  const account = accounts.find(item => item.username === state.username);
  const fallback = state.preview ? 'Preview' : 'Sign in';
  member.querySelector('span').textContent = account?.display_name ?? fallback;
  member.setAttribute('aria-label', (account?.display_name ?? fallback) + ' account menu');
}

function wireSync() {
  showLogin = createLoginModal(byId('signin'), member, () => {
    if (state.username) return location.reload();
    restoreDevice();
    renderRoute();
    if (shellRoute()) refreshFamilyViews(null);
  });
  wireCustomControls();
  byId('sync').onclick = () => {
    if (!state.username) return showLogin();
    if (cameraActive(state.cameraCaptureInFlight)) return showSyncNote('Finish camera capture first.');
    release.check();
    runSync();
  };
  let frame;
  subscribe(() => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(renderSummary);
  });
  window.addEventListener('offline', () => {
    setOffline();
    renderSummary();
  });
  window.addEventListener('online', () => {
    const frame = home.querySelector('[data-vision]');
    if (frame) delete frame.dataset.source;
    renderSummary();
    if (activeUser() && !shellRoute()?.public) refreshFamilyViews(null);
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

async function mountRoute(route, signal) {
  const container = document.createElement('div');
  container.textContent = 'Opening ' + route.title + '…';
  panel.replaceChildren(container);
  panel.focus({ preventScroll: true });
  try {
    const mount = await loadView(route);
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
    await mount(container, ctx);
    if (!signal.aborted) panel.dataset.mounted = route.id;
  } catch (error) {
    if (!signal.aborted) reportIncident('mount');
    if (!signal.aborted) showMessage(panel, route, 'Could not open this workspace (' + error.name + ').');
  }
}

function renderRoute() {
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
  markRoute(route, username);
  updateComms(route);
  watchdog();
  if (route && !route.public) showOperations();
  refreshFamilyViews(route);
  release.refresh();
  for (const dialog of document.querySelectorAll('dialog[open]:not([data-incoming])')) dialog.close();
  document.title = route ? route.title + ' · ' + APP_NAME : APP_NAME;
  home.hidden = Boolean(route);
  panel.hidden = !route;
  panel.classList.toggle('cfo-dashboard', Boolean(route && !route.public));
  back.disabled = !route;
  badge.hidden = member.hidden = Boolean(route?.public);
  panel.replaceChildren();
  window.scrollTo(0, 0);
  if (route) return mountRoute(route, active.signal);
  renderSummary();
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
  initDeviceScreenDetector();
  document.querySelector('main').id = 'app';
  syncCard(home);
  home.querySelector('.section-title').remove();
  byId('menu-links').before(byId('install'));
  const actions = home.querySelector('.actions');
  wireBrain(state, actions);
  updateComms = initIncomingCallOverlay(state);
  vault.href = '#personal-finance';
  vault.innerHTML = '🔐 <span>Vault</span>';
  vault.setAttribute('aria-label', 'Vault');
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
  byId('print').onclick = () => window.print();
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
  renderRoute();
  if (activeUser() && shellRoute() && !shellRoute().public) refreshFamilyViews(null);
  registerWorker();
}

start();
