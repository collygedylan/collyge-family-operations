import test from 'node:test';
import assert from 'node:assert/strict';
import { areaRows, blocks, shopBatch, totals, wallCuts } from '../src/engine/drive-build.js';

const starter = areaRows('B1');

test('Duke through Patriot retain both surveyed splits and round orders by block', () => {
  const expected = [
    [[62,252,514,34],[63,256,522,35],[64,260.2,530.4,35],[65,264.2,538.4,36],[66,266.8,543.6,36]],
    [[61,249.9,509.8,34],[57,234.2,478.4,32],[53,216.8,443.6,30],[49,198.1,406.2,27],[43,179.3,368.6,25]]
  ];
  for (const [i, rows] of [starter, areaRows('B3C')].entries()) {
    for (const [j, values] of expected[i].entries()) {
      const t = totals(rows.slice(j * 2, j * 2 + 2));
      assert.deepEqual([t.plants,t.length,t.netBoardFt,t.wallBoards], values);
    }
  }
  assert.partialDeepStrictEqual(starter[0], { id: 'B1-R01', bushes: 31, length: 125.5, netBoardFt: 256,
    netBoards16: 16, orderBoards16: 17, splices16in: 14, spliceScrews: 112, corners2x2: 4, cornerScrews: 16,
    cClampStakes: 64, polyHalfInFt: 131.5, risers4in: 31, mulchCuYd: 3.87 });
  assert.partialDeepStrictEqual(starter[1], { id: 'B1-R02', bushes: 31, length: 126.5, netBoardFt: 258 });
  assert.partialDeepStrictEqual(totals(areaRows('B3A').slice(2, 4)), { plants: 137, length: 416.5, netBoardFt: 841, wallBoards: 56 });
});

test('Block 1 separates minimum budget, staggered joints and actual rounded mulch from allowance', () => {
  const t = totals(starter);
  assert.partialDeepStrictEqual(t, { plants: 320, length: 1299.2, netBoardFt: 2648.4, wallBoards: 174,
    spliceBoards: 13, budget: 187, caps: 20, corners2x2: 40, cornerScrews: 160, splices16in: 154,
    joints: 157, jointScrews: 1256, cClampStakes: 667, polyHalfInFt: 1359.2, risers: 320,
    barkBudget: 40.08, mulchCuYd: 40.09, uncut: 140 });
  assert.deepEqual(shopBatch(starter, t), { starters: 10, mids: 7, tails: 20, width: 30, spliceCuts: 160,
    shop: 40, nested: 180, standardShop: 41, spare: 7, balusters: 7 });
  assert(starter.every(r => r.south.full === 7 && r.north.full === 7));
  assert.equal(starter[3].south.tail, 6.5);
  assert.equal(starter[0].north.tail, 5.5);
});

function checkWall(wall, length) {
  const pieces = [wall.starter, ...Array(wall.full).fill(16), wall.mid, wall.tail].filter(Boolean);
  assert(pieces.every(ft => ft >= 4 && ft <= 16));
  assert.equal(pieces.reduce((n, ft) => n + Math.round(ft * 10), 0), Math.round(length * 10));
  return pieces.length - 1;
}

test('No short tails on all 81 rows or exact boundary cases, including North stagger', () => {
  assert.equal(wallCuts(36).tail, 4);
  assert.equal(wallCuts(35.9).mid, 10);
  assert.equal(wallCuts(32).tail, 0);
  assert.equal(wallCuts(40, true).tail, 0);
  const rows = blocks.flatMap(areaRows);
  assert.equal(rows.length, 81);
  for (const row of rows) {
    assert.equal(row.north.starter, 8);
    assert.equal(checkWall(row.south, row.length) + checkWall(row.north, row.length), row.joints);
    assert.equal(row.bushes, Math.floor(row.length / row.spacing));
    assert.equal(row.risers4in, row.plants);
  }
  assert.deepEqual(rows.filter(r => r.bushes !== r.plants).map(r => r.id), ['B3-R12','B3-R34','B3-R46']);
  const field = totals(rows);
  assert.partialDeepStrictEqual(field, { plants: 2228, risers: 2228, netBoardFt: 19142.6, wallBoards: 1257 });
  const beds = areaRows('beds');
  assert.deepEqual(beds.map(r => [r.length,r.orderBoards16,r.splices16in,r.cClampStakes,r.orbit,r.mulchCuYd]),
    [[679,45,42,170,68,33.5],[913,60,57,229,91,45.1],[364,24,22,91,36,18]]);
  for (const bed of beds) assert.equal(checkWall(bed.south, bed.length), bed.splices16in);
  assert.partialDeepStrictEqual(totals(beds), { plants: 2641, wallBoards: 129, risers: 195 });
  assert.equal(totals(beds).wallBoards + field.wallBoards, 1386);
});
