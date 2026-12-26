import assert from 'node:assert/strict';
import { nextVersion } from './bump-version.mjs';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const started = performance.now();
export const root = path.resolve(import.meta.dirname, '..');
const functions = new Set(['ArrowFunctionExpression', 'FunctionExpression', 'FunctionDeclaration']);
const controls = new Set([
  'IfStatement', 'ForStatement', 'ForOfStatement', 'ForInStatement',
  'WhileStatement', 'DoWhileStatement', 'SwitchStatement', 'TryStatement',
  'ConditionalExpression', 'WithStatement'
]);
const exclusions = [
  'supa' + 'base', 'kzrnyjsosr' + 'yejjejliii', 'ozuligoikp' + 'yzgnmeccrw',
  'agmetric' + 'app.com', 'bloomscapes' + '.app', 'green' + 'leaf', 'gn' + 'c_', 'p' + 'h_'
];

// Node embeds Acorn but does not expose a public AST API. Fail closed on incompatible builds.
function bundledParser() {
  const code = process.binding('natives')['internal/deps/acorn/acorn/dist/acorn'];
  if (!code) throw new Error('Node with bundled Acorn required');
  const api = {};
  vm.runInNewContext(code, { exports: api, module: { exports: api } });
  if (typeof api.parse !== 'function') throw new Error('Bundled parser unavailable');
  return api;
}

const parser = bundledParser();

export function parse(source, file) {
  try {
    return parser.parse(source, { sourceType: 'module', ecmaVersion: 'latest', locations: true });
  } catch (error) {
    throw new Error(file + ': ' + error.message, { cause: error });
  }
}

export function filesUnder(dir) {
  const folder = path.join(root, dir);
  return fs.readdirSync(folder, { withFileTypes: true, recursive: true })
    .filter(entry => entry.isFile())
    .map(entry => path.relative(root, path.join(entry.parentPath, entry.name)).split(path.sep).join('/'));
}

export function read(file) {
  return fs.readFileSync(path.join(root, file), 'utf8');
}

function lines(source) {
  return source ? source.replace(/\r?\n$/, '').split(/\r\n?|\n/).length : 0;
}

function inspectText(source, file) {
  if (lines(source) >= 400) throw new Error(file + ': file must be under 400 lines');
  const lowered = source.toLowerCase();
  for (const token of exclusions) {
    const index = lowered.indexOf(token);
    if (index !== -1) {
      const line = source.slice(0, index).split('\n').length;
      throw new Error(file + ':' + line + ' forbidden project reference');
    }
  }
}

function childNodes(node) {
  const result = [];
  for (const value of Object.values(node)) {
    if (value?.type) result.push(value);
    if (Array.isArray(value)) result.push(...value.filter(item => item?.type));
  }
  return result;
}

function visit(node, file, depth, parent) {
  const at = file + ':' + node.loc.start.line;
  const chained = node.type === 'IfStatement' && parent?.alternate === node;
  const callback = functions.has(node.type) && parent?.arguments?.includes(node);
  if (functions.has(node.type)) {
    const span = node.loc.end.line - node.loc.start.line + 1;
    if (span >= 60) throw new Error(at + ' function must be under 60 lines');
  }
  const increases = callback || (controls.has(node.type) && !chained);
  const current = depth + Number(increases);
  if (current > 3) throw new Error(at + ' nesting exceeds three levels');
  for (const child of childNodes(node)) visit(child, file, current, node);
}

function inspect(source, file) {
  inspectText(source, file);
  if (/\.[cm]?js$/.test(file)) visit(parse(source, file), file, 0);
}

function expectRejection(source, reason) {
  try {
    inspect(source, 'fixture.js');
  } catch (error) {
    if (error.message.includes(reason)) return;
    throw error;
  }
  throw new Error('Guard accepted unsafe fixture for ' + reason);
}

function testLimits() {
  const body = count => 'function f() {\n' + '\n'.repeat(count - 2) + '}';
  const nested = 'items.forEach(x => { if (x) { for (const y of x) { BODY } } });';
  expectRejection(body(60), 'function must');
  expectRejection('\n'.repeat(400), 'file must');
  expectRejection(nested.replace('BODY', 'if (y) use(y);'), 'nesting');
  expectRejection('const bad = ;', 'Unexpected token');
  for (const token of exclusions) expectRejection('// ' + token.toUpperCase(), 'forbidden');
  inspect(body(59), 'boundary.js');
  inspect('\n'.repeat(399), 'boundary.js');
  inspect(nested.replace('BODY', 'use(y);'), 'boundary.js');
  inspect('const str = "if (a) { while (b) {"; // }', 'literal.js');
}

export function checkLoader(route, name) {
  const body = parse('(' + route.load.toString() + ')', route.id).body[0].expression.body;
  assert(body.type === 'ImportExpression' && body.source.value === '../views/' + name + '-view.js', route.id + ' import mismatch');
}
function hasMount(ast) {
  const bindings = new Map();
  let local;
  for (const node of ast.body) {
    const declaration = node.type === 'ExportNamedDeclaration' ? node.declaration : node;
    if (declaration?.type === 'FunctionDeclaration') bindings.set(declaration.id?.name, declaration);
    for (const item of declaration?.declarations ?? []) bindings.set(item.id.name, item.init);
    if (node.type !== 'ExportNamedDeclaration' || node.source) continue;
    if ([declaration, ...(declaration?.declarations ?? [])].some(item => item?.id?.name === 'mountView')) local = 'mountView';
    local = node.specifiers.find(item => item.exported.name === 'mountView')?.local.name ?? local;
  }
  const fn = bindings.get(local);
  const callable = ['FunctionDeclaration', 'ArrowFunctionExpression', 'FunctionExpression'].includes(fn?.type);
  return Boolean(local && callable && !fn.generator && fn.params.length === 2);
}
export function checkViews() {
  const modules = filesUnder('src').filter(file => /\.[cm]?js$/.test(file));
  const parsed = modules.map(file => [file, parse(read(file), file)]);
  for (const [file, ast] of parsed.filter(([path]) => path.startsWith('src/views/'))) assert(hasMount(ast), file + ' missing mountView');
  const valid = ['export async function mountView(container, ctx) {}', 'export const mountView = (el, ctx) => el.append(ctx.title)',
    'function show(el, ctx) {} export {show as mountView}'];
  const invalid = ['// export function mountView(el, ctx) {}', 'export default function mountView(el, ctx) {}',
    'export const mountView = 42', 'export function mountView(container) {}', 'function mountView(el, ctx) {} export const other = true'];
  for (const src of [...valid, ...invalid]) assert.equal(hasMount(parse(src, 'fixture')), valid.includes(src), src);
  return modules.length;
}

export function checkMarkup(workspaces) {
  const html = read('index.html');
  const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map(match => match[1]);
  assert.equal(new Set(ids).size, ids.length, 'Duplicate shell id');
  for (const [, id] of html.matchAll(/<use href="#([^"]+)"/g)) assert(ids.includes(id), 'Unknown icon ' + id);
  for (const { icon } of workspaces) assert(ids.includes(icon), 'Missing workspace icon ' + icon);
  const manifest = JSON.parse(read('manifest.webmanifest'));
  assert(manifest.scope === './' && manifest.start_url === './', 'Non-relative install scope');
  for (const size of [192, 512]) {
    const icon = manifest.icons.find(entry => entry.sizes === size + 'x' + size);
    const data = Buffer.from(icon.src.split(',')[1], 'base64');
    assert(data.readUInt32BE(16) === size && data.readUInt32BE(20) === size, 'Incorrect icon size');
  }
}

async function checkActivation(handlers, { self, caches }, current) {
  const old = 'collyge-family-operations-1.0.0';
  const actions = [];
  self.skipWaiting = () => actions.push('skip');
  self.clients = { claim: () => actions.push('claim') };
  caches.keys = async () => [old, current, 'unrelated'];
  caches.delete = async key => actions.push(key);
  let pending;
  const event = { waitUntil(promise) { pending = promise; } };
  handlers.install(event);
  await pending;
  handlers.activate(event);
  await pending;
  assert.deepEqual(actions, ['skip', old, 'claim']);
}

export async function checkWorker() {
  const handlers = {};
  const scope = 'https://example.invalid/collyge-family-operations/';
  const self = { registration: { scope }, addEventListener: (key, handler) => { handlers[key] = handler; } };
  const saved = new Map();
  const cacheName = 'collyge-family-operations-cfo-v' + JSON.parse(read('version.json')).version;
  const caches = {
    open: async name => {
      assert.equal(name, cacheName);
      return {
        put: (key, value) => saved.set(key, value),
        addAll: files => files.forEach(file => saved.set(file.url, new Response('cached')))
      };
    },
    match: async key => saved.get(key)?.clone()
  };
  const context = { self, caches, URL, Request, Response, Headers, setTimeout, clearTimeout, fetch: async () => new Response('fresh') };
  vm.runInNewContext(read('sw.js'), context, { filename: 'sw.js' });
  await checkActivation(handlers, context, cacheName);
  assert(saved.has(scope + 'src/ui/workspace-components.css'));
  const request = (url, method = 'GET') => {
    let response;
    const respondWith = value => { response = value; };
    handlers.fetch({ request: { method, url }, respondWith, waitUntil(promise) { assert(promise); } });
    return response;
  };
  assert(!request(scope, 'POST') && !request(scope + 'private') && !request('https://example.invalid/src/private.js'));
  const paths = ['index.html', 'src/views/map.js', 'src/ui/workspace-components.css', 'version.json'];
  for (const path of paths) {
    saved.set(scope + path, new Response('stale'));
    assert.equal(await (await request(scope + path + '?t=1')).text(), 'fresh');
  }
  context.fetch = async () => { throw Error('offline'); };
  for (const path of paths) assert.equal(await (await request(scope + path)).text(), 'fresh');
  assert.equal((await request(scope + 'version.json?t=2')).headers.get('X-CFO-Offline'), '1');
  context.fetch = () => new Promise(() => {});
  context.setTimeout = (finish, delay) => {
    assert(delay > 0 && delay <= 1200, 'Invalid network deadline');
    finish();
  };
  assert.equal(await (await request(scope)).text(), 'fresh');
}

function readStamp(source, name) {
  const declarations = parse(source, name).body.map(node => node.declaration ?? node);
  const bindings = declarations.filter(node => node.kind === 'const').flatMap(node => node.declarations);
  return bindings.find(binding => binding.id.name === name)?.init?.value;
}

function verifyStamps(version, worker, client) {
  assert.equal(typeof version, 'string');
  assert.match(version, /^\d{2}\.\d{2}\.\d{2}\.\d{2}$/, 'Expected MM.DD.YY.xx');
  assert.equal(readStamp(worker, 'CACHE_VERSION'), 'cfo-v' + version, 'Worker cache mismatch');
  assert.equal(readStamp(client, 'runningVersion'), version, 'Running version mismatch');
}

function testRelease() {
  const worker = "const CACHE_VERSION = 'cfo-v12.26.26.01';";
  const client = "export const runningVersion = '12.26.26.01';";
  verifyStamps('12.26.26.01', worker, client);
  assert.throws(() => verifyStamps('1.2.3', worker, client), /Expected MM/);
  assert.throws(() => verifyStamps('12.26.26.1', worker, client), /Expected MM/);
  assert.throws(() => verifyStamps('12.26.26.02', worker, client), /Worker cache/);
  assert.throws(() => verifyStamps('12.26.26.01', '// ' + worker, client), /Worker cache/);
  assert.throws(() => verifyStamps('12.26.26.01', worker, client.replace('01', '02')), /Running version/);
  const midnight = new Date('2026-12-27T06:00:00Z');
  assert.equal(nextVersion('1.0.0', new Date(+midnight - 1)), '12.26.26.01');
  assert.equal(nextVersion('12.26.26.09', new Date(+midnight - 1)), '12.26.26.10');
  assert.equal(nextVersion('12.26.26.09', midnight), '12.27.26.01');
  assert.equal(nextVersion('06.30.26.02', new Date('2026-07-01T05:00:00Z')), '07.01.26.01');
  assert.throws(() => nextVersion('12.27.26.99', midnight), /limit/);
}

export function checkRelease() {
  const marker = path.join(root, '.nojekyll');
  if (!fs.statSync(marker).isFile()) throw new Error('Expected .nojekyll');
  const { version, builtAt, channel } = JSON.parse(read('version.json'));
  const worker = read('sw.js');
  verifyStamps(version, worker, read('src/core/version-check.js'));
  assert.equal(channel, 'production');
  assert.equal(new Date(builtAt).toISOString(), builtAt);
  const shell = read('src/ui/app-shell.js');
  for (const file of ['version-check.js', 'mobile-nav.js']) {
    assert(shell.includes(file) && worker.includes(file), 'Missing shell dependency ' + file);
  }
  const styles = './src/ui/workspace-components.css';
  assert(read('index.html').includes(styles) && worker.includes(styles), 'Missing workspace styles');
  return version;
}

function runLock() {
  testLimits();
  testRelease();
  checkRelease();
  const files = [...filesUnder('src'), ...filesUnder('scripts'),
    'index.html', 'package.json', 'version.json', 'manifest.webmanifest', 'sw.js'];
  for (const file of files) inspect(read(file), file);
  const elapsed = performance.now() - started;
  if (elapsed >= 2000) throw new Error('AST lock exceeded 2 seconds');
  console.log('AST lock passed | ' + files.length + ' files | ' + elapsed.toFixed(1) + ' ms');
}

if (import.meta.main) runLock();
