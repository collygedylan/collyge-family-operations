import { familySession } from '../services/family-session.js';
import { commsEvents, watchdogHealth } from '../services/family-comms-client.js';
import { cameraActive } from './version-check.js';
import { workspaces } from './module-registry.js';

const routes = new Set(['home', 'table-management', 'manual', 'shop', ...workspaces.map(route => route.id)]);
const categories = new Set(['runtime', 'rejection', 'mount', 'image', 'rpc', 'sync', 'camera', 'cancel', 'backend']);
const history = new Map();
const changes = new EventTarget();
const expected = 'CFO-GAS-COMMS-V6';
let health = 'Not checked';
let probe;
let pending;
let signedIn;
let generation = 0;
let checkAllowed = false;
let failures = 0;
let retryAfter = 0;

export function observeHealth(listener, signal) {
  changes.addEventListener('change', listener, { signal });
}

function notify() {
  changes.dispatchEvent(new Event('change'));
}

export function evaluateWatchdogReleaseGate(incidents = [...history.values()]) {
  const blocking = incidents.filter(item => !item.resolved && (
    ['runtime', 'rejection', 'mount', 'backend', 'image', 'sync'].includes(item.kind)
    || (item.kind === 'rpc' && item.count >= 3)
  ));
  const warning = incidents.some(item => !item.resolved && item.kind !== 'cancel')
    || ['Timed out', 'Unavailable', 'Offline'].includes(health);
  const color = blocking.length ? '🔴' : warning ? '🟡' : '🟢';
  return { ok: !blocking.length, blocking: blocking.length, color };
}

export function watchdogSnapshot() {
  const incidents = Array.from(history.values(), entry => ({ ...entry })).reverse();
  const canCheck = checkAllowed && !pending && !probe && Date.now() >= retryAfter;
  return { ...evaluateWatchdogReleaseGate(incidents), incidents, health, canCheck };
}

// Only fixed categories, public route IDs and numeric positions enter telemetry.
export function reportIncident(kind, line = 0, column = 0, resolved = false) {
  if (!categories.has(kind)) return;
  const current = document.documentElement.dataset.route;
  const route = routes.has(current) ? current : 'app';
  const position = [line, column].map(n => Number.isSafeInteger(n) && n >= 0 && n < 100000 ? n : 0);
  const fingerprint = [kind, route, ...position].join('/');
  const previous = history.get(fingerprint);
  const count = previous && !previous.resolved ? previous.count + 1 : 1;
  history.delete(fingerprint);
  history.set(fingerprint, { kind, route, fingerprint, count, at: Date.now(), resolved: resolved === true });
  if (history.size > 80) history.delete(history.keys().next().value);
  notify();
}

function resolveKind(kind) {
  for (const entry of history.values()) {
    if (entry.kind === kind) entry.resolved = true;
  }
}

function checkImages() {
  const broken = Array.from(document.images).some(img => (img.src || img.currentSrc) && img.complete && !img.naturalWidth);
  if (broken) return;
  resolveKind('image');
  notify();
}

function capture(event) {
  const image = event.target;
  if (image instanceof HTMLImageElement) {
    if (!image.isConnected) return;
    reportIncident('image');
    requestAnimationFrame(checkImages);
    return;
  }
  if (event.target !== window) return;
  const canceled = event.error instanceof DOMException && event.error.name === 'AbortError';
  reportIncident(canceled ? 'cancel' : 'runtime', event.lineno, event.colno, canceled);
}

function reject(event) {
  const canceled = event.reason instanceof DOMException && event.reason.name === 'AbortError';
  reportIncident(canceled ? 'cancel' : 'rejection', 0, 0, canceled);
}

function applyHealth(reply) {
  if (reply === 'Timed out' || reply === 'Unavailable') {
    health = reply;
    failures++;
    retryAfter = Date.now() + Math.min(60000, 2000 * 2 ** Math.min(failures, 5));
    reportIncident('rpc');
    return;
  }
  const valid = reply?.ok === true && reply.backendFingerprint === expected && reply.sheetsOk === true && reply.driveOk === true;
  health = valid ? expected : 'Fingerprint or service mismatch';
  if (!valid) return reportIncident('backend');
  failures = 0;
  retryAfter = 0;
  resolveKind('backend');
  resolveKind('rpc');
}

async function probeBackend(sessionId) {
  let timer;
  health = 'Checking…';
  const deadline = new Promise(resolve => {
    timer = setTimeout(() => resolve('Timed out'), 1150);
  });
  const request = Promise.resolve().then(() => watchdogHealth()).catch(() => 'Unavailable');
  pending = request.then(reply => {
    // Slow Apps Script replies can still confirm recovery after the UI deadline.
    if (generation === sessionId && health === 'Timed out' && reply !== 'Unavailable') applyHealth(reply);
    return reply;
  }).finally(() => {
    pending = null;
    notify();
  });
  try {
    const reply = await Promise.race([pending, deadline]);
    if (generation === sessionId && navigator.onLine) applyHealth(reply);
  } finally {
    clearTimeout(timer);
    probe = null;
    notify();
  }
}

export function checkWatchdogHealth() {
  if (!watchdogSnapshot().canCheck) return probe;
  probe = probeBackend(generation);
  notify();
  return probe;
}

function session(state) {
  const actor = state.preview ? null : state.username;
  const online = navigator.onLine;
  const changed = actor !== signedIn;
  if (changed) {
    if (signedIn) history.clear();
    generation++;
    signedIn = actor;
    health = 'Not checked';
    failures = 0;
    retryAfter = 0;
  }
  const previous = health;
  const allowed = checkAllowed;
  const family = familySession(actor);
  checkAllowed = Boolean(actor && !family && online && !document.hidden);
  if (family && online) health = state.online ? 'Family records synced' : 'Waiting for family sync';
  if (!online && health !== 'Offline') {
    generation++;
    health = 'Offline';
  }
  if (online && health === 'Offline') health = 'Not checked';
  if (checkAllowed && health === 'Not checked') checkWatchdogHealth();
  if (changed || allowed !== checkAllowed || previous !== health) notify();
}

function recover(state, timers, refresh) {
  const now = Date.now();
  const dialog = document.getElementById('cfo-sync-progress-modal');
  const visible = dialog?.open;
  timers.sync = state.syncing || visible ? timers.sync ?? now : null;
  timers.camera = cameraActive(state.cameraCaptureInFlight) ? timers.camera ?? now : null;
  if (timers.camera !== null && now - timers.camera > 180000) {
    state.cameraCaptureInFlight = false;
    globalThis.__CFO_CAMERA_ACTIVE__ = false;
    timers.camera = null;
    reportIncident('camera', 0, 0, true);
    refresh();
  }
  if (timers.sync === null && timers.stalled) {
    timers.stalled = false;
    resolveKind('sync');
    notify();
  }
  if (timers.sync === null || now - timers.sync <= 90000 || timers.stalled) return;
  timers.stalled = true;
  // Release the modal only. The transport still owns the in-flight write and queue.
  if (visible) dialog.close();
  reportIncident('sync', 0, 0, !state.syncing);
}

function monitor(state, refresh) {
  const timers = {};
  let timer;
  let stopped = false;
  let priorError = false;
  let priorSync;
  const check = () => {
    session(state);
    if (state.syncError && !priorError && navigator.onLine) reportIncident('rpc');
    priorError = Boolean(state.syncError);
    if (!priorError && state.lastSync !== priorSync) {
      priorSync = state.lastSync;
      resolveKind('rpc');
      notify();
    }
    recover(state, timers, refresh);
  };
  function tick() {
    clearTimeout(timer);
    if (stopped) return;
    check();
    if (document.hidden) return;
    if (retryAfter && Date.now() >= retryAfter) {
      retryAfter = 0;
      notify();
    }
    timer = setTimeout(tick, 1000);
  }
  window.addEventListener('pagehide', () => {
    stopped = true;
    clearTimeout(timer);
  });
  window.addEventListener('pageshow', () => {
    stopped = false;
    tick();
  });
  document.addEventListener('visibilitychange', tick);
  return check;
}

export function initRuntimeWatchdog(state, refresh) {
  const dot = document.createElement('i');
  dot.id = 'watchdog-status';
  dot.setAttribute('role', 'img');
  dot.style.cssText = 'position:absolute;right:-2px;top:-3px;font:normal 9px/1 sans-serif';
  const pill = document.getElementById('version-pill');
  pill.style.position = 'relative';
  pill.append(dot);
  const paint = () => {
    const { color, blocking, health } = watchdogSnapshot();
    dot.textContent = color;
    dot.setAttribute('aria-label', 'Watchdog · ' + blocking + ' blocking · ' + health);
    dot.title = dot.getAttribute('aria-label');
  };
  observeHealth(paint);
  paint();
  window.addEventListener('error', capture, true);
  window.addEventListener('unhandledrejection', reject);
  window.addEventListener('load', event => {
    if (event.target instanceof HTMLImageElement && history.size) checkImages();
  }, true);
  window.addEventListener('hashchange', () => requestAnimationFrame(checkImages));
  commsEvents.addEventListener('error', () => reportIncident('rpc'));
  return monitor(state, refresh);
}
