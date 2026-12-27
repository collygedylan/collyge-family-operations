import { buyingLimit, selfFundingPlan } from '../src/engine/self-funding-phase-engine.js';
import assert from 'node:assert/strict';
import { fillEstimate, phases } from '../src/core/pool-hangout-plan.js';
import * as agro from '../src/engine/agronomy-lifecycle-engine.js';
import * as store from '../src/engine/store-shipping-engine.js';
import * as tax from '../src/engine/finance-tax-engine.js';
import * as shop from '../src/engine/woodshop-bom-engine.js';
import { manualPdf, mountView as reader } from '../src/views/manual-reader-view.js';
import * as inventory from '../src/engine/inventory-par-engine.js';
import { conveyor, filterTasks, schedule, updateTask } from '../src/engine/planting-schedule-engine.js';
import { createVersionCheck, runningVersion } from '../src/core/version-check.js';
import { checkLoader, checkViews, checkMarkup, checkRelease, checkWorker, filesUnder, read } from './fast-regression-lock.mjs';
import { loadView, resolveRoute, visibleWorkspaces, workspaces } from '../src/core/module-registry.js';
import { bindKeys, nextValue } from '../src/ui/fast-keypad.js';
import { canUnlock, setAccess, canAccess, accounts, isHouseholdFinanceAuthorized, normalizeUsername, validateEndpoint } from '../src/core/family-auth.js';
import { parseArvestCsv, parsePlan } from '../src/services/bank-csv-importer.js';
import { autoMatch } from '../src/engine/bill-auto-matcher.js';
import { projectLedger } from '../src/engine/cashflow-ledger-engine.js';
import { householdRequest } from '../src/services/household-banking-client.js';
import { blueprint, countPlants } from '../src/core/seed-blueprint-data.js';
import * as client from '../src/core/cfo-data-client.js';
import { photoKey, farmPhotos, getApprovedPhotoForSlotOrBlock as placed, review } from '../src/core/farm-photos-catalog.js';
import { mediaSources } from '../src/views/property-media-hub.js';
import { areas, geometry, translateGeometry, plantTotals, resolveZone } from '../src/core/zone-code-registry.js';
import { saveGeometry } from '../src/views/map-zone-editor.js';
import { appendService, serviceLogs, serviceSummary } from '../src/views/ops-equipment-view.js';
import { counts, progress, setCount, stages } from '../src/views/property-plan-svg.js';
import { toggleWater, waterState } from '../src/views/irrigation-diagram-svg.js';
import { mountView } from '../src/views/map-zones-view.js';
import { patchDrawer } from '../src/views/map-zone-drawer.js';
import { assignOwners, farmKey, listCanonicalFarmRows, resolveCanonicalFarmRow } from '../src/engine/canonical-farm-row.js';
import { logPlantPickup, logPlantsPlanted } from '../src/engine/dynamic-cutting-engine.js';
import { publishFarmRowEvaluation } from '../src/engine/publish-farm-evaluation.js';
import { nextField } from '../src/views/item-detail-keypad-sheet.js';
import * as que from '../src/engine/que-lifecycle-engine.js';
import * as tags from '../src/core/plant-tag-registry.js';
import { buildQrSvg, printHtml, tagCsv } from '../src/services/tag-print-studio.js';
const started = performance.now();
assert.match(buildQrSvg('https://collygedylan.github.io/collyge-family-operations/#drive-mode?tag=28.OR-APL-AB-001'), /<svg[^>]*>[\s\S]*<path[^>]* d="M[0-9]/);
for (const [laser, size] of [[false, '10in 1in; margin: 0;'], [true, '8.5in 11in; margin: 0.25in;']]) assert(printHtml([{ tagId: 'TEST-TAG-001' }], laser).includes('@page { size: ' + size));
assert.equal(tagCsv([]).trim(), 'TagID,BlockCode,Cultivar,CropGroup,PlantedDate,PlantedHeightIn,ContainerSize,EstHarvestYear,QrUrl');
assert.partialDeepStrictEqual(resolveRoute('#drive-mode?tag=28.OR-APL-AB-001'), { id: 'drive-mode', tagId: '28.OR-APL-AB-001' });
assert.deepEqual([tags.generatePlantTagId('28.OR-APL', 'AB', 1), ...tags.containers.map(c => tags.estimateMonthsToHarvest(24, c))], ['28.OR-APL-AB-001', 30, 24, 24, 18, 12, 6, 6, 6]);
assert.equal((await import('../src/core/mulch-calculator-engine.js')).calculateMulch({ count: 800, mode: 'strip', spacingFt: 6, depthIn: 3 }).cubicYards, 14400 * 3 / 324);
function timed(ms, run, count = 1) {
  const start = performance.now(), result = run();
  assert((performance.now() - start) / count < ms, 'Slow operation: ' + run);
  return result;
}
const contracts = [['drive-mode', 'drive-av', 'Drive Mode & AV'], ['que', 'que-workspace', 'Que · Requests & Holds'], ['smart-field', 'smart-field-guard', 'Smart Field & GDD Guard'], ['map-zones', 'map-zones', 'Map, Zones & Irrigation'],
  ['schedule', 'schedule', '5-Yr Planting & Field Schedule'], ['inventory', 'inventory-containers', 'Picking & Container Par'], ['woodshop', 'woodshop', 'Wood Shop & QR Manuals'], ['labor', 'labor', 'Family Labor Tracker'],
  ['finance', 'finance-tax', 'Cash Guard & Tax Vault'], ['storefront', 'storefront', 'Docks & Orders'], ['agronomy', 'crop-agronomy', 'Crops, Landscape & Agronomy'], ['ops-equipment', 'ops-equipment', 'Equipment & Ops Log'],
  ['materials-bom', 'materials-bom', 'Materials, Solar & Irrigation BOM'], ['holiday-decor', 'holiday-decor', '🎄 Holiday Decorating'], ['farm-photos', 'farm-photos', '📸 Farm Photos'], ['profit-mulch', 'plant-profit-mulch', '💰 Plant Profit, Timers & Mulch'], ['farm-brain', 'farm-brain-assistant', '🧠 COL-BRAIN · Farm AI'], ['comms', 'family-comms', '📻 PTT, Chat & Call']];
const withGlobals = (test, keys, before = Object.getOwnPropertyDescriptors(globalThis)) => test().finally(() => keys.forEach(k => before[k] ? Object.defineProperty(globalThis, k, before[k]) : delete globalThis[k]));
async function checkUpdates() {
  assert.deepEqual([runningVersion, ...(await import('../src/ui/mobile-nav.js')).quickTabs().map(tab => tab.id)], [checkRelease(), 'home', 'drive-mode', 'que', 'map-zones']);
  const actions = [], owned = 'collyge-family-operations-1.0.0';
  let capturing = true, status;
  const release = createVersionCheck(() => capturing, value => { status = value; });
  globalThis.location = { reload: () => actions.push('reload') };
  globalThis.caches = { keys: async () => [owned, 'unrelated'], delete: async name => actions.push(name) };
  const next = '01.01.99.01', replies = [next, 'invalid', null, runningVersion, runningVersion, next];
  globalThis.fetch = async (url, options) => {
    assert(/^\.\/version\.json\?t=\d+$/.test(url) && options.cache === 'no-store' && options.referrerPolicy === 'no-referrer');
    const version = replies.shift();
    return Response.json({ version: version ?? next }, { headers: version === null ? { 'X-CFO-Offline': '1' } : {} });
  };
  const checks = [release.check(), release.check()];
  await Promise.all(checks);
  assert(checks[0] === checks[1] && !status.update && status.capturing && status.live === next);
  await release.reload();
  assert(!status.busy && replies.length === 5 && actions.length === 0);
  capturing = false;
  await Promise.all([release.refresh(), release.refresh()]);
  assert.deepEqual(actions.splice(0), [owned, 'reload']);
  for (const [method, live, applied] of [['check', undefined], ['reload', undefined], ['check', runningVersion], ['reload', runningVersion, true], ['check', next, true]]) {
    await createVersionCheck(() => false, value => { status = value; })[method]();
    assert.deepEqual([status.live, status.update, actions.splice(0)], [live, false, applied ? [owned, 'reload'] : []]);
  }
}
class TestStorage extends Map {
  get length() { return this.size; }
  key(index) { return [...this.keys()][index]; }
  setItem(key, value) { this.set(key, String(value)); }
  getItem(key) { return this.get(key) ?? null; }
  removeItem(key) { this.delete(key); }
}
function testReceipt({ tables, rejectBatch }, { action, tab, rows, row: single, username }) {
  if (action === 'bootstrap') return { username, tables: structuredClone(tables) };
  if (action === 'seed_if_empty' && !tab) return Object.assign(tables, { Family_Users: accounts, App_Settings: blueprint().App_Settings });
  const localField = { Crop_Blocks: 'quantity', Containers_Supplies: 'par' }[tab];
  if (action === 'seed_if_empty') assert(!tables[tab].length && (!localField || rows.every(row => !(localField in row))), 'Invalid seed for ' + tab);
  if (action === 'upload_photo') return { fileId: 'photo' };
  if (rejectBatch && action === 'batch_upsert') return { written: 0 };
  for (const row of rows ?? [single]) {
    const current = tables[tab].find(item => tab === 'App_Settings' ? item.key === row.key : item.id === row.id);
    if (current && tab === 'Labor_Logs') throw Error('Duplicate labor receipt');
    if (current) Object.assign(current, row);
    else tables[tab].push(row);
  }
  return { written: rows?.length ?? 1 };
}
const fakeTransport = (server, login) => async (url, options) => {
  const target = new URL(url);
  assert(target.origin + target.pathname === login.url, 'Unexpected URL');
  assert(!target.search.includes(login.passcode) && (options.method || !options.body), 'Public credential leak');
  if (!options.method) return Response.json({ ok: true, query: target.searchParams.get('action') });
  const body = JSON.parse(options.body);
  assert.deepEqual([options.method, options.redirect, Object.entries(options.headers)], ['POST', 'follow', [['Content-Type', 'text/plain;charset=utf-8']]]);
  assert(body.username === normalizeUsername(login.username) && body.passcode === login.passcode, 'Incorrect login');
  if (body.action === 'upload_photo') assert.equal(body.tab, ({ product: 'Woodshop_SKUs', 'FARM_SCHEDULE_F_2026-07-01_receipt': 'Finance_Ledger' })[body.fileName.slice(0, -4)] ?? body.fileName.slice(0, -4));
  server.actions.push(body.action);
  return Response.json({ ok: true, ...testReceipt(server, body) });
};
async function checkQueue(server, start = performance.now()) {
  client.upsertRow('Labor_Logs', { id: 'one', hours: 1 });
  client.batchUpsert('Labor_Logs', [{ id: 'two', hours: 2 }, { id: 'three', hours: 3 }]);
  assert(client.getSnapshot().Labor_Logs.length === 3 && !server.tables.Labor_Logs.length, 'Local writes must precede transport');
  const duration = performance.now() - start;
  assert(duration < 8, 'Local writes must complete in under 8 ms');
  await assert.rejects(client.syncNow(), { message: 'incomplete_write' });
  client.restoreDevice();
  assert(client.getSnapshot().Labor_Logs.length === 3, 'Pending edits lost on reload');
  server.rejectBatch = false;
  await client.syncNow();
  assert.deepEqual([server.tables.Labor_Logs.length, server.actions.filter(action => action === 'upsert_row').length], [3, 1], 'Retry or replay error');
  assert.throws(() => client.upsertRow('Zones', { id: 'test', name: '=1' }), { message: 'invalid_value' });
  tax.logHours({ username: accounts[0].username, date: '2026-07-01', hours: 0.25, category: 'Farm', paid: true });
  await Promise.resolve();
  assert(server.actions.at(-1) === 'upsert_row', 'Background upload never started');
  await client.syncNow();
  assert(server.tables.Labor_Logs.length === 4, 'Concurrent sync sent duplicate writes');
  return duration;
}
async function checkMapZones(tables) {
  for (const hash of ['#map-zones', '#map-zones/27.BR-BLU', '#map-zones/ZONE_3A', '#map-zones/27.BR-BLU?lat=36.03&lng=-94']) assert.equal(await loadView(resolveRoute(hash)), mountView);
  assert(new Set(areas.map(a => a.id)).size === 24 && tables.Zones.every(z => areas.some(a => a.zoneId === z.id)), 'Missing map footprint');
  for (const [id, n, error] of [['DAD_EXCLUSION', 1, 'Invalid block or stage'], ['TREES_N', 1251, 'Enter 0 to 1250']]) assert.throws(() => setCount(id, 'Planted', n), { message: error });
  timed(8, () => stages.forEach((stage, i) => setCount('TREES_N', stage, i === 4 ? 625 : i + 1)), stages.length);
  const base = geometry({ App_Settings: [{ key: 'custom_map_geometry_json', value: '{"center":[36.0141,-94]}' }] }), moved = translateGeometry(base, [36.03, -94]);
  for (const [id, ring] of Object.entries(base.polygons)) assert.deepEqual(moved.polygons[id], ring.map(([x, y]) => [x + (36.03 - base.center[0]), y + (-94 - base.center[1])]));
  assert.throws(() => translateGeometry(base, [91, 0]), /valid map center/);
  saveGeometry(moved, '');
  assert.throws(() => saveGeometry(base, ''), /Saved boundaries changed/);
  const buttons = stages.map(() => ({ badge: {}, setAttribute() {}, querySelector() { return this.badge; } }));
  const fields = { progress: {}, select: { value: 'TREES_N' }, '[data-log]': {}, output: {}, '[data-variety]': {} };
  timed(16, () => patchDrawer({ dataset: { stage: 'Planted' }, querySelector: key => fields[key], querySelectorAll: () => buttons }, client.getSnapshot().Crop_Blocks));
  assert.deepEqual([buttons.map(item => item.badge.textContent), fields.progress], [[1, 2, 3, 4, 625], { value: 625, max: 1250 }], 'Field badges and target');
  assert.deepEqual(['ZONE_1A', 'DAD_EXCLUSION'].map(id => progress(client.getSnapshot().Crop_Blocks, id)), [50, null]);
  toggleWater('IRR_01', 'running');
  assert.throws(() => toggleWater('IRR_02', 'running'), { message: 'Mark North trees 1 idle first.' });
  for (const mode of ['running', 'unclipped']) toggleWater('IRR_01', mode);
  assert.throws(() => toggleWater('IRR_01', 'running'), { message: 'Mark idle before unclipping. Reconnect before running.' });
  await client.syncNow();
  assert.deepEqual([base.center, geometry(tables)], [[36.02255, -94.60875], { ...moved, center: [36.03, -94] }]);
  assert(counts(tables.Crop_Blocks.find(row => row.id === 'TREES_N')).join() === '1,2,3,4,625', 'Crop sync');
  assert(tables.Irrigation_Zones.some(z => z.id === 'IRR_01' && waterState(z).unclipped && z.notes.includes('CSV1A')), 'Camlock sync');
}
async function checkSchedule(tables) {
  const jobs = schedule(client.getSnapshot());
  assert.deepEqual([new Set(jobs.map(job => job.row.id)).size, jobs.filter(job => job.propagation).length, (await import('../src/views/auger-field-card.js')).protocol.length], [jobs.length, 10, 5]);
  assert.deepEqual([...new Set(filterTasks(jobs, { fast: true }).map(j => j.blockCode))].sort(), ['27.CIT-GH', '27.CT-NW1', '27.LS-DRV', '27.LS-FNC', '27.LS-GH', '27.LS-HSE', '27.LS-HUB', '27.LS-POOL', '27.LS-RD', '27.LS-SHOP', '27.PH-POOL']);
  for (const [month, text, n] of [['November', '35–40 PSI', 5], ['June', 'Shear', 19], ['October', 'citrus', 5]]) assert.equal(jobs.filter(j => j.month === month && j.title.includes(text)).length, n);
  assert(jobs.some(job => job.year === 2027 && job.zone === 'ZONE_3B' && job.title.includes('1.36 ac')));
  assert.deepEqual(jobs.filter(job => job.harvestJob).map(job => job.month + job.year), ['December2031']);
  assert(jobs.every(job => job.badge && job.blockCode && job.guide), 'Missing field placement');
  assert.deepEqual(conveyor(jobs).map(({ year, deck, target }) => [deck, target, filterTasks(jobs, { year }).reduce((n, j) => n + j.trees, 0)]), [[60,800,800], [60,1600,800], [42,2400,800], [42,3200,800], [42,4000,800]]);
  const trees = filterTasks(jobs, { year: 2027, season: 'Fall', zone: 'ZONE_1A', status: 'Open', plantingType: 'PRODUCTION', phaseStage: 1, plantingMonth: 'Nov' });
  for (const tree of trees) for (const action of [['check', 2], ['done']]) updateTask(tree.row.id, ...action);
  assert.throws(() => updateTask(trees[0].row.id, 'check', 2), { message: 'Reopen this job first.' });
  assert.equal(conveyor(schedule(client.getSnapshot()))[4].total, 800);
  updateTask('PLAN_2028_PROP_B', 'cuttings', '123');
  await client.syncNow();
  const saved = Object.fromEntries(schedule(tables).map(job => [job.row.id, job]));
  assert(trees.every(tree => saved[tree.row.id].status === 'Done' && saved[tree.row.id].checks[2]) && saved.PLAN_2028_PROP_B.cuttings === '123');
  for (const tree of trees) updateTask(tree.row.id, 'reopen');
  await client.syncNow();
  assert.equal(conveyor(schedule(tables))[4].total, 0);
}
async function checkInventory(tables) {
  assert(inventory.parReport(client.getSnapshot()).items.every(item => item.status === 'UNSET'));
  const par = (stock, min) => inventory.evaluatePar({ on_hand_qty: stock, min_par_qty: min, allocated_21d_qty: 2 });
  for (const value of [null, undefined, '', ' ']) assert([par(value, 60), par(0, value)].every(item => item.status === 'UNSET' && !item.orderQty));
  assert.deepEqual([8, 7, 5, 0].map(q => par(q, 5).status), ['HOLD', 'WATCH', 'REORDER', 'REORDER']);
  setCount('BLUE', 'Planted', 10);
  timed(8, () => inventory.savePicking('BLUE', 1, 4));
  for (const stage of [0, 1]) inventory.moveLiners('BLUE', stage, 6);
  assert.throws(() => inventory.moveLiners('BLUE', 2, 3), { message: 'Set On Hand for #1 pots first.' });
  for (const change of [['POT_1', 'on_hand_qty', 8], ['POT_1', 'min_par_qty', 5], ['POT_1', 'unit_cost_usd', '2.50'], ['POT_3', 'on_hand_qty', 4], [null, 'operating_balance_usd', 102], [null, 'minimum_cash_floor_usd', 100]]) inventory.saveField(...change);
  for (const [stage, qty] of [[2, 3], [3, 2]]) inventory.moveLiners('BLUE', stage, qty);
  assert.partialDeepStrictEqual(logPlantPickup('LEMON', 30, {}, client), { waitingInPotsQty: 30, toReachGoalShort: '0 · All On-Site', mulchVol: { pickedUpCuFt: 0, waitingCuFt: 0, onSitePottingCuFt: 100.2 } });
  assert.partialDeepStrictEqual(logPlantPickup('BLUE_DUKE', 20, { source: 'NURSERY' }, client), { onSiteMotherQty: 20, waitingQty: 20, plantedQty: 0, fullProdGoalQty: 100 });
  const { progressPlan, mulchVol } = logPlantsPlanted('BLUE_DUKE', 5, {}, client);
  assert.partialDeepStrictEqual({ ...progressPlan, cf: mulchVol.pickedUpCuFt.toFixed(1) }, { stagedRatio: '5/20', waitingToPlant: 15, waitingQty: 15, onSiteQty: 20, plantedQty: 5, fullProdGoalQty: 100, goalPlantedPct: 5, cuttingsToHarvest: 88, toReachGoalShort: 'Cut 88', linersToStick: 84, cf: '133.3' });
  assert.partialDeepStrictEqual(logPlantsPlanted('BLUE_DUKE', 95, {}, client), { pickedUpQty: 100, plantedQty: 100, toReachGoalShort: '✓ 100% Planted', progressPlan: { isComplete100: true, cuttingsToHarvest: 0 } });
  const key = { itemCode: 'CT_NW1_MURRAY', blockCode: 'CT-NW1' };
  tables.Crop_Blocks.push({ ...key, id: 'sub1' }, { ...key, blockCode: '27.CT-NW1', id: 'sub2' });
  await client.syncNow();
  const actor = { ...accounts[4], online: true }, source = key.itemCode + '|27.CT-NW1|';
  const [request, hold] = ['REQUEST', 'HOLD'].map(kind => que.createQueItem({ kind, source, request_qty: 99 }, actor));
  const completed = () => que.refreshQue(actor).cards.filter(item => item.completedAt).map(item => item.id);
  const spec = "5' H", row = timed(50, () => publishFarmRowEvaluation({ ...key, spec, plantedQty: 7, matchPct: 50, markDone: true }, actor, client));
  assert.deepEqual([row.completedLock.locked, !tables.Crop_Blocks.at(-1).status, row.spec, row.readyMatchQty, row.toReachGoalShort, ...client.getSnapshot().Crop_Blocks.slice(-2).map(r => counts(r).at(-1))], [true, true, spec, 4, 'Buy 393', 7, 7]);
  for (const av of [false, true]) assert.deepEqual((await import('../src/views/drive-av-view.js')).driveRows(client.getSnapshot(), av).filter(r => r.itemCode === key.itemCode), [row]);
  await client.syncNow();
  assert.deepEqual([resolveCanonicalFarmRow(key, tables), completed()], [row, []]);
  for (const item of [hold, request]) que.recordQueDone(item.id, row, actor);
  await client.syncNow();
  assert.deepEqual(completed(), [request.id]);
  que.completeTag(hold.id, actor);
  assert.deepEqual(completed(), [request.id, hold.id]);
  assert.deepEqual(accounts.map(a => canUnlock(row, a.username)), [true, true, false, false, false]);
  const unlock = user => publishFarmRowEvaluation({ key, unlock: true }, user, client);
  assert.throws(() => unlock(accounts[4]), /evaluator/);
  assert(!unlock(accounts[1]).completedLock.locked);
  const report = inventory.parReport(tables);
  assert.deepEqual([inventory.linerCounts(tables, 'BLUE'), report.items.slice(0, 2).map(row => row.on_hand_qty)], [[0, 3, 1, 2, 0], [5, 2]]);
  assert.deepEqual(report.orders.map(row => [row.id, row.orderQty, row.affordable]), [['POT_1', 1, false]]);
  assert.match(inventory.shoppingList(report), /^#1 pots × 1 [^\n]+\n[^\n]+Short by \$0\.50/);
  const berry = tables.Crop_Blocks.find(row => row.id === 'BLUE');
  assert.deepEqual([inventory.harvestCounts(berry)[1], counts(berry).at(-1), inventory.harvestCounts(berry, '2099-01-01')[1]], [4, 10, 0]);
}
async function checkWoodshop(tables) {
  for (const [i, { id: sku }] of tables.Woodshop_SKUs.entries()) {
    const route = resolveRoute('#manual/' + sku);
    assert(route.public && route.sku === sku && await loadView(route) === reader, 'Public manual-reader route');
    assert(manualPdf(sku).startsWith('%PDF-1.4') && shop.designs[sku].steps.length >= 4);
    assert.equal((await import('node:zlib')).crc32(Buffer.from((await import('../src/ui/qr-svg-generator.js')).manualMatrix(sku).flat())), [2415323688, 1120902284, 3554007983, 2591246030, 2237089702][i], 'Version 5-L QR ' + sku);
  }
  const input = { price: 100, lumber: 20, hardware: 5, carton: 2, minutes: 30, parcel: [24, 12, 6, 10] };
  assert.deepEqual(shop.unitMargin(input), { cogs: 2700, fee: 320, net: 6980, perHour: 13960, percent: 69.8 });
  assert(!shop.parcelCheck(input.parcel).large && shop.parcelCheck([100, 8, 8, 10]).large);
  shop.saveKit(tables.Woodshop_SKUs[0].id, input);
  shop.setPublished(tables.Woodshop_SKUs[0].id, true);
  for (const id of ['CEDAR', 'FASTENERS', 'CARTON']) inventory.saveField(id, 'on_hand_qty', 7);
  shop.recordCompletedBatch(tables.Woodshop_SKUs[0].id, 2, accounts[0].username);
  assert.throws(() => shop.recordCompletedBatch(tables.Woodshop_SKUs[0].id, 1, accounts[0].username), /Not enough CEDAR/);
  await client.syncNow();
  assert.deepEqual(['CEDAR', 'FASTENERS', 'CARTON'].map(id => tables.Containers_Supplies.find(row => row.id === id).quantity), [1, 5, 5]);
  assert.partialDeepStrictEqual(shop.shopData(tables.Woodshop_SKUs[0]), { published: true, on_hand_finished_qty: 2, lastBatch: { builtBy: accounts[0].username } });
  store.addPaidOrder({ ...Object.fromEntries(store.required.map(key => [key, '1'])), id: 'test', Name: 'Test, Buyer', sku: tables.Woodshop_SKUs[0].id, quantity: 1, total: 1, confirmed: true });
  assert.match(store.pirateShipCsv(client.getSnapshot()), /^Name,Company,Address 1,Address 2,City,State,Zip,Country,Email,Phone,Weight \(oz\),Length,Width,Height,Order ID,SKU\r\n"Test, Buyer"/);
  store.fulfill('test', 'TRACK-01');
  assert.throws(() => store.fulfill('test', 'TRACK-01'), /no longer open/);
  await client.syncNow();
  assert(tables.Containers_Supplies.find(row => row.id === 'CARTON').quantity === 4 && shop.shopData(tables.Woodshop_SKUs[0]).on_hand_finished_qty === 1);
  assert.throws(() => store.pirateShipCsv(tables), /no open shipments/);
}
async function checkTax(tables) {
  const input = { date: '2026-07-01', line: '28', amount: 1 };
  const receipt = await (await import('../src/services/receipt-photo-service.js')).uploadReceipt({ jpeg: new Blob([Uint8Array.of(255, 216, 255)]) }, tax.farm, input.date);
  for (const [bucket, detail, photo, project] of [[tax.farm, 'Materials', receipt], [tax.shop, 'Materials', null], [tax.personal, 'House paint', null, tax.projects[0]]]) tax.saveExpense(tax.prepareExpense({ ...input, detail, project, bucket }), photo);
  await client.syncNow();
  assert.throws(() => tax.prepareExpense({ ...input, bucket: tax.farm, detail: 'Waterfall' }), /personal/);
  const funding = total => selfFundingPlan({ Finance_Ledger: tables.Finance_Ledger, Store_Orders: [{ id: 'sale', status: 'Paid', total }, { id: 'pay', status: 'Paid', category: tax.personal, total: 50000 }] });
  assert.deepEqual([1602, 1603, 6003, 12670, 21336, 32003].map(n => funding(n).stages.filter(s => s.status === 'FUNDED_READY').length), [0, 1, 2, 3, 4, 5]);
  const supplies = (await import('../src/core/homestead-master-bom.js')).items;
  assert.deepEqual(supplies.filter(r => r.system === 'TAG_PRINTING').map(row => buyingLimit(row, funding(1603)).badge.slice(0, 7)), [...Array(5).fill('Stage 0'), 'Stage 1']);
  assert.deepEqual(supplies.filter(r => r.id.startsWith('citrus-')).map(r => [r.phaseStage, r.qtyNeeded, r.unit]), [[0, 60, 'pots'], [0, 201, 'cu ft']]);
  const csv = tax.cpaCsv(tables, 2026);
  assert(!/PERSONAL_HOMESTEAD|House paint|pool pit/i.test(csv) && [tax.farm, tax.shop, 'drive.google.com/file/d/photo', '0.25'].every(token => csv.includes(token)));
  assert.deepEqual(tax.taxReport(tables, 2026).business.map(row => row.bucket), [tax.farm, tax.shop]);
}
async function checkClient() {
  const login = { username: 'bpston_collyge', passcode: crypto.randomUUID(), url: validateEndpoint() };
  const server = { tables: Object.fromEntries(Object.keys(blueprint()).map(tab => [tab, []])), rejectBatch: true, actions: [] };
  Object.defineProperty(globalThis, 'localStorage', { value: new TestStorage(), configurable: true });
  globalThis.fetch = fakeTransport(server, login);
  client.workOffline();
  client.upsertRow('Zones', { id: 'preview', name: 'Local only' });
  assert(server.actions.length === 0, 'Preview contacted Sheets');
  await client.signIn(login);
  assert(server.tables.Zones.length === 8 && server.tables.Schedule_Tasks.length && countPlants(client.getSnapshot().Crop_Blocks).production === 6108, 'Seed sync');
  await client.signIn(login);
  await assert.rejects(householdRequest('household_status', { username: 'dylan_collyge' }), { message: 'unauthorized' });
  const duration = await checkQueue(server);
  for (const verify of [checkMapZones, checkSchedule, checkInventory, checkWoodshop, checkTax]) await verify(server.tables);
  for (const p of agro.plants) agro.record({ type: 'ph', id: p.id, date: '2025-01-01', ph: p.phMin }, accounts[0].username);
  const feed = { type: 'feed', id: 'BLUE_DUKE', date: '2025-05-01', member: accounts[1].username, product: 'Test', rate: '1 unit' };
  assert(agro.weekTask(agro.plantGuide(feed.id)[0], feed.date, []).due);
  agro.record(feed, accounts[0].username);
  const toggle = (p, type) => farmPhotos({ App_Settings: [{ key: photoKey, value: JSON.stringify({ [p.id]: review(p, { type }, accounts[0].username) }) }] })[0];
  const photo = 'https://drive.google.com/file/d/photo/view', live = farmPhotos(), hero = placed(live, 'HOME_HERO'), pending = toggle(hero, 'unpublish');
  assert(live.length === 13 && live.every(p => p.hasBundledAsset && p.status === 'APPROVED' && mediaSources(p)[0] === p.src));
  assert.throws(() => review(hero, { type: 'approve' }, accounts[2].username), /restricted/);
  appendService({ id: 'tractor', kind: 'Service', user: accounts[0].username, notes: 'Auger', date: '2025-03-01', hours: 45, interval: 5, days: 7 }, photo);
  await agro.syncAgronomy();
  const entries = serviceLogs(server.tables);
  assert.partialDeepStrictEqual(serviceSummary(entries, '2025-03-01'), { target: 50, last: '2025-03-01', schedule: '2025-03-08', due: false });
  assert(serviceSummary(entries, '2025-03-08').due && entries[0].photo === photo);
  assert.deepEqual(mediaSources({ ...placed(live, '27.LS-DRV'), driveUrl: photo }), ['https://drive.google.com/thumbnail?id=photo&sz=w2048']);
  const [applied, ...tests] = agro.readLogs(server.tables);
  assert.deepEqual([applied, ...tests.map(r => [r.id, r.ph])], [{ ...feed, user: accounts[0].username }, ...agro.plants.map(p => [p.id, p.phMin]).reverse()]);
  assert(!agro.weekTask(agro.plantGuide(feed.id)[0], feed.date, [applied]).due);
  await Promise.all(['product', 'Woodshop_SKUs', 'Zones', 'Schedule_Tasks'].map(folderKey => client.uploadPhotoToDrive({ folderKey, fileName: folderKey + '.jpg', mimeType: 'image/jpeg', base64: '/9j/' })));
  assert.deepEqual([pending.status, ...mediaSources(placed([toggle(pending, 'approve')], 'HOME_HERO'))], ['PENDING', './assets/homestead-vision.jpg']);
  assert.deepEqual([(await client.fetchPublicManual('TEST')).query, (await client.fetchPublicCatalog()).query], ['public_manual', 'public_catalog']);
  const [admin, , jeff, karen] = accounts, targets = ['BLUE_DUKE|27.BR-BLU', 'BLACK_NATCHEZ|27.BR-BLK'];
  await client.signIn(Object.assign(login, { username: admin.username }));
  assignOwners(admin, client, targets, karen.username);
  assert(targets.every(key => resolveCanonicalFarmRow(key, client.getSnapshot()).ownerUsername === karen.username));
  setAccess(admin, client, 'role', 'Parent Partner', 'view_que', 'N');
  assert([jeff, karen].every(user => !resolveRoute('#que', user.username)));
  setAccess(admin, client, 'user', jeff.username, 'view_que', 'Y');
  assert(resolveRoute('#que', jeff.username) && !resolveRoute('#que', karen.username));
  assert.throws(() => setAccess(admin, client, 'user', jeff.username, 'household_banking_vault', 'Y'), /cannot be changed/);
  await client.syncNow();
  client.signOut();
  assert(!client.getSnapshot(), 'Sign out retained active data');
  return duration;
}
const white = /(?:body|main|section|article|form|div|page|wrapper|workspace|\.cfo-[\w-]+|root)[^{};]*\{[^{}]*\bbackground(?:-color)?\s*:\s*#(?:fff|ffffff|fffdf6)\b/i;
const green = /(?:button|primary|submit)[^{}]*\{[^{}]*background(?:-color)?\s*:[^;}]*#(?:14532d|166534|198754|0f5132)\b/i;
const legacy = source => [white, green].some(pattern => pattern.test(source.replace(/<(button|input|main|section|article|form|div)\b([^>]*\bstyle=[^>]*)>/gi, '$1 $2{$2}')));
assert(['.page{background:#fff}', 'body { background: #ffffff }', '<section style="background:#fff">', '.cfo-guide{background:#fffdf6}'].every(legacy));
assert(['14532d', '166534', '198754', '0f5132'].every(hex => legacy('button[type=submit]{background:#' + hex + '}') && legacy('<button style="background:#' + hex + '">')));
assert(!legacy('.page{background:#121217;color:#fff}.badge{background:#166534}.qr{background:#fff}'));
for (const file of filesUnder('src')) assert.doesNotMatch(read(file), /36\.0141|persimmon/i, file + ' stale planting data');
for (const file of filesUnder('src/views')) assert(!legacy(read(file)), file + ' legacy workspace colors');
assert.deepEqual(['timbers', 'stiffeners', 'deadmen', 'screws', 'stringers', 'treads', 'rails', 'handrails', 'stone', 'drain'].map(k => parseInt(phases.find(p => p.code === '27.PH-EARTH').items[k], 10)), [96, 26, 18, 650, 5, 12, 4, 4, 768, 150]);
assert.deepEqual(fillEstimate(), { area: 2048, compacted: 7168, loose: 8960, yards: 8960/27, select: 7680, selectYards: 7680/27, loads: 19, cap: 1230, tons: 64, reserve: 50 });
assert.deepEqual([1, 5].map(lift => fillEstimate(lift).loose), [2560, 12800]);
for (const invalid of [0.9, 5.1, NaN]) assert.throws(() => fillEstimate(invalid), /lift/);
assert.deepEqual(accounts.map(a => [a.username, a.role]), ['dylan', 'clarissa', 'jeff', 'karen', 'boston'].map(name => [name + '_collyge', 'FULL_APP_EQUAL']));
for (const test of [isHouseholdFinanceAuthorized, u => canAccess(u, 'household_banking_vault')]) assert.deepEqual([...accounts.map(a => a.username), 'bpston_collyge', 'unknown', null].filter(test), ['dylan_collyge', 'clarissa_collyge']);
assert(normalizeUsername('bpston_collyge') === 'boston_collyge', 'Missing Boston alias');
assert.throws(() => normalizeUsername('unknown'), { message: 'invalid_member' });
for (const url of ['https://example.invalid/exec', validateEndpoint() + '?redirect=true']) assert.throws(() => validateEndpoint(url), { message: 'invalid_endpoint' });
const { Crop_Blocks: blocks, Containers_Supplies: stock, Irrigation_Zones: water, ...rest } = blueprint();
const rows = listCanonicalFarmRows({ ...rest, Crop_Blocks: blocks });
assert.deepEqual(['PRODUCTION', 'LANDSCAPE'].map(type => [agro.plants.filter(p => p.plantingType === type).length, agro.quantity(type)]), [[79, 6108], [55, 2198]]);
const beds = rows.filter(r => r.plantingType === 'LANDSCAPE');
assert.deepEqual([rows.length, new Set(rows.map(farmKey)).size, rows.filter(r => r.plantingType === 'WOODSHOP').length, new Set(beds.map(r => r.name)).size], [139, 139, 5, 55]);
assert.deepEqual([...new Map(beds.map(r => [r.blockCode, r.bedLengthFt])).values()].sort((a, b) => a - b), [120, 130, 200, 260, 270, 410, 860, 1350]);
assert(rows.every(r => r.pickedUpQty === 0 && r.plantedQty === 0 && r.maxGoalQty === r.targetQty && r.fullProdGoalQty === r.maxGoalQty && r.onSiteQty === 0 && r.waitingQty === 0 && r.toReachGoalShort === r.progressPlan.toReachGoalShort && typeof r.canPropagate === 'boolean'), 'Fresh goals and actual counts');
const { byPhase, byBlock } = (await import('../src/core/mulch-calculator-engine.js')).summarizeMulchByBlockAndPhase(rows);
assert.partialDeepStrictEqual(byBlock['27.CIT-GH'], { pickedUpCuFt: 0, maxGoalCuFt: 0, ringCuFt: 0, stripCuFt: 0, onSitePottingCuFt: 0, maxGoalPottingCuFt: 200.4, pottingMediaCuYd: 200.4 / 27 });
assert.deepEqual(rows.filter(r => r.isPottedContainerCrop).map(r => [r.itemCode, r.finalPotGallons, r.mulchVol.pottingMediaCuFt, r.toReachGoalShort]), [['LEMON', 25, 100.2, 'Buy Mothers / Cut 33'], ['LIME', 25, 66.8, 'Buy Mothers / Cut 22'], ['CALAMONDIN', 25, 33.4, 'Buy Mothers / Cut 11']]);
assert.deepEqual(['ringCuFt', 'stripCuFt'].map(k => Math.round(byPhase['PRODUCTION:0'][k] + byPhase['PRODUCTION:1'][k])), [9875, 11551]);
const chores = ['MOWING', 'WEEDING', 'FERTILIZER'].map(type => ({ type, scope: 'BLOCK', targetKey: '28.OR-APL', minutes: 140, amountUsd: 140 }));
const ledger = (await import('../src/engine/plant-profitability-engine.js')).profitability(rows.map(r => ({ ...r, plantedQty: r.targetQty })), [], chores);
assert.partialDeepStrictEqual(ledger.find(r => r.itemCode === 'APPLE_GALA'), { mowingMin: 20, weedingMin: 20, totalMaterialCost: 20, costPerPlant: 1.6, profitPerLaborHour: -48 });
assert.doesNotMatch(JSON.stringify([agro.plants, rows]), /persimmon/i);
for (const a of areas) assert.equal(agro.plants.filter(p => p.area === a).reduce((n, p) => n + p.qty, 0), a.quantity, a.code);
assert(blocks.every(b => b.zone_id !== 'DAD_EXCLUSION' && agro.plantGuide(b.id).reduce((n, p) => n + p.qty, 0) === b.quantity), 'Block exclusion and allocation');
for (const p of agro.plants) {
  assert(rows.some(r => r.itemCode === p.id && r.blockCode === p.blockCode && r.maxGoalQty === p.maxGoalQty && p.maxGoalQty === p.qty && r.name === p.name && r.plantingType === p.category && r.phaseStage === p.phaseStage && r.wholesaleContSize && r.inRowSpacingFt > 0 && (p.blockCode === '27.CIT-GH' ? r.mulchDepthIn === 0 : r.mulchDepthIn > 0) && r.emitterSpec), p.id);
  assert(p.whereToPlant && p.spacing && p.rowLayout && p.mowerDeck && p.phMin < p.phMax && p.processSteps.length === 6 && p.processSteps.every(s => s.stage && s.task), p.id);
  assert(Array.isArray(p.weeklyFertilityPlan) && p.weeklyFertilityPlan.length === 6 && agro.programFor(p, 'active')?.npk, p.id);
  assert.deepEqual([p.phMin - .1, p.phMin, p.phMax, p.phMax + .1].map(x => agro.phStatus(p, x).inRange), [false, true, true, false]);
}
assert.deepEqual([countPlants(blocks), plantTotals, resolveZone('27.BR-FIG').lot.quantity, rows.filter(r => r.staggerWave === 'CONIFER').reduce((n, r) => n + r.targetQty, 0)], [{ production: 6108, ornamental: 2198 }, { trees: 4000, landscape: 2198, all: 8306 }, 45, 4000]);
assert.deepEqual(rest.Zones.map(z => blocks.reduce((n, row) => row.zone_id === z.id ? n + row.quantity : n, 0)), [1250, 1513, 60, 180, 0, 355, 2750, 2198], 'Zone counts');
assert(water.length === 12 && water.every((row, i) => row.schedule.startsWith('Sequential ' + (i + 1) + ' of 12')), 'Irrigation sequence');
assert(stock.length === 8 && stock.every(r => r.quantity == null && r.par === (r.id === 'POT_20' ? 60 : null)), 'Initial stock / par');
assert.deepEqual([Object.keys(rest).length, rest.Zones.length, rest.Woodshop_SKUs.length, rest.Finance_Ledger.length], [8, 8, 5, 0], 'Blueprint tables');
const localMs = await withGlobals(checkClient, ['localStorage', 'fetch']);
assert.deepEqual(workspaces.map(r => [r.id, r.title, Boolean(r.public)]), contracts.map(([id, , title]) => [id, title, false]));
await Promise.all(workspaces.map(async (route, i) => {
  if (route.id === 'farm-brain') assert.equal(await route.load(), await import('../src/views/farm-brain-assistant.js'));
  else checkLoader(route, contracts[i][1]);
  assert(resolveRoute('#' + route.id) === route && await loadView(route), 'Invalid workspace ' + route.id);
}));
const [manual, storefront, tree] = ['#manual/A-01', '#shop', '#agronomy/TREES_N'].map(hash => resolveRoute(hash));
assert(manual?.public && manual.sku === 'A-01' && storefront?.public, 'Invalid public routes');
for (const [route, view] of [[manual, 'manual-reader'], [storefront, 'storefront']]) checkLoader(route, view);
for (const [alias, id] of [['shop', 'storefront'], ['av', 'drive-mode']]) assert.equal(await loadView(resolveRoute('#' + alias)), await loadView(resolveRoute('#' + id)));
assert(!resolveRoute('#manual/../private') && !resolveRoute('#home') && !resolveRoute('#home?tag=wrong') && !resolveRoute('#household-banking', 'bpston_collyge'), 'Unexpected route');
assert.match(agro.countdown(agro.plantGuide(tree.plantId)[0], '2025-03-31', '2025-04-01'), /2030-12-01/);
assert((await Promise.all(['household-banking', 'table-management', 'docks', 'av'].map(id => loadView(resolveRoute('#' + id, accounts[0].username))))).every(Boolean));
checkMarkup(visibleWorkspaces(accounts[0].username));
const checking = [1, 2, 3].map(n => ({ account_id: 'test' + n, last4: String(n).padStart(4, '0'), starting_balance: n }));
const bill = { bill_id: 'test', name: 'Fixture', due_day: 1, expected_amount: 2, expected_account_last4: checking[0].last4 };
const plan = parsePlan(JSON.stringify({ Household_Accounts: checking, Household_Bills: [bill] }));
const transactions = await parseArvestCsv('Date,Description,Amount\n1/2/2027,Fixture,-2\n1/2/2027,Fixture,-2', checking[1].last4);
const [match] = autoMatch({ ...plan, transactions }, '2027-01').bills;
assert(transactions.length === 1 && match.paid_status === 'AUTO_MATCHED' && /Wrong account/.test(match.mismatch_note));
const [low, safe] = projectLedger(plan, '2027-01-01').accounts;
assert(low.days.length === 31 && low.min31DayBalance === -1 && low.availableToSpend === 0 && low.status.includes('BELOW FLOOR') && safe.status === 'SAFE');
assert.deepEqual(await Promise.all([async () => ({ mountView }), async () => { throw TypeError('Failed to fetch dynamically imported module'); }].map(load => loadView({ load }))), [mountView, null]);
assert.deepEqual([nextValue('1.2', '.'), nextValue('123', '⌫'), nextValue('', '.')], ['1.2', '12', '0.']);
assert.deepEqual(timed(8, () => ['spec', 'plantedQty', 'matchPct', 'soilPh', 'avNote'].map(nextField)), ['plantedQty', 'matchPct', 'soilPh', 'avNote', 'markDone']);
const grid = new EventTarget(), output = { value: '' }, down = Object.assign(new Event('pointerdown'), { isPrimary: true, button: 0 });
bindKeys(grid, output);
const start = performance.now();
for (let i = 0; i < 10000; i++) {
  grid.textContent = i % 2 ? '⌫' : '8';
  grid.dispatchEvent(down);
  assert(output.value === (i % 2 ? '' : '8'), 'Incorrect keypad input');
}
const average = (performance.now() - start) / 10000;
assert(average < 8, 'Slow keypad input');
const summary = `${checkViews()} modules | ${workspaces.length} workspaces | keypad logic mean ${average.toFixed(5)} ms`;
for (const verify of [checkWorker, (await import('./copy-release-status.mjs')).checkClipboard]) await verify();
await withGlobals(checkUpdates, ['location', 'caches', 'fetch']);
for (const p of agro.plants) assert.equal(resolveZone(resolveRoute('#map-zones/' + p.blockCode)?.zoneCode)?.areas[0], p.area, 'Missing registry code ' + p.blockCode);
const elapsed = performance.now() - started;
assert(elapsed < 4000, 'All-module smoke exceeded 4 seconds');
console.log(`Smoke passed | ${summary} | local writes + read ${localMs.toFixed(2)} ms | total ${elapsed.toFixed(1)} ms`);
