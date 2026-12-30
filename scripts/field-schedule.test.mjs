import test from 'node:test';
import assert from 'node:assert/strict';
import { blueprint, hydratePlan } from '../src/core/seed-blueprint-data.js';
import { plants } from '../src/engine/agronomy-lifecycle-engine.js';
import { resolveCanonicalFarmRow } from '../src/engine/canonical-farm-row.js';
import { logZoneChange } from '../src/engine/dynamic-cutting-engine.js';
import { adjustPlants, funnel, rollup } from '../src/engine/plant-funnel.js';
import { clusters, hydraulics, landmarks, shapes } from '../src/core/farm-survey.js';
import { plantingZones } from '../src/core/planting-zones.js';
import { accounts } from '../src/core/family-auth.js';
import { staking } from '../src/ui/drive-zone-map.js';

const parts = plants.flatMap(p => p.allocations);
const field = parts.flatMap(p => p.rows ?? []);
const totals = rows => rollup(rows).fullGoal;

test('104 unique varieties, 81 field rows and three exact bed allocations', () => {
  assert.equal(new Set(plants.map(p => p.id)).size, 104);
  assert.equal(plants.length, 104);
  assert.doesNotMatch(plants.map(p => [p.name, p.id, p.cropGroup].join(' ')).join(' '), /tree|conifer|orchard/i);
  assert.deepEqual(Object.keys(plantingZones).map(id => totals(parts.filter(p => p.zone === id))),
    [320,395,846,180,263,224,190,917,1233,491]);
  assert.deepEqual([1,2,3].map(t => totals(parts.filter(p => p.tier === t))), [558,781,1302]);
  assert.equal(totals(parts), 5059);
  assert.equal(field.length, 81);
  assert.equal(new Set(field.map(r => r.id)).size, 81);
  assert.equal(field.reduce((n, row) => n + row.qty, 0), 2228);
  assert(field.every(r => r.length >= (r.qty - 1) * r.spacing));
  assert.equal(field.find(r => r.id === 'B2-R07').qty, 16);
  assert.equal(field.find(r => r.id === 'B3-R47').length, 30.6);
  for (const part of parts.filter(p => p.rows)) {
    assert.match(staking(part), /7\.0' \(84"\) clear lane/);
    assert.match(staking(part), plantingZones[part.zone].width === 30 ? /32" outside.*116"/ : /26" outside.*110"/);
  }
});

test('Survey covers all clusters, valves, landmarks and the well origin', () => {
  assert.equal(Object.keys(shapes).length, 12);
  assert.deepEqual(landmarks[0].slice(1), [36.0221,-94.6095806,331.48,0,0]);
  assert.equal(landmarks.length, 7);
  assert.equal(Object.keys(clusters).length, 7);
  const ids = Object.values(plantingZones).flatMap(z => z.valves).sort((a, b) => a - b);
  assert.deepEqual(ids, Array.from({ length: 16 }, (_, i) => i + 1));
  assert.deepEqual(hydraulics.map(r => r[0]), ids);
  assert(hydraulics.every(r => clusters[r[1]] && r[7] > r[8] && r[9] > 0));
  assert.deepEqual(hydratePlan({ ...blueprint(), Irrigation_Zones: [{ id: 'IRR_01' }] }).Irrigation_Zones.map(r => r.id),
    ids.map(n => 'Z' + n));
});

function fixture(itemCode) {
  const tables = structuredClone(blueprint());
  const state = {
    getSnapshot: () => tables,
    upsertRow(table, row) {
      assert.equal(table, 'App_Settings');
      tables[table] = [...tables[table].filter(r => r.key !== row.key), row];
    }
  };
  const read = () => resolveCanonicalFarmRow({ itemCode }, structuredClone(tables));
  function log(action, delta, zone = '', user = accounts[0]) {
    logZoneChange(read(), { action, delta, zone }, user, state);
    return read().funnel;
  }
  return { read, log };
}

test('Pickup, planting, rooting, losses and completion survive Sheets serialization', () => {
  const { read, log } = fixture('LEMON');
  assert.equal(read().funnel.plantedLabel, '0');
  assert.equal(log('bought', 40).stillNeed, 40);
  assert.equal(log('bought', 20).onHand, 60);
  assert.equal(log('planted', 20).plantedLabel, '20/60');
  assert.equal(log('cuttingsRooting', 30).stillNeed, 20);
  assert.equal(log('dead', 2).onHand, 38);
  assert.equal(read().progressPlan.cuttingsToHarvest, 22);
  assert.equal(log('rooted', 22).cuttingsRooting, 8);
  assert.equal(log('planted', 60).plantedLabel, '80/80');
  assert(read().progressPlan.isComplete100);
  assert.equal(log('lostPlanted', 2).plantedLabel, '78/78');
  assert.equal(log('lostPlanted', -2).seasonLabel, '80/80');
  assert.throws(() => log('planted', 1), /Insufficient/);
  assert.throws(() => log('dead', 1), /Insufficient/);
  assert.throws(() => log('rooted', 9), /Insufficient/);
  assert.throws(() => log('bought', 1, '', { ...accounts[0], preview: true }), /edit access/);
});

test('Duke rolls up both zones once, with local corrections and no phantom pickups', () => {
  const { read, log } = fixture('BLUE_DUKE');
  assert.deepEqual(read().allocations.map(p => p.fullGoal), [62,61]);
  assert.equal(read().funnel.fullGoal, 123);
  assert.equal(log('bought', 80).stillNeed, 43);
  assert.deepEqual(read().allocations.map(p => p.liveGot), [62,18]);
  assert.equal(log('bought', -8, 'B3C').liveGot, 72);
  assert.throws(() => log('planted', 11, 'B3C'), /Insufficient/);
  assert.throws(() => log('bought', 1.5), /whole number/);
  assert.throws(() => adjustPlants([funnel({ fullGoal: 1 })], 'bogus', 1));
});
