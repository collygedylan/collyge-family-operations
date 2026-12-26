import { farmPhotos, photoStats } from '../core/farm-photos-catalog.js';
import { APP_NAME } from '../core/env-config.js';
import { setOffline, state, summary } from '../core/state.js';
import { accounts, getVaultPin, householdLogin, isHouseholdFinanceAuthorized } from '../core/family-auth.js';
import { schedule } from '../engine/planting-schedule-engine.js';
import { countPlants } from '../core/seed-blueprint-data.js';
import { getSnapshot, restoreDevice, resumeQueue, subscribe, syncNow } from '../core/cfo-data-client.js';
import { createLoginModal, syncMessage } from './login-modal.js';
import { loadView, resolveRoute } from '../core/module-registry.js';
import { openKeypad } from './fast-keypad.js';
import { renderVision } from '../views/property-media-hub.js';
import { wireInstaller } from './pwa-install-modal.js';
import { createVersionCheck, runningVersion } from '../core/version-check.js';
import { wireNavigation } from './mobile-nav.js';

const byId = id => document.getElementById(id);
const home = byId('view-home');
const panel = byId('workspace');
const back = byId('global-header-inline-back');
const member = byId('member');
const badge = byId('connection');
const previewPlan = document.createElement('details');
const release = createVersionCheck(() => state.cameraCaptureInFlight === true, renderRelease);
const markRoute = wireNavigation();
let active;

function activeUser() {
  if (!isHouseholdFinanceAuthorized(state.username)) return state.username;
  return householdLogin()?.username === state.username ? state.username : null;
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
  if (document.hidden || !navigator.onLine || !state.username || state.preview || state.syncing || state.cameraCaptureInFlight) return;
  try {
    await syncNow();
  } catch (error) {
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
    else {
      release.check();
      refreshFamilyViews(resolveRoute(location.hash, activeUser()));
    }
  });
  release.check();
}

function showSyncNote(note) {
  byId('sync-note').textContent = 'Live v' + runningVersion + ' · ' + note;
}

function cropTotal(rows, status) {
  const matching = rows.filter(row => String(row.status).toLowerCase() === status);
  if (matching.some(row => !Number.isFinite(row.quantity))) return '—';
  return matching.reduce((sum, row) => sum + row.quantity, 0).toLocaleString('en-US');
}

function homeMetrics() {
  const values = summary();
  const tables = getSnapshot();
  if (!tables) return values;
  const crops = tables.Crop_Blocks;
  const containers = tables.Containers_Supplies;
  const targets = containers.filter(row => Number.isFinite(row.par));
  if (crops.length && values.planted === '—') values.planted = cropTotal(crops, 'planted');
  if (crops.length && values.pickable === '—') values.pickable = cropTotal(crops, 'pickable');
  if (containers.length && values.containers === '—') {
    values.containers = targets.length + '/' + containers.length + ' set';
  }
  return values;
}

function connectionNote() {
  if (state.syncing) return 'Syncing Google Sheets…';
  if (state.preview) {
    const totals = countPlants(getSnapshot().Crop_Blocks);
    return 'Offline preview · ' + totals.production.toLocaleString('en-US') + ' production plants · '
      + totals.ornamental + ' ornamentals · ' + getSnapshot().Irrigation_Zones.length + ' irrigation zones. Edits stay here.';
  }
  if (state.pending) return state.pending + ' pending edits on this device. Sync Sheets to retry.';
  if (state.syncError) return syncMessage(state.syncError);
  const time = state.lastSync?.toLocaleString('en-US', { dateStyle: 'short', timeStyle: 'short' });
  return time ? 'Last synced ' + time + '. Dashes indicate unset values.'
    : 'Sign in to sync Sheets or open the offline preview.';
}

function planSection(title, rows, describe) {
  const section = document.createElement('details');
  const heading = document.createElement('summary');
  heading.textContent = title + ' (' + rows.length + ')';
  heading.style.cssText = 'padding:10px 0;cursor:pointer;font-weight:600';
  section.append(heading);
  const list = document.createElement('ul');
  list.style.cssText = 'padding-left:20px;line-height:1.65;color:var(--text-muted);font-size:14px';
  for (const row of rows) {
    const item = document.createElement('li');
    item.textContent = describe(row);
    list.append(item);
  }
  section.append(list);
  return section;
}

function showPlan() {
  if (!previewPlan.open || !state.preview) return;
  const tables = getSnapshot();
  const content = document.createElement('div');
  content.append(
    planSection('Areas', tables.Zones, row => row.id + ' · ' + row.description),
    planSection('Crop blocks', tables.Crop_Blocks, row =>
      [row.zone_id, row.quantity, row.crop, row.variety].join(' · ')),
    planSection('Irrigation', tables.Irrigation_Zones, row => row.name + ' · ' + row.schedule),
    planSection('2027–2031 schedule', schedule(tables), job => [job.year, job.badge, job.title].join(' · ')),
    planSection('Container and supply targets', tables.Containers_Supplies, row => row.name),
    planSection('Wood Shop', tables.Woodshop_SKUs, row => row.id + ' · ' + row.name)
  );
  previewPlan.replaceChildren(previewPlan.firstElementChild, content);
}

function wirePreview() {
  const summary = document.createElement('summary');
  summary.textContent = 'Explore the Westville blueprint';
  summary.style.cssText = 'font-weight:650;cursor:pointer;color:#ff9191';
  previewPlan.style.cssText = 'margin:-8px 0 24px;padding:16px;background:var(--bg-carbon);border-radius:14px';
  previewPlan.append(summary);
  previewPlan.ontoggle = showPlan;
  byId('sync-note').after(previewPlan);
}

function showPhotoStatus() {
  const hero = home.querySelector('.hero');
  let photos = [];
  try {
    photos = farmPhotos(getSnapshot());
  } catch (error) {
    byId('sync-note').textContent += ' Photo review unavailable. ' + error.message;
  }
  const { pending, approved } = photoStats(photos);
  for (const label of document.querySelectorAll('[data-photo-stats]')) {
    label.textContent = photos.length ? pending + ' Pending Review · ' + approved + ' Live' : 'Review unavailable';
  }
  renderVision(hero, photos);
}

function renderSummary() {
  release.refresh();
  previewPlan.hidden = !state.preview;
  if (!state.preview) previewPlan.open = false;
  for (const [id, value] of Object.entries(homeMetrics())) byId(id).textContent = value;
  showSyncNote(connectionNote());
  showPhotoStatus();
  badge.classList.toggle('live', state.online);
  const status = state.online ? 'Live' : 'Offline';
  badge.querySelector('b').textContent = state.syncing ? 'Syncing' : status;
  badge.setAttribute('aria-label', 'Google Sheets ' + badge.querySelector('b').textContent);
  const account = accounts.find(item => item.username === state.username);
  const fallback = state.preview ? 'Preview' : 'Sign in';
  member.querySelector('span').textContent = account?.display_name.split(' ')[0] ?? fallback;
  member.disabled = state.syncing;
  byId('sync').disabled = state.syncing;
}

function wireSync() {
  wirePreview();
  const showLogin = createLoginModal(byId('signin'), renderRoute);
  member.onclick = showLogin;
  byId('sync').onclick = async () => {
    release.check();
    if (!state.username) return showLogin();
    try {
      await syncNow();
    } catch (error) {
      showSyncNote(syncMessage(error.message));
    }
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
    if (frame) delete frame.dataset.sources;
    renderSummary();
    resumeQueue();
  });
  try {
    restoreDevice();
    if (!resolveRoute(location.hash)?.public) resumeQueue();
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
      ctx.state = state;
      const heading = document.createElement('h1');
      heading.textContent = route.title;
      panel.prepend(heading);
    }
    await mount(container, ctx);
  } catch (error) {
    if (!signal.aborted) showMessage(panel, route, 'Could not open this workspace (' + error.name + ').');
  }
}

function renderRoute() {
  active?.abort();
  active = new AbortController();
  const username = activeUser();
  const route = resolveRoute(location.hash, username);
  if (!route && location.hash === '#household-banking') history.replaceState(null, '', '#home');
  markRoute(route, username);
  if (route) showPhotoStatus();
  refreshFamilyViews(route);
  release.refresh();
  for (const dialog of document.querySelectorAll('dialog[open]')) dialog.close();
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
    if (hadController && !state.cameraCaptureInFlight) location.reload();
  });
  try {
    await navigator.serviceWorker.register('./sw.js', { scope: './', updateViaCache: 'none' });
  } catch (error) {
    showSyncNote('Offline storage unavailable (' + error.name + ').');
  }
}

function wirePool() {
  const link = document.createElement('a');
  link.href = '#map-zones/27.PH-POOL';
  link.className = 'pool-shortcut';
  link.textContent = '27.PH-POOL · Explore the terrace ↗';
  const photos = document.createElement('a');
  photos.href = '#farm-photos';
  photos.className = 'pool-shortcut';
  photos.style.marginLeft = '14px';
  photos.textContent = '📸 Farm Photos';
  home.querySelector('.hero').append(link, photos);
}

function start() {
  const date = new Date();
  byId('today').dateTime = date.toISOString();
  byId('today').textContent = date.toLocaleDateString('en-US', { dateStyle: 'full' });
  back.onclick = () => location.replace('#home');
  byId('print').onclick = () => window.print();
  for (const button of document.querySelectorAll('.dismiss')) {
    button.onclick = () => button.closest('dialog').close();
  }
  wirePool();
  wireInstaller(byId('install'), byId('installer'));
  wireSync();
  wireRelease();
  window.addEventListener('hashchange', renderRoute);
  window.addEventListener('storage', () => {
    if (!isHouseholdFinanceAuthorized(state.username)) return;
    if (!activeUser() || (location.hash === '#household-banking' && !getVaultPin())) renderRoute();
  });
  renderRoute();
  registerWorker();
}

start();
