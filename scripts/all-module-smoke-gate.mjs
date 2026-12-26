import vm from 'node:vm';
import assert from 'node:assert/strict';
import * as store from '../src/engine/store-shipping-engine.js';
import * as tax from '../src/engine/finance-tax-engine.js';
import { uploadReceipt } from '../src/services/receipt-photo-service.js';
import { crc32 } from 'node:zlib';
import * as shop from '../src/engine/woodshop-bom-engine.js';
import { manualMatrix } from '../src/ui/qr-svg-generator.js';
import { manualPdf, mountView as reader } from '../src/views/manual-reader-view.js';
import * as inventory from '../src/engine/inventory-par-engine.js';
import { conveyor, filterTasks, schedule, updateTask } from '../src/engine/planting-schedule-engine.js';
import { protocol } from '../src/views/auger-field-card.js';
import { filesUnder, parse, read } from './fast-regression-lock.mjs';
import { loadView, resolveRoute, workspaces } from '../src/core/module-registry.js';
import { bindKeys, nextValue } from '../src/ui/fast-keypad.js';
import { accounts, normalizeUsername, validateEndpoint } from '../src/core/family-auth.js';
import { blueprint, countPlants } from '../src/core/seed-blueprint-data.js';
import * as client from '../src/core/cfo-data-client.js';
import { areas, counts, progress, setCount, stages } from '../src/views/property-plan-svg.js';
import { toggleWater, waterState } from '../src/views/irrigation-diagram-svg.js';
import { mountView, patchDrawer } from '../src/views/map-zones-view.js';
const started = performance.now();
const expectError = (run, message) => assert.throws(run, { message });
const contracts = [
  ['map-zones', 'map-zones', 'Map, Zones & Irrigation'], ['schedule', 'schedule', '5-Yr Planting & Field Schedule'],
  ['inventory', 'inventory-containers', 'Picking & Container Par'], ['woodshop', 'woodshop', 'Wood Shop & QR Manuals'],
  ['labor', 'labor', 'Family Labor Tracker'], ['finance', 'finance-tax', 'Cash Guard & Tax Vault'],
  ['storefront', 'storefront', 'Online Store & Shipping']
];
function checkLoader(route, name) {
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
function checkViews() {
  const modules = filesUnder('src').filter(file => /\.[cm]?js$/.test(file));
  for (const file of modules) {
    const ast = parse(read(file), file);
    if (file.startsWith('src/views/')) assert(hasMount(ast), file + ' must export mountView(container, ctx)');
  }
  const valid = ['export async function mountView(container, ctx) {}', 'export const mountView = (el, ctx) => el.append(ctx.title)',
    'function show(el, ctx) {} export {show as mountView}'];
  const invalid = ['// export function mountView(el, ctx) {}', 'export default function mountView(el, ctx) {}',
    'export const mountView = 42', 'export function mountView(container) {}', 'function mountView(el, ctx) {} export const other = true'];
  for (const src of [...valid, ...invalid]) assert.equal(hasMount(parse(src, 'fixture')), valid.includes(src), src);
  return modules.length;
}
function checkKeypad() {
  const cases = [['1.2', '.', '1.2'], ['123', '⌫', '12'], ['', '.', '0.']];
  for (const [value, key, result] of cases) assert.equal(nextValue(value, key), result);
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
  assert(workspaces.length === contracts.length, 'Expected seven workspaces');
  for (const [index, [id, file, title]] of contracts.entries()) {
    const route = workspaces[index];
    assert(route.id === id && route.title === title, 'Invalid workspace ' + id);
    assert(resolveRoute('#' + id) === route && !route.public, 'Routing error for ' + id);
    checkLoader(route, file);
    assert(await loadView(route), 'Missing workspace ' + id);
  }
  const [manual, storefront] = ['#manual/A-01', '#shop'].map(path => resolveRoute(path));
  assert(manual?.public && manual.sku === 'A-01' && storefront?.public, 'Invalid public routes');
  checkLoader(manual, 'manual-reader');
  checkLoader(storefront, 'storefront');
  assert.equal(await loadView(storefront), await loadView(resolveRoute('#storefront')), 'Public shop route');
  assert(!resolveRoute('#manual/../private') && !resolveRoute('#home'), 'Unexpected route');
  const html = read('index.html');
  const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map(match => match[1]);
  const targets = new Set(ids);
  assert(targets.size === ids.length, 'Duplicate shell id');
  for (const [, id] of html.matchAll(/<use href="#([^"]+)"/g)) assert(targets.has(id), 'Unknown icon ' + id);
  for (const { icon } of workspaces) assert(targets.has(icon), 'Missing workspace icon ' + icon);
  const missing = async () => { throw new TypeError('Failed to fetch dynamically imported module'); };
  assert(await loadView({ load: missing }) === null, 'Missing view did not fall back');
  assert.equal(await loadView({ load: async () => ({ mountView }) }), mountView, 'Available module did not load');
  const manifest = JSON.parse(read('manifest.webmanifest'));
  assert(manifest.scope === './' && manifest.start_url === './', 'Non-relative install scope');
  for (const size of [192, 512]) {
    const icon = manifest.icons.find(entry => entry.sizes === size + 'x' + size);
    const data = Buffer.from(icon.src.split(',')[1], 'base64');
    assert(data.readUInt32BE(16) === size && data.readUInt32BE(20) === size, 'Incorrect icon size');
  }
}
async function checkWorker() {
  const handlers = {};
  const scope = 'https://example.invalid/collyge-family-operations/';
  const self = { registration: { scope }, addEventListener: (key, handler) => { handlers[key] = handler; } };
  const context = { self, caches: { match: async () => 'cached' }, URL, fetch: async () => 'network', setTimeout, clearTimeout };
  vm.runInNewContext(read('sw.js'), context, { filename: 'sw.js' });
  const request = (url, method) => {
    let response;
    handlers.fetch({ request: { method, url }, respondWith: value => { response = value; } });
    return response;
  };
  assert(await request(scope, 'GET') === 'cached', 'Expected cache-first shell');
  assert(!request(scope, 'POST'), 'Worker intercepted a private POST');
  assert(!request(scope + 'private', 'GET'), 'Unexpected cache route');
  context.caches.match = async () => undefined;
  assert(await request(scope, 'GET') === 'network', 'Missing network fallback');
  context.caches.match = () => new Promise(() => {});
  context.setTimeout = (finish, delay) => {
    assert(delay > 0 && delay <= 1200, 'Invalid cache deadline');
    finish();
  };
  assert(await request(scope, 'GET') === 'network', 'Cache timeout blocked network');
}
function checkFamilyPlan() {
  assert.deepEqual(accounts.map(a => a.username), ['dylan', 'clarissa', 'jeff', 'karen', 'boston'].map(name => name + '_collyge'));
  assert(accounts.every(account => account.role === 'FULL_APP_EQUAL'), 'Unequal permissions');
  assert(normalizeUsername('bpston_collyge') === 'boston_collyge', 'Missing Boston alias');
  expectError(() => normalizeUsername('unknown'), 'invalid_member');
  expectError(() => validateEndpoint('https://example.invalid/exec'), 'invalid_endpoint');
  expectError(() => validateEndpoint(validateEndpoint() + '?redirect=true'), 'invalid_endpoint');
  const plan = blueprint();
  const { Crop_Blocks: blocks, Containers_Supplies: stock, Irrigation_Zones: water } = plan;
  assert(Object.keys(plan).length === 11 && plan.Zones.length === 8, 'Missing blueprint tables or areas');
  assert.partialDeepStrictEqual(countPlants(blocks), { production: 6103, ornamental: 190 });
  const zoneTotal = zone => blocks.filter(row => row.zone_id === zone.id).reduce((n, row) => n + row.quantity, 0);
  assert.deepEqual(plan.Zones.map(zoneTotal), [1250, 1508, 60, 180, 0, 355, 2750, 190], 'Zone counts');
  assert(blocks.every(row => row.zone_id !== 'DAD_EXCLUSION'), 'Exclusion zone planted');
  assert(water.length === 12 && water.every((row, i) => row.schedule.startsWith('Sequential ' + (i + 1) + ' of 12')), 'Irrigation sequence');
  assert(stock.length === 8 && stock.every(row => row.quantity == null), 'Stock must start blank');
  assert(stock.every(row => row.par === (row.id === 'POT_20' ? 60 : null)), 'Incorrect par target');
  assert(plan.Woodshop_SKUs.length === 5 && !plan.Finance_Ledger.length, 'Shop or finance seed');
}
class TestStorage extends Map {
  get length() { return this.size; }
  key(index) { return [...this.keys()][index]; }
  setItem(key, value) { this.set(key, String(value)); }
  getItem(key) { return this.get(key) ?? null; }
  removeItem(key) { this.delete(key); }
}
function seedTestTable(tables, { tab, rows }) {
  if (!tab) {
    tables.Family_Users = structuredClone(accounts);
    tables.App_Settings = blueprint().App_Settings;
    return { written: rows?.length };
  }
  assert(!tables[tab].length, 'Nonempty tab was reseeded');
  const localField = { Crop_Blocks: 'quantity', Containers_Supplies: 'par' }[tab];
  if (localField) assert(rows.every(row => !(localField in row)), 'Unsupported field in ' + tab);
  tables[tab] = rows;
  return { written: rows.length };
}
function testReceipt({ tables, rejectBatch }, body) {
  if (body.action === 'bootstrap') return { username: body.username, tables: structuredClone(tables) };
  if (body.action === 'seed_if_empty') return seedTestTable(tables, body);
  if (body.action === 'upload_photo') {
    assert.equal(body.tab, body.fileName === 'test.jpg' ? 'Woodshop_SKUs' : 'Finance_Ledger');
    if (body.tab === 'Finance_Ledger') assert.equal(body.fileName, 'FARM_SCHEDULE_F_2026-07-01_receipt.jpg');
    return { fileId: 'photo' };
  }
  if (rejectBatch && body.action === 'batch_upsert') return { written: 0 };
  const rows = body.rows ?? [body.row];
  for (const row of rows) {
    const current = tables[body.tab].find(item => body.tab === 'App_Settings' ? item.key === row.key : item.id === row.id);
    if (current && body.tab === 'Labor_Logs') throw Error('Duplicate labor receipt');
    if (current) Object.assign(current, row);
    else tables[body.tab].push(row);
  }
  return { written: rows.length };
}
function fakeTransport(server, login) {
  return async (url, options) => {
    const target = new URL(url);
    assert(target.origin + target.pathname === login.url, 'Unexpected URL');
    if (!options.method) {
      assert(!options.body && !target.search.includes(login.passcode), 'Public credential leak');
      return { ok: true, json: async () => ({ ok: true, query: target.searchParams.get('action') }) };
    }
    const body = JSON.parse(options.body);
    assert(options.method === 'POST' && options.redirect === 'follow', 'Wrong POST transport');
    assert.deepEqual(Object.entries(options.headers), [['Content-Type', 'text/plain;charset=utf-8']]);
    assert(body.username === 'boston_collyge' && body.passcode === login.passcode, 'Incorrect login');
    server.actions.push(body.action);
    const receipt = testReceipt(server, body);
    return { ok: true, json: async () => ({ ok: true, ...receipt }) };
  };
}
async function checkQueue(server) {
  const start = performance.now();
  client.upsertRow('Labor_Logs', { id: 'one', hours: 1 });
  client.batchUpsert('Labor_Logs', [{ id: 'two', hours: 2 }, { id: 'three', hours: 3 }]);
  assert.equal(client.getSnapshot().Labor_Logs.length, 3);
  const duration = performance.now() - start;
  assert(duration < 8 && !server.tables.Labor_Logs.length, 'Local writes must precede transport in under 8 ms');
  await assert.rejects(client.syncNow(), { message: 'incomplete_write' });
  client.restoreDevice();
  assert(client.getSnapshot().Labor_Logs.length === 3, 'Pending edits lost on reload');
  server.rejectBatch = false;
  await client.syncNow();
  assert(server.tables.Labor_Logs.length === 3, 'Incorrect retry or duplicate receipt');
  assert(server.actions.filter(action => action === 'upsert_row').length === 1, 'Acknowledged write replayed');
  expectError(() => client.upsertRow('Zones', { id: 'test', name: '=1' }), 'invalid_value');
  tax.logHours({ username: accounts[0].username, date: '2026-07-01', hours: 0.25, category: 'Farm', paid: true });
  await Promise.resolve();
  assert(server.actions.at(-1) === 'upsert_row', 'Background upload never started');
  await client.syncNow();
  assert(server.tables.Labor_Logs.length === 4, 'Concurrent sync sent duplicate writes');
  return duration;
}
async function checkMapZones(tables) {
  assert(await loadView(resolveRoute('#map-zones')) === mountView, 'Map route unavailable');
  const ids = new Set(areas.map(area => area.id));
  assert(ids.size === 10 && tables.Zones.every(row => ids.has(row.id)), 'Missing map footprint');
  expectError(() => setCount('DAD_EXCLUSION', 'Planted', 1), 'Invalid block or stage');
  expectError(() => setCount('TREES_N', 'Planted', 1251), 'Enter 0 to 1250');
  const start = performance.now();
  stages.forEach((stage, i) => setCount('TREES_N', stage, i === 4 ? 625 : i + 1));
  assert((performance.now() - start) / stages.length < 8, 'Slow field counter');
  const rows = client.getSnapshot().Crop_Blocks;
  const buttons = stages.map(() => ({ badge: {}, setAttribute() {}, querySelector() { return this.badge; } }));
  const fields = { progress: {}, select: { value: 'TREES_N' }, '[data-log]': {}, output: {}, '[data-variety]': {} };
  const dialog = { dataset: { stage: 'Planted' }, querySelector: key => fields[key], querySelectorAll: () => buttons };
  const patchStart = performance.now();
  patchDrawer(dialog, rows);
  assert(performance.now() - patchStart < 16, 'Slow drawer patch');
  assert(buttons.map(item => item.badge.textContent).join() === '1,2,3,4,625', 'Wrong drawer badges');
  assert.deepEqual(fields.progress, { value: 625, max: 1250 }, 'Drawer planted / target');
  assert(progress(rows, 'ZONE_1A') === 50 && progress(rows, 'DAD_EXCLUSION') === null, 'Planting progress');
  toggleWater('IRR_01', 'running');
  expectError(() => toggleWater('IRR_02', 'running'), 'Mark North trees 1 idle first.');
  toggleWater('IRR_01', 'running');
  toggleWater('IRR_01', 'unclipped');
  expectError(() => toggleWater('IRR_01', 'running'), 'Mark idle before unclipping. Reconnect before running.');
  await client.syncNow();
  assert(counts(tables.Crop_Blocks.find(row => row.id === 'TREES_N')).join() === '1,2,3,4,625', 'Crop sync');
  const zone = tables.Irrigation_Zones.find(row => row.id === 'IRR_01');
  assert(waterState(zone).unclipped && zone.notes.includes('CSV1A'), 'Camlock sync or notes lost');
}
async function checkSchedule(tables) {
  const jobs = schedule(client.getSnapshot());
  const plan = conveyor(jobs);
  assert.equal(new Set(jobs.map(job => job.row.id)).size, jobs.length);
  assert.equal(jobs.filter(job => job.propagation).length, 10);
  const seasons = [['November', '35–40 PSI', 5], ['June', 'Shear', 10], ['October', 'citrus', 5]];
  for (const [m, text, n] of seasons) assert.equal(jobs.filter(job => job.month === m && job.title.includes(text)).length, n);
  assert(jobs.some(job => job.year === 2027 && job.zone === 'ZONE_3B' && job.title.includes('1.36 ac')));
  assert.deepEqual(jobs.filter(job => job.harvestJob).map(job => job.month + job.year), ['December2031']);
  assert.deepEqual(plan.map(line => [line.deck, line.target]), [[60, 800], [60, 1600], [42, 2400], [42, 3200], [42, 4000]]);
  for (const { year } of plan) {
    const tasks = tables.Schedule_Tasks.filter(task => task.title.startsWith(String(year)));
    for (const n of [250, 550]) assert(tasks.some(task => task.title.includes(n + ' Christmas')), 'Tree plan ' + n);
    assert.equal(filterTasks(jobs, { year }).reduce((n, job) => n + job.trees, 0), 800);
  }
  const [tree] = filterTasks(jobs, { year: 2027, season: 'Spring', zone: 'ZONE_1A', status: 'Open' });
  assert.equal(protocol.length, 5);
  updateTask(tree.row.id, 'check', 2);
  updateTask(tree.row.id, 'done');
  expectError(() => updateTask(tree.row.id, 'check', 2), 'Reopen this job first.');
  assert.equal(conveyor(schedule(client.getSnapshot()))[4].total, 250);
  updateTask('PLAN_2028_PROP_B', 'cuttings', '123');
  await client.syncNow();
  const saved = schedule(tables);
  assert(saved.find(job => job.row.id === tree.row.id && job.status === 'Done').checks[2]);
  assert.equal(saved.find(job => job.row.id === 'PLAN_2028_PROP_B').cuttings, '123');
  updateTask(tree.row.id, 'reopen');
  await client.syncNow();
  assert.equal(conveyor(schedule(tables))[4].total, 0);
}
async function checkInventory(tables) {
  assert(inventory.parReport(client.getSnapshot()).items.every(item => item.status === 'UNSET'));
  const par = (stock, min) => inventory.evaluatePar({ on_hand_qty: stock, min_par_qty: min, allocated_21d_qty: 2 });
  const unset = [null, undefined, '', ' '].flatMap(empty => [par(empty, 60), par(0, empty)]);
  assert(unset.every(item => item.status === 'UNSET' && !item.orderQty));
  assert.deepEqual([8, 7, 5, 0].map(q => par(q, 5).status), ['HOLD', 'WATCH', 'REORDER', 'REORDER']);
  setCount('BLUE', 'Planted', 10);
  const start = performance.now();
  inventory.savePicking('BLUE', 1, 4);
  assert(performance.now() - start < 8, 'Slow picking update');
  for (const stage of [0, 1]) inventory.moveLiners('BLUE', stage, 6);
  expectError(() => inventory.moveLiners('BLUE', 2, 3), 'Set On Hand for #1 pots first.');
  const supplies = [['POT_1', { on_hand_qty: 8, min_par_qty: 5, unit_cost_usd: '2.50' }], ['POT_3', { on_hand_qty: 4 }],
    [null, { operating_balance_usd: 102, minimum_cash_floor_usd: 100 }]];
  for (const [id, fields] of supplies) {
    for (const [key, value] of Object.entries(fields)) inventory.saveField(id, key, value);
  }
  for (const [stage, qty] of [[2, 3], [3, 2]]) inventory.moveLiners('BLUE', stage, qty);
  await client.syncNow();
  const report = inventory.parReport(tables);
  assert.deepEqual(inventory.linerCounts(tables, 'BLUE'), [0, 3, 1, 2, 0]);
  assert.deepEqual(report.items.slice(0, 2).map(row => row.on_hand_qty), [5, 2]);
  assert.deepEqual(report.orders.map(row => [row.id, row.orderQty, row.affordable]), [['POT_1', 1, false]]);
  assert.match(inventory.shoppingList(report), /^#1 pots × 1 [^\n]+\n[^\n]+Short by \$0\.50/);
  const berry = tables.Crop_Blocks.find(row => row.id === 'BLUE');
  assert(inventory.harvestCounts(berry)[1] === 4 && counts(berry).at(-1) === 10, 'Crop tallies lost');
  assert.equal(inventory.harvestCounts(berry, '2099-01-01')[1], 0);
}
async function checkWoodshop(tables) {
  const codes = tables.Woodshop_SKUs.map(row => row.id);
  const fingerprints = [2415323688, 1120902284, 3554007983, 2591246030, 2237089702];
  for (const [i, sku] of codes.entries()) {
    const route = resolveRoute('#manual/' + sku);
    assert(route.public && route.sku === sku && await loadView(route) === reader, 'Public manual-reader route');
    assert(manualPdf(sku).startsWith('%PDF-1.4') && shop.designs[sku].steps.length >= 4);
    assert.equal(crc32(Buffer.from(manualMatrix(sku).flat())), fingerprints[i], 'Version 5-L QR ' + sku);
  }
  const input = { price: 100, lumber: 20, hardware: 5, carton: 2, minutes: 30, parcel: [24, 12, 6, 10] };
  assert.deepEqual(shop.unitMargin(input), { cogs: 2700, fee: 320, net: 6980, perHour: 13960, percent: 69.8 });
  assert(!shop.parcelCheck(input.parcel).large && shop.parcelCheck([100, 8, 8, 10]).large);
  shop.saveKit(codes[0], input);
  shop.setPublished(codes[0], true);
  for (const id of ['CEDAR', 'FASTENERS', 'CARTON']) inventory.saveField(id, 'on_hand_qty', 7);
  shop.recordCompletedBatch(codes[0], 2, accounts[0].username);
  assert.throws(() => shop.recordCompletedBatch(codes[0], 1, accounts[0].username), /Not enough CEDAR/);
  await client.syncNow();
  const stock = id => tables.Containers_Supplies.find(row => row.id === id).quantity;
  assert.deepEqual(['CEDAR', 'FASTENERS', 'CARTON'].map(stock), [1, 5, 5]);
  const kit = shop.shopData(tables.Woodshop_SKUs[0]);
  assert(kit.published && kit.on_hand_finished_qty === 2 && kit.lastBatch.builtBy === accounts[0].username);
  const address = Object.fromEntries(store.required.map(key => [key, '1']));
  store.addPaidOrder({ ...address, id: 'test', Name: 'Test, Buyer', sku: codes[0], quantity: 1, total: 1, confirmed: true });
  assert.match(store.pirateShipCsv(client.getSnapshot()), /^Name,Company,Address 1,Address 2,City,State,Zip,Country,Email,Phone,Weight \(oz\),Length,Width,Height,Order ID,SKU\r\n"Test, Buyer"/);
  store.fulfill('test', 'TRACK-01');
  assert.throws(() => store.fulfill('test', 'TRACK-01'), /no longer open/);
  await client.syncNow();
  assert(stock('CARTON') === 4 && shop.shopData(tables.Woodshop_SKUs[0]).on_hand_finished_qty === 1);
  assert.throws(() => store.pirateShipCsv(tables), /no open shipments/);
}
async function checkTax(tables) {
  const input = { date: '2026-07-01', line: '28', amount: 1 };
  const receipt = await uploadReceipt({ jpeg: new Blob([Uint8Array.of(255, 216, 255)]) }, tax.farm, input.date);
  for (const bucket of [tax.farm, tax.shop, tax.personal]) {
    const fields = bucket === tax.personal ? { detail: 'House paint', project: tax.projects[0] } : { detail: 'Materials' };
    tax.saveExpense(tax.prepareExpense({ ...input, ...fields, bucket }), bucket === tax.farm ? receipt : null);
  }
  await client.syncNow();
  assert.throws(() => tax.prepareExpense({ ...input, bucket: tax.farm, detail: 'Waterfall' }), /personal/);
  const csv = tax.cpaCsv(tables, 2026);
  assert(!/PERSONAL_HOMESTEAD|House paint|pool pit/i.test(csv));
  assert([tax.farm, tax.shop, 'drive.google.com/file/d/photo', '0.25'].every(token => csv.includes(token)));
  assert.deepEqual(tax.taxReport(tables, 2026).business.map(row => row.bucket), [tax.farm, tax.shop]);
}
async function checkClient() {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const transport = globalThis.fetch;
  const login = { username: 'bpston_collyge', passcode: crypto.randomUUID(), url: validateEndpoint() };
  const tables = Object.fromEntries(Object.keys(blueprint()).map(tab => [tab, []]));
  const server = { tables, rejectBatch: true, actions: [] };
  Object.defineProperty(globalThis, 'localStorage', { value: new TestStorage(), configurable: true });
  globalThis.fetch = fakeTransport(server, login);
  try {
    client.workOffline();
    client.upsertRow('Zones', { id: 'preview', name: 'Local only' });
    assert(server.actions.length === 0, 'Preview contacted Sheets');
    await client.signIn(login);
    assert(tables.Zones.length === 8 && tables.Schedule_Tasks.length > 0, 'Missing automatic seed');
    assert(countPlants(client.getSnapshot().Crop_Blocks).production === 6103, 'Counts lost after sync');
    await client.signIn(login);
    const duration = await checkQueue(server);
    for (const verify of [checkMapZones, checkSchedule, checkInventory, checkWoodshop, checkTax]) await verify(tables);
    const photo = { fileName: 'test.jpg', mimeType: 'image/jpeg', base64: '/9j/' };
    for (const folderKey of ['product', 'Woodshop_SKUs']) await client.uploadPhotoToDrive({ folderKey, ...photo });
    assert((await client.fetchPublicManual('TEST')).query === 'public_manual', 'Manual GET');
    assert((await client.fetchPublicCatalog()).query === 'public_catalog', 'Catalog GET');
    client.signOut();
    assert(!client.getSnapshot(), 'Sign out retained active data');
    return duration;
  } finally {
    globalThis.fetch = transport;
    if (previous) Object.defineProperty(globalThis, 'localStorage', previous);
    else delete globalThis.localStorage;
  }
}
checkFamilyPlan();
const localMs = await checkClient();
await checkShell();
const summary = `${checkViews()} modules | 7 workspaces | keypad logic mean ${checkKeypad()} ms`;
await checkWorker();
const elapsed = performance.now() - started;
assert(elapsed < 4000, 'All-module smoke exceeded 4 seconds');
console.log(`Smoke passed | ${summary} | local writes + read ${localMs.toFixed(2)} ms | total ${elapsed.toFixed(1)} ms`);
