import { checkDrive } from './drive-browser-checks.mjs';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { catalogChecks, projectChecks, restoredItem, studioChecks, verifyStockUpgrade } from './stockroom-browser-checks.mjs';
import { captureFlow, verifyCapture } from './intake-browser-checks.mjs';
import { verifyInventoryServer } from './intake-api-browser.mjs';
import { checkHome, signedInHome } from './home-browser-checks.mjs';
import { checkOverview, signedInOrder } from './launcher-browser-checks.mjs';
import { checkTracker, denyTracker } from './boston-browser-checks.mjs';
import { checkFamilyView } from './family-browser-checks.mjs';
import { checkHub, checkPrivateFinance } from './hub-browser-checks.mjs';
import { checkInviteLanding } from './install-browser-checks.mjs';

import { mockAccounts, loginScreen, switchAccount, verifyAdmin, verifyFamily, verifyReadOnly } from './auth-browser-checks.mjs';
const started = performance.now();
const root = path.resolve(import.meta.dirname, '..');
const base = '/collyge-family-operations/';
const types = { html: 'text/html', js: 'text/javascript', css: 'text/css', webmanifest: 'application/manifest+json',
  json: 'application/json', svg: 'image/svg+xml', jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp', woff2: 'font/woff2' };

function serve(req, res) {
  const url = req.url.split('?')[0];
  const file = url.slice(base.length) || 'index.html';
  const type = types[path.extname(file).slice(1)];
  const allowed = /^(src\/|assets\/|index\.html$|manifest\.webmanifest$|version\.json$|sw\.js$)/;
  if (!url.startsWith(base) || !allowed.test(file) || /\.\.|\\|%/.test(file) || !type) return res.writeHead(404).end();
  fs.readFile(path.join(root, file), (error, data) => {
    if (error) return res.writeHead(404).end();
    res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-store' });
    res.end(data);
  });
}

const server = http.createServer(serve);
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'cfo-ci-'));
const binary = process.env.CHROME_PATH || (process.platform === 'win32'
  ? 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe' : 'google-chrome');
const browser = spawn(binary, ['--headless=new', '--disable-background-networking', '--disable-extensions',
  '--host-resolver-rules=MAP stockroom.test 127.0.0.1', '--proxy-bypass-list=stockroom.test',
  '--disable-sync', '--no-first-run', '--no-default-browser-check', '--disable-component-update', '--disable-gpu',
  '--remote-debugging-port=0', '--user-data-dir=' + profile, 'about:blank'], { windowsHide: true, stdio: 'ignore' });
let startupError;
browser.on('error', error => { startupError = error; });
let socket;
let serial = 0;
const commands = new Map();
const errors = [];

function send(method, params = {}) {
  return new Promise((resolve, reject) => {
    const id = ++serial;
    const timeout = setTimeout(() => {
      commands.delete(id);
      reject(Error('Chromium timed out on ' + method));
    }, 30000);
    commands.set(id, { resolve, reject, timeout });
    socket.send(JSON.stringify({ id, method, params }));
  });
}

function receive({ data }) {
  const { id, result, error, method, params } = JSON.parse(data);
  const command = commands.get(id);
  if (command) {
    commands.delete(id);
    clearTimeout(command.timeout);
    if (error) command.reject(Error(error.message));
    else command.resolve(result);
    return;
  }
  if (method === 'Runtime.exceptionThrown') errors.push(params.exceptionDetails.text);
  if (method === 'Runtime.consoleAPICalled' && params.type === 'error') errors.push('console.error');
  if (method === 'Log.entryAdded' && params.entry.level === 'error') {
    const url = URL.parse(params.entry.url);
    errors.push(params.entry.source + ' error ' + (url?.hostname ?? ''));
  }
}

async function connect() {
  const marker = path.join(profile, 'DevToolsActivePort');
  for (let n = 0; n < 150 && !fs.existsSync(marker) && !startupError; n++) await wait(100);
  if (startupError) throw startupError;
  assert(fs.existsSync(marker), 'Chromium did not start. Check CHROME_PATH.');
  const port = fs.readFileSync(marker, 'utf8').split(/\r?\n/)[0];
  const pages = await (await fetch('http://127.0.0.1:' + port + '/json/list')).json();
  socket = new WebSocket(pages.find(t => t.type === 'page').webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    socket.onopen = resolve;
    socket.onerror = reject;
  });
  socket.onmessage = receive;
  for (const domain of ['Page', 'Runtime', 'Log', 'Network']) await send(domain + '.enable');
  await send('Network.setBlockedURLs', { urls: ['*://script.google.com/*', '*://script.googleusercontent.com/*', '*://docs.google.com/*'] });
}

async function run(fn, ...args) {
  const expression = '(' + fn.toString() + ')(...' + JSON.stringify(args) + ')';
  const response = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (response.exceptionDetails) throw Error(response.exceptionDetails.exception?.description ?? 'Browser evaluation failed');
  return response.result.value;
}

async function fixture() {
  const client = await import('./src/core/cfo-data-client.js');
  const registry = await import('./src/core/module-registry.js');
  const user = 'dylan_collyge';
  const tables = client.getSnapshot();
  const ids = registry.visibleWorkspaces(user).map(route => route.id);
  if (!registry.workspaces.every(route => ids.includes(route.id))) throw Error('Missing registered workspace');
  return [...new Set([...ids, 'table-management', 'household-banking', 'docks', 'av', 'manual/' + tables.Woodshop_SKUs[0].id, 'shop'])];
}

async function openRoute(hash, denied = false) {
  const registry = await import('./src/core/module-registry.js');
  const root = document.documentElement;
  const panel = document.querySelector('#workspace');
  const target = denied ? 'home' : hash;
  const id = target === 'home' ? 'home' : registry.resolveRoute('#' + target, 'dylan_collyge')?.id;
  if (!id) throw Error('Unregistered ' + target);
  location.hash = hash;
  const ready = () => {
    if (id === 'home') return location.hash === '#home' && panel.hidden && !document.querySelector('#view-home').hidden;
    return panel.dataset.mounted === id && !panel.hidden && root.dataset.route === id;
  };
  for (let n = 0; n < 150 && !ready(); n++) await new Promise(resolve => setTimeout(resolve, 40));
  if (!ready()) throw Error('Failed to mount ' + hash + ' as ' + id + ' on ' + root.dataset.route);
  if (id === 'map-zones') {
    const tile = '.leaflet-container img.leaflet-tile';
    for (let n = 0; n < 200 && !panel.querySelector(tile); n++) await new Promise(resolve => setTimeout(resolve, 40));
    if (!panel.querySelector(tile)) throw Error('Map failed to initialize');
  }
  if (denied && panel.childElementCount) throw Error('Unauthorized banking content');
  if (id === 'household-banking' && !panel.innerText.includes('Locked')) throw Error('Expected locked banking screen');
  if (id !== 'home' && !panel.lastElementChild?.childElementCount) throw Error('Empty workspace ' + id);
}

async function measure() {
  const { watchdogSnapshot } = await import('./src/core/runtime-watchdog.js');
  await document.fonts.ready;
  await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  const pending = () => [...document.images].some(img => img.loading !== 'lazy' && !img.complete);
  for (let n = 0; n < 200 && pending(); n++) await new Promise(resolve => setTimeout(resolve, 50));
  const root = document.documentElement;
  const home = document.querySelector('#view-home');
  const broken = [...document.images].filter(img => img.complete && (img.src || img.currentSrc) && !img.naturalWidth).length;
  const cards = [...document.querySelectorAll('.drive .cfo-op-card')].map(el => el.getBoundingClientRect().height);
  const { blocking, incidents } = watchdogSnapshot();
  return {
    device: root.dataset.device, width: root.scrollWidth - root.clientWidth, height: root.scrollHeight - innerHeight,
    home: home.scrollHeight - home.clientHeight, broken, pending: pending(), cards: cards.filter(Boolean),
    blocking, events: incidents.map(i => i.fingerprint), dot: Boolean(document.querySelector('#watchdog-status')?.offsetWidth)
  };
}

async function verify(device, route) {
  const m = await run(measure);
  const label = device + ' #' + route;
  assert.deepEqual(errors, [], label + ' ' + errors.join(', '));
  assert.equal(m.device, device, label + ' device detected as ' + m.device);
  assert(m.dot && !m.blocking, label + ' watchdog ' + m.events.join(', '));
  assert(m.width <= 0, label + ' horizontal overflow ' + m.width);
  assert(!m.broken && !m.pending, label + ' broken or unfinished images');
  if (route === 'home') assert(m.home <= 1 && m.height <= 1, label + ' scroll ' + [m.home, m.height]);
  if (route === 'drive-mode') {
    assert(m.cards.length && Math.max(...m.cards) < 115, label + ' card height ' + Math.max(...m.cards));
    return Math.max(...m.cards);
  }
}

async function exercise(device, hash) {
  if (hash === 'drive-mode') await run(checkDrive);
  if (hash === 'hub') await run(checkHub);
  if (hash === 'private-finance') await run(checkPrivateFinance);
  if (['kitchen', 'wall', 'flash'].includes(hash)) await run(checkFamilyView, hash);
  if (hash === 'home') await signedInOrder(run);
  if (hash === 'stockroom') await run(checkOverview);
  if (hash === 'boston-tracker') await checkTracker(run, openRoute);
  if (hash === 'comms') {
    for (const tab of ['ptt', 'chat', 'calls']) {
      const visible = await run(id => {
        document.querySelector('.radio [data-tab=' + id + ']').click();
        const panel = document.querySelector('.radio [data-panel=' + id + ']');
        return panel.getBoundingClientRect().height > 0 && Boolean(panel.innerText.trim());
      }, tab);
      assert(visible, 'Missing comms panel ' + tab);
      await verify(device, hash + '/' + tab);
    }
  }
  if (hash === 'table-management') {
    const health = await run(() => {
      document.querySelector('.managers > .mg-tabs button:last-child').click();
      return document.querySelector('.managers [data-health]').textContent;
    });
    assert(health.includes('CFO-GAS-COMMS-V6'), 'Health probe failed ' + health);
    await verify(device, hash + '/health');
  }
}

async function checkStockroom(device) {
  await run(openRoute, 'stockroom');
  await run(studioChecks, device);
  await run(catalogChecks, device);
  const item = await run(projectChecks, device);
  await verify(device, 'stockroom/preview');
  await run(openRoute, 'home');
  await run(openRoute, 'stockroom');
  await run(restoredItem, item);
  for (const mode of ['rapid', 'single', 'receipt']) {
    await run(() => document.querySelector('.stockroom [data-page=SUPPLIES]').click());
    const name = await run(captureFlow, mode, device);
    await run(verifyCapture, mode, name);
    await verify(device, 'stockroom/' + mode);
  }
  await run(openRoute, 'home');
}

async function openDevice(device, host) {
  const url = 'http://' + host + ':' + server.address().port + base + '?device=' + device;
  await send('Storage.clearDataForOrigin', { origin: new URL(url).origin, storageTypes: 'all' });
  await send('Page.navigate', { url });
  for (let n = 0; n < 100; n++) {
    if (await run(target => location.href.startsWith(target) && !!document.querySelector('#signin[open] select'), url)) {
      return run(loginScreen, 'karen_collyge', false, false);
    }
    await wait(50);
  }
  throw Error('Device failed to load ' + host);
}

async function audit(device, width, height) {
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: device !== 'laptop' });
  await send('Emulation.setTouchEmulationEnabled', { enabled: device !== 'laptop', maxTouchPoints: 5 });
  if (device === 'phone') {
    await openDevice(device, 'stockroom.test');
    assert(await run(() => !isSecureContext && !navigator.mediaDevices && !crypto.randomUUID));
    await checkStockroom(device);
    console.log('Phone HTTP | native capture and inventory commands passed');
  }
  await checkInviteLanding(device, send, run, 'http://127.0.0.1:' + server.address().port + base);
  await openDevice(device, '127.0.0.1');
  await checkStockroom(device);
  await checkHome(device, send, run);
  await run(() => new Promise(resolve => requestAnimationFrame(() => resolve(true))));
  await verifyStockUpgrade(device, send, run, openRoute);
  await switchAccount(run, 'dylan_collyge', true);
  const routes = await run(fixture);
  let maxCard;
  for (const hash of ['home', ...routes]) {
    await run(openRoute, hash);
    const height = await verify(device, hash);
    if (hash === 'home') await run(signedInHome, device);
    if (height) maxCard = height;
    await exercise(device, hash);
  }
  await run(openRoute, 'home');
  await verifyAdmin(run, openRoute);
  await run(openRoute, 'home');
  await switchAccount(run, 'clarissa_collyge', false, true);
  await verifyAdmin(run, openRoute, true);
  await run(openRoute, 'boston-tracker');
  assert(await run(() => document.querySelector('.bt-calendar [aria-current=date]').innerText.includes('No Mom Call')));
  await run(openRoute, 'home');
  for (const user of ['jef_collyge', 'karen_collyge', 'boston_collyge']) {
    await switchAccount(run, user);
    await run(verifyFamily);
    if (user === 'jef_collyge') await verifyReadOnly(run, openRoute);
    await run(openRoute, 'personal-finance', true);
    await run(openRoute, 'private-finance', true);
    await run(openRoute, 'table-management', true);
    await denyTracker(run, openRoute);
    await run(openRoute, 'household-banking', true);
    await verify(device, 'home');
  }
  console.log(device + ' ' + width + 'x' + height + ' | ' + routes.length + ' routes + home | max card ' + maxCard + 'px');
}

async function testRecovery() {
  const { state } = await import('./src/core/state.js');
  const { watchdogSnapshot } = await import('./src/core/runtime-watchdog.js');
  const now = Date.now;
  const start = now();
  const dialog = document.createElement('dialog');
  dialog.id = 'cfo-sync-progress-modal';
  document.body.append(dialog);
  dialog.showModal();
  function advance(ms) {
    Date.now = () => start + ms;
    window.dispatchEvent(new Event('pageshow'));
  }
  try {
    state.syncing = true;
    state.cameraCaptureInFlight = true;
    advance(0);
    advance(90000);
    if (!dialog.open || !state.cameraCaptureInFlight) throw Error('Premature recovery');
    advance(90001);
    if (dialog.open || !state.syncing || !state.cameraCaptureInFlight) throw Error('Unsafe sync recovery');
    if (!watchdogSnapshot().blocking) throw Error('Unresolved sync not detected');
    state.syncing = false;
    advance(180000);
    if (!state.cameraCaptureInFlight) throw Error('Premature camera release');
    advance(180001);
    if (state.cameraCaptureInFlight || watchdogSnapshot().blocking) throw Error('Recovery failed');
  } finally {
    Date.now = now;
    dialog.remove();
  }
}

async function testFilter() {
  const { watchdogSnapshot, evaluateWatchdogReleaseGate: gate } = await import('./src/core/runtime-watchdog.js');
  const warnings = [{ kind: 'rpc', count: 2 }, { kind: 'image', resolved: true }, { kind: 'cancel' }];
  if (!gate(warnings).ok || gate([{ kind: 'rpc', count: 3 }]).ok) throw Error('RPC filter failed');
  for (const kind of ['runtime', 'rejection', 'image', 'mount', 'backend']) {
    if (gate([{ kind }]).ok) throw Error('Missed ' + kind);
  }
  const image = document.createElement('img');
  document.body.append(image);
  image.dispatchEvent(new Event('error'));
  if (watchdogSnapshot().blocking !== 1) throw Error('Broken image missed');
  image.remove();
  await new Promise(resolve => requestAnimationFrame(resolve));
  if (watchdogSnapshot().blocking) throw Error('Recovered image still blocking');
  const marker = 'redact-this-fixture';
  const fault = lineno => window.dispatchEvent(new ErrorEvent('error', { lineno, message: marker, filename: marker }));
  fault(7);
  fault(7);
  const promise = Promise.resolve();
  window.dispatchEvent(new PromiseRejectionEvent('unhandledrejection', { promise, reason: { message: marker } }));
  const snapshot = watchdogSnapshot();
  const repeat = snapshot.incidents.some(event => event.kind === 'runtime' && event.count === 2);
  if (!repeat || snapshot.blocking !== 2 || JSON.stringify(snapshot).includes(marker)) throw Error('Incident privacy or dedup failure');
  for (let line = 8; line < 93; line++) fault(line);
  if (watchdogSnapshot().incidents.length !== 80) throw Error('Unbounded incident history');
}

async function testBackend() {
  const { watchdogSnapshot, checkWatchdogHealth } = await import('./src/core/runtime-watchdog.js');
  const original = window.fetch;
  try {
    window.fetch = async () => Response.json({ ok: true, backendFingerprint: 'wrong', sheetsOk: true, driveOk: true });
    await checkWatchdogHealth();
    if (!watchdogSnapshot().blocking) throw Error('Wrong backend accepted');
    window.fetch = original;
    await checkWatchdogHealth();
    if (watchdogSnapshot().blocking) throw Error('Healthy backend did not recover');
    let release;
    window.fetch = () => new Promise(resolve => { release = resolve; });
    const before = performance.now();
    await checkWatchdogHealth();
    const result = watchdogSnapshot();
    if (result.health !== 'Timed out' || !result.ok || performance.now() - before > 1200) throw Error('Probe failed to open on timeout');
    release(Response.json({ ok: true, backendFingerprint: 'CFO-GAS-COMMS-V6', sheetsOk: true, driveOk: true }));
    await new Promise(resolve => setTimeout(resolve, 30));
    if (watchdogSnapshot().health !== 'CFO-GAS-COMMS-V6') throw Error('Late health reply lost');
  } finally {
    window.fetch = original;
  }
}

async function cleanup() {
  server.close();
  if (socket?.readyState === 1) {
    await send('Browser.close');
    socket.close();
  } else browser.kill();
  for (let n = 0; n < 40 && browser.exitCode === null && !startupError; n++) await wait(100);
  assert(path.dirname(profile) === path.resolve(os.tmpdir()) && path.basename(profile).startsWith('cfo-ci-'));
  await fs.promises.rm(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 150 });
}

try {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  await connect();
  await mockAccounts(send);
  await audit('phone', 390, 844);
  await audit('tablet', 820, 1180);
  await audit('laptop', 1280, 800);
  await run(testRecovery);
  await run(testBackend);
  await run(testFilter);
  await verifyInventoryServer(send, run);
  assert.deepEqual(errors, []);
} catch (error) {
  try {
    await cleanup();
  } catch (cleanupError) {
    throw new AggregateError([error, cleanupError], 'Browser run and profile cleanup failed');
  }
  throw error;
}
await cleanup();
console.log('Chromium critical paths passed | ' + (performance.now() - started).toFixed(1) + ' ms');
