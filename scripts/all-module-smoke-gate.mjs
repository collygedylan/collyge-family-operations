import vm from 'node:vm';
import { filesUnder, parse, read } from './fast-regression-lock.mjs';
import { loadView, resolveRoute, workspaces } from '../src/core/module-registry.js';
import { bindKeys, nextValue } from '../src/ui/fast-keypad.js';

const started = performance.now();
const contracts = [
  ['map-zones', 'map-zones', 'Map, Zones & Irrigation'],
  ['schedule', 'schedule', '5-Yr Planting & Field Schedule'],
  ['inventory', 'inventory-containers', 'Picking & Container Par'],
  ['woodshop', 'woodshop', 'Wood Shop & QR Manuals'],
  ['labor', 'labor', 'Family Labor Tracker'],
  ['finance', 'finance-tax', 'Cash Guard & Tax Vault'],
  ['storefront', 'storefront', 'Online Store & Shipping']
];

function assert(valid, message) {
  if (!valid) throw new Error(message);
}

function checkLoader(route, name) {
  const expression = parse('(' + route.load.toString() + ')', route.id).body[0].expression;
  const body = expression.body;
  const expected = '../views/' + name + '-view.js';
  assert(body.type === 'ImportExpression' && body.source.value === expected, route.id + ' import mismatch');
}

function checkRegistry() {
  assert(workspaces.length === contracts.length, 'Expected seven workspaces');
  for (const [index, [id, file, title]] of contracts.entries()) {
    const route = workspaces[index];
    assert(route.id === id && route.title === title, 'Invalid workspace ' + id);
    assert(resolveRoute('#' + id) === route && !route.public, 'Routing error for ' + id);
    checkLoader(route, file);
  }
  const manual = resolveRoute('#manual/A-01');
  const shop = resolveRoute('#shop');
  assert(manual?.public && manual.sku === 'A-01' && shop?.public, 'Invalid public routes');
  checkLoader(manual, 'manual-reader');
  checkLoader(shop, 'storefront');
  assert(!resolveRoute('#manual/../private') && !resolveRoute('#home'), 'Unexpected route');
}

function recordFunctions(bindings, declaration) {
  if (declaration?.type === 'FunctionDeclaration') bindings.set(declaration.id?.name, declaration);
  if (declaration?.type !== 'VariableDeclaration') return;
  for (const item of declaration.declarations) {
    if (['ArrowFunctionExpression', 'FunctionExpression'].includes(item.init?.type)) {
      bindings.set(item.id.name, item.init);
    }
  }
}

function hasMount(ast) {
  const bindings = new Map();
  let local;
  for (const node of ast.body) {
    const named = node.type === 'ExportNamedDeclaration';
    const declaration = named ? node.declaration : node;
    recordFunctions(bindings, declaration);
    if (!named || node.source) continue;
    if (declaration?.id?.name === 'mountView') local = 'mountView';
    if (declaration?.declarations?.some(item => item.id.name === 'mountView')) local = 'mountView';
    const exported = node.specifiers.find(item => item.exported.name === 'mountView');
    if (exported) local = exported.local.name;
  }
  const fn = bindings.get(local);
  return Boolean(local && fn && !fn.generator && fn.params.length === 2);
}

function checkViews() {
  const modules = filesUnder('src').filter(file => /\.[cm]?js$/.test(file));
  for (const file of modules) {
    const ast = parse(read(file), file);
    if (file.startsWith('src/views/')) assert(hasMount(ast), file + ' must export mountView(container, ctx)');
  }
  return modules.length;
}

function checkExamples() {
  const valid = [
    'export async function mountView(container, ctx) {}',
    'export const mountView = (el, ctx) => el.append(ctx.title)',
    'function show(el, ctx) {} export {show as mountView}'
  ];
  const invalid = [
    '// export function mountView(el, ctx) {}',
    'export default function mountView(el, ctx) {}',
    'export const mountView = 42',
    'export function mountView(container) {}',
    'function mountView(el, ctx) {} export const other = true'
  ];
  for (const source of valid) assert(hasMount(parse(source, 'valid')), 'Rejected valid view');
  for (const source of invalid) assert(!hasMount(parse(source, 'invalid')), 'Accepted invalid view');
}

function checkKeypad() {
  assert(nextValue('1.2', '.') === '1.2', 'Duplicate decimal');
  assert(nextValue('123', '⌫') === '12', 'Backspace failed');
  assert(nextValue('', '.') === '0.', 'Leading decimal failed');
  const grid = new EventTarget();
  const output = { value: '' };
  bindKeys(grid, output);
  const down = Object.assign(new Event('pointerdown'), { isPrimary: true, button: 0 });
  const start = performance.now();
  for (let i = 0; i < 10000; i++) {
    grid.textContent = i % 2 ? '⌫' : '8';
    grid.dispatchEvent(down);
    assert(output.value === (i % 2 ? '' : '8'), 'Incorrect keypad input');
  }
  const average = (performance.now() - start) / 10000;
  assert(average < 8, 'Slow keypad input');
  return average.toFixed(5);
}

async function checkShell() {
  const html = read('index.html');
  const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map(match => match[1]);
  const targets = new Set(ids);
  assert(targets.size === ids.length, 'Duplicate shell id');
  for (const [, id] of html.matchAll(/<use href="#([^"]+)"/g)) {
    assert(targets.has(id), 'Unknown icon ' + id);
  }
  for (const { icon } of workspaces) assert(targets.has(icon), 'Missing workspace icon ' + icon);
  const missing = async () => { throw new TypeError('Failed to fetch dynamically imported module'); };
  assert(await loadView({ load: missing }) === null, 'Missing view did not fall back');
  const mounted = () => 'mounted';
  const load = async () => ({ mountView: mounted });
  assert(await loadView({ load }) === mounted, 'Available module did not load');
}

function workerHarness() {
  const handlers = {};
  const scope = 'https://example.invalid/collyge-family-operations/';
  const self = { registration: { scope }, addEventListener: (key, handler) => { handlers[key] = handler; } };
  const cache = { match: async () => 'cached' };
  const context = { self, caches: cache, URL, fetch: async () => 'network', setTimeout, clearTimeout };
  vm.runInNewContext(read('sw.js'), context, { filename: 'sw.js' });
  const request = (url, method) => {
    let response;
    handlers.fetch({ request: { method, url }, respondWith: value => { response = value; } });
    return response;
  };
  return { cache, request, scope, context };
}

async function checkWorker() {
  const { cache, request, scope, context } = workerHarness();
  assert(await request(scope, 'GET') === 'cached', 'Expected cache-first shell');
  assert(!request(scope, 'POST'), 'Worker intercepted a private POST');
  assert(!request(scope + 'private', 'GET'), 'Unexpected cache route');
  cache.match = async () => undefined;
  assert(await request(scope, 'GET') === 'network', 'Missing network fallback');
  cache.match = () => new Promise(() => {});
  context.setTimeout = (finish, delay) => {
    assert(delay > 0 && delay <= 1200, 'Invalid cache deadline');
    finish();
  };
  assert(await request(scope, 'GET') === 'network', 'Cache timeout blocked network');
}

function checkInstall() {
  const manifest = JSON.parse(read('manifest.webmanifest'));
  assert(manifest.scope === './' && manifest.start_url === './', 'Non-relative install scope');
  for (const size of [192, 512]) {
    const icon = manifest.icons.find(entry => entry.sizes === size + 'x' + size);
    const data = Buffer.from(icon.src.split(',')[1], 'base64');
    assert(data.readUInt32BE(16) === size && data.readUInt32BE(20) === size, 'Incorrect icon size');
  }
}

checkExamples();
checkRegistry();
checkInstall();
await checkShell();
const count = checkViews();
const average = checkKeypad();
await checkWorker();
const elapsed = performance.now() - started;
assert(elapsed < 4000, 'All-module smoke exceeded 4 seconds');
console.log('Smoke passed | ' + count + ' modules | 7 workspaces | ' + elapsed.toFixed(1)
  + ' ms | keypad logic mean ' + average + ' ms');
