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

function checkRelease() {
  const marker = path.join(root, '.nojekyll');
  if (!fs.statSync(marker).isFile()) throw new Error('Expected .nojekyll');
  const { version } = JSON.parse(read('version.json'));
  if (!/^\d+\.\d+\.\d+$/.test(version) || version !== JSON.parse(read('package.json')).version) {
    throw new Error('Missing or inconsistent release version');
  }
  if (!read('sw.js').includes("const cacheName = prefix + '" + version + "'")) {
    throw new Error('Service worker cache version differs from release version');
  }
}

function runLock() {
  testLimits();
  checkRelease();
  const files = [...filesUnder('src'), ...filesUnder('scripts'),
    'index.html', 'package.json', 'version.json', 'manifest.webmanifest', 'sw.js'];
  for (const file of files) inspect(read(file), file);
  const elapsed = performance.now() - started;
  if (elapsed >= 2000) throw new Error('AST lock exceeded 2 seconds');
  console.log('AST lock passed | ' + files.length + ' files | ' + elapsed.toFixed(1) + ' ms');
}

if (import.meta.main) runLock();
