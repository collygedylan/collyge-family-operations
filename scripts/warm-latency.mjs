// npm exec --yes --package=playwright-core@1.66.1 -- node scripts/warm-latency.mjs
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { delimiter, join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { randomBytes } from 'node:crypto';
import { createSheetsAuthClient } from '../src/services/sheets-auth-client.js';
import { blueprint } from '../src/core/seed-blueprint-data.js';
import { accounts, credentials, storageKey, moduleKey } from '../src/core/family-auth.js';
import { visibleWorkspaces } from '../src/core/module-registry.js';

function playwright() {
  const paths = process.env.PATH.split(delimiter).filter(dir => dir.endsWith('.bin'));
  const require = createRequire(import.meta.url);
  const entry = require.resolve('playwright-core', { paths: [import.meta.dirname, ...paths] });
  return require(entry).chromium;
}

const base = '/collyge-family-operations/';
const types = { js: 'text/javascript', css: 'text/css', html: 'text/html', json: 'application/json' };
const root = new URL('../', import.meta.url);
async function serve(request, response) {
  const url = new URL(request.url, 'http://localhost');
  const file = url.pathname.slice(base.length) || 'index.html';
  if (!url.pathname.startsWith(base)) return response.writeHead(404).end();
  if (file === 'manifest.webmanifest') return response.writeHead(200, { 'Content-Type': types.json }).end('{}');
  if (file.startsWith('assets/')) {
    return response.writeHead(200, { 'Content-Type': 'image/svg+xml' }).end('<svg xmlns="http://www.w3.org/2000/svg"/>');
  }
  if (!/^(src\/[\w/-]+\.(js|css)|sw\.js|version\.json|index\.html)$/.test(file)) return response.writeHead(404).end();
  const bytes = await readFile(new URL(file, root));
  response.writeHead(200, { 'Content-Type': types[file.split('.').at(-1)] }).end(bytes);
}

const user = accounts[0];
const modules = visibleWorkspaces(user.username).map(item => moduleKey(item.id));
const permissions = Object.fromEntries([...modules, 'av', 'user_role_access'].map(id => [id, 'FULL_EDIT']));
const login = credentials({ user, permissions, session_token: randomBytes(32).toString('base64url'),
  expires_at: Date.now() + 600000, must_reset_password: false });
const tables = blueprint();
const requests = [];
let slow = false;
let responses = 0;

async function intercept(route) {
  const { action, tab, username } = route.request().postDataJSON();
  if (slow) {
    requests.push([action, tab].join('/'));
    await delay(2500);
    responses++;
  }
  const payloads = {
    bootstrap: { username, tables, permissions },
    private_vault_read: { rows: [] },
    comms_poll: { serverTime: new Date().toISOString(), onlineUsers: [username], incomingSignals: [], messages: [] },
    watchdog_health: { backendFingerprint: 'CFO-GAS-COMMS-V6', sheetsOk: true, driveOk: true }
  };
  assert(Object.hasOwn(payloads, action), 'Unexpected remote operation: ' + action);
  await route.fulfill({ headers: { 'Access-Control-Allow-Origin': '*' }, json: { ok: true, ...payloads[action] } });
}

function instrument() {
  window.readyHome = new Promise(resolve => {
    function check() {
      const tile = document.querySelector('#home-modules .home-page:not([inert]) a');
      if (!tile?.offsetWidth || document.querySelector('#signin[open],html[data-locked]')) return requestAnimationFrame(check);
      const ready = performance.now();
      requestAnimationFrame(() => resolve({ ready, paint: performance.now() }));
    }
    requestAnimationFrame(check);
  });
}

async function warm(page, url) {
  await page.route('https://script.google.com/**', intercept);
  await page.addInitScript(instrument);
  await page.goto(url);
  await page.evaluate(({ key, login, tables }) => {
    localStorage.setItem(key, JSON.stringify(login));
    const prefix = 'collyge.data.v1.' + login.url + ':' + login.username;
    localStorage.setItem(prefix + ':snapshot', JSON.stringify({ tables, lastSync: new Date() }));
  }, { key: storageKey, login, tables });
  await page.waitForFunction(() => navigator.serviceWorker.controller);
  await page.reload();
  await page.waitForFunction(() => Object.keys(sessionStorage).filter(k => k.startsWith('cfo_private_v1:')).length === 9);
  await page.waitForFunction(() => document.querySelector('#connection.live'));
}

async function measureRoutes() {
  const links = document.querySelector('#menu-links');
  const drawer = document.querySelector('#workspace-menu');
  const link = links.firstElementChild;
  const brand = document.querySelector('.bar .brand');
  const routes = [
    ['stockroom', '.sr-grid [data-edit]'], ['boston-tracker', '.bt-calendar [data-act=day]'],
    ['drive-mode', '.op-list .farm-card'], ['home', '#home-modules .home-page:not([inert]) a']
  ];
  const times = {};
  const interactive = {};
  for (const [id, selector] of routes) {
    const home = id === 'home';
    if (!home) document.querySelector('#workspace-toggle').click();
    const target = home ? brand : links.querySelector('[href="#' + id + '"]');
    if (!home) await Promise.all(drawer.getAnimations().map(animation => animation.finished));
    await new Promise(resolve => requestAnimationFrame(() => setTimeout(resolve, 0)));
    if (!target.offsetWidth || target.closest('[inert]')) throw Error('Inaccessible destination ' + id);
    const start = performance.now();
    await new Promise((resolve, reject) => {
      const observer = new MutationObserver(check);
      const timer = setTimeout(() => reject(Error('Missing usable ' + id)), 1000);
      function check() {
        if (document.documentElement.dataset.route !== id || drawer.open) return;
        if (!home && document.querySelector('#workspace').dataset.mounted !== id) return;
        const control = document.querySelector(selector);
        if (!control?.offsetWidth || control.disabled) return;
        observer.disconnect();
        clearTimeout(timer);
        interactive[id] = performance.now() - start;
        requestAnimationFrame(() => setTimeout(resolve, 0));
      }
      observer.observe(document.querySelector('#workspace'), { attributes: true, attributeFilter: ['data-mounted', 'hidden'] });
      target.click();
    });
    times[id] = performance.now() - start;
    if (!brand.isConnected || !link.isConnected || !drawer.isConnected) throw Error('Shell replaced');
  }
  return { times, interactive };
}

async function checkBackground(page) {
  const unchanged = await page.evaluate(async () => {
    const client = await import('./src/core/cfo-data-client.js');
    const initial = client.getSnapshot();
    await Promise.all([client.revalidate(), client.revalidate()]);
    await client.revalidate();
    return initial === client.getSnapshot();
  });
  assert(unchanged, 'Identical remote tables replaced the local snapshot');
  await page.waitForFunction(() => document.querySelector('#connection.live'));
  assert(responses > 0);
  assert.equal(requests.filter(key => key === 'bootstrap/').length, 1);
  const reads = requests.filter(key => key.startsWith('private_vault_read/'));
  assert.equal(new Set(reads).size, reads.length, 'Duplicate vault request during navigation');
}

async function checkBatches(page) {
  await page.evaluate(() => { location.hash = '#schedule'; });
  await page.waitForSelector('[data-tab=jobs]');
  const count = await page.evaluate(() => {
    document.querySelector('[data-tab=jobs]').click();
    const first = document.querySelectorAll('.sf-cards [data-job]').length;
    const total = Number(document.querySelector('[data-completed]').textContent.split('/')[1]);
    return { first, total };
  });
  assert.equal(count.first, 40);
  assert(count.total > count.first);
  await page.waitForFunction(total => document.querySelectorAll('.sf-cards [data-job]').length === total, count.total);
}

async function checkSessionErrors() {
  const fetch = globalThis.fetch;
  const client = createSheetsAuthClient();
  client.resume(login);
  try {
    globalThis.fetch = async () => { throw new DOMException('timeout', 'TimeoutError'); };
    await assert.rejects(client.readAccess(), /offline/);
    assert.equal(client.session().session_token, login.session_token);
    globalThis.fetch = async () => Response.json({ ok: false, error: 'sharing_unsafe', code: 403 });
    await assert.rejects(client.readAccess(), /sharing_unsafe/);
    assert.equal(client.session().session_token, login.session_token);
    globalThis.fetch = async () => Response.json({ ok: false, error: 'FORBIDDEN', code: 403 });
    const read = () => client.request('private_vault_read', { tab: 'boston_time_logs' });
    await assert.rejects(read, /FORBIDDEN/);
    await assert.rejects(read, /session_expired/);
    for (const code of [401, 403]) {
      client.resume(login);
      globalThis.fetch = async () => Response.json({ ok: false, error: 'invalid_session', code });
      await assert.rejects(client.readAccess(), /invalid_session/);
      assert.throws(() => client.session(), /session_expired/);
    }
  } finally {
    globalThis.fetch = fetch;
  }
}

async function benchmark(browser, url) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.setDefaultTimeout(12000);
  await warm(page, url);
  slow = true;
  await page.reload({ waitUntil: 'commit' });
  const home = await page.evaluate(() => window.readyHome);
  const { times, interactive } = await page.evaluate(measureRoutes);
  console.log('Click to usable controls (ms)', interactive);
  console.log('Warm reload and painted routes (ms)', home, times);
  assert(home.paint < 350, 'Warm Home exceeded 350 ms');
  for (const [view, ms] of Object.entries(times)) assert(ms < 80, view + ' exceeded 80 ms');
  assert.equal(responses, 0, 'Navigation waited for a delayed response');
  assert.equal(requests.filter(key => key === 'bootstrap/').length, 1);
  assert(requests.includes('private_vault_read/boston_time_logs'));
  await checkBackground(page);
  await checkBatches(page);
  assert.deepEqual(errors, []);
}

await checkSessionErrors();
const binary = process.env.CHROME_PATH || [
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe'
].find(existsSync);
assert(binary, 'Set CHROME_PATH to a native Chromium executable.');
const server = createServer((req, res) => serve(req, res).catch(error => res.destroy(error)));
const browser = await playwright().launch({ executablePath: binary, headless: true, args: ['--disable-gpu'] });
try {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  await benchmark(browser, 'http://127.0.0.1:' + server.address().port + base + '#home');
} finally {
  await browser.close();
  server.close();
}
