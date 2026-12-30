import { plantingZones } from '../core/planting-zones.js';
import { hydraulics } from '../core/farm-survey.js';
import { plants } from './agronomy-lifecycle-engine.js';

const round = (n, digits = 1) => Number(n.toFixed(digits));
const order = ft => Math.ceil(ft * 1.05 / 16);
export const beds = ['N', 'SE', 'DRV'];
export const blocks = Object.keys(plantingZones).filter(id => plantingZones[id].width);
const bedNames = { N: 'North Bed', SE: 'SE Bed', DRV: 'Curved Drive' };
export const areaName = id => bedNames[id] ?? 'Block ' + id.slice(1);

export function wallCuts(length, north = false, starterBlock = false) {
  const starter = north ? 8 : 0;
  const run = Math.round(length * 10) - starter * 10;
  let full = Math.floor(run / 160);
  let tail = run % 160;
  // Keep the seven matching 10-foot South cuts in the Block 1 shop batch.
  const split = tail > 0 && tail < (starterBlock && !north ? 60 : 40);
  if (split) {
    full -= 1;
    tail += 60;
  }
  return { starter, full, mid: split ? 10 : 0, tail: tail / 10 };
}

function jointCount(wall) {
  return wall.full + Number(!!wall.starter) + Number(!!wall.mid) + Number(!!wall.tail) - 1;
}

function lumber(length, width, south, north) {
  const netBoardFt = round(width ? 2 * length + 2 * width : length);
  const sides = width ? 2 : 1;
  const splices16in = sides * Math.max(0, Math.ceil(length / 16) - 1);
  const joints = jointCount(south) + (north ? jointCount(north) : 0);
  return {
    netBoardFt, netBoards16: round(netBoardFt / 16, 2), orderBoards16: order(netBoardFt),
    splices16in, spliceScrews: splices16in * 8, joints, jointScrews: joints * 8,
    corners2x2: width ? 4 : 0, cornerScrews: width ? 16 : 0,
    caps: width ? 2 : 0, cClampStakes: Math.ceil(netBoardFt / 4),
    south, north, uncut: south.full + (north?.full ?? 0)
  };
}

export function fieldBuild(zone, row, name) {
  const { id, length, spacing, qty } = row;
  const width = plantingZones[zone].width / 12;
  const bushes = Math.floor(length / spacing);
  // Three surveyed rows have one more possible station than the approved planting plan.
  return {
    id, name, zone, length, spacing, bushes, plants: qty, risers4in: qty,
    polyHalfInFt: round(length + 6), mulchCuYd: round(length * width * (4 / 12) / 27, 2),
    mulch: zone === 'B1' || zone === 'B3C' ? 'Acid Pine Bark' : 'Hardwood Mulch',
    ...lumber(length, width, wallCuts(length, false, zone === 'B1'), wallCuts(length, true))
  };
}

export function bedBuild(zone, parts) {
  const { length, valves } = plantingZones[zone];
  const orbit = valves.reduce((n, valve) => n + hydraulics[valve - 1][3], 0);
  return {
    id: zone, zone, name: areaName(zone), length, plants: sum(parts, 'fullGoal'),
    orbit, polyHalfInFt: length, mulchCuYd: round(length * 4 / 81), mulch: 'Hardwood Mulch',
    ...lumber(length, 0, wallCuts(length), null)
  };
}

function sum(rows, key) {
  return round(rows.reduce((n, r) => n + r[key], 0), 2);
}

export function totals(rows) {
  const fields = ['length', 'plants', 'netBoardFt', 'splices16in', 'spliceScrews', 'joints', 'jointScrews',
    'caps', 'corners2x2', 'cornerScrews', 'cClampStakes', 'polyHalfInFt', 'mulchCuYd', 'uncut'];
  const total = Object.fromEntries(fields.map(key => [key, sum(rows, key)]));
  const landscape = !total.caps;
  const wallBoards = landscape ? sum(rows, 'orderBoards16') : order(total.netBoardFt);
  const spliceBoards = Math.ceil(total.splices16in / 12);
  const barkBudget = rows[0].zone === 'B1' && rows.length === 10 ? 40.08 : total.mulchCuYd;
  return {
    ...total, landscape, wallBoards, spliceBoards, budget: wallBoards + spliceBoards, barkBudget,
    risers: sum(rows, landscape ? 'orbit' : 'risers4in'), mulch: rows[0].mulch
  };
}

export function areaRows(zone) {
  if (zone === 'beds') return beds.flatMap(areaRows);
  const parts = plants.flatMap(plant => plant.allocations
    .filter(part => part.zone === zone).map(part => ({ ...part, name: plant.name })));
  if (beds.includes(zone)) return [bedBuild(zone, parts)];
  return parts.flatMap(part => part.rows.map(row => fieldBuild(zone, row, part.name)))
    .sort((a, b) => a.id.localeCompare(b.id));
}

// Fortieths of an inch preserve both decimal-foot lengths and the 1/8" kerf.
// Paired starters require an extra kerf of stock, called out on the sheet.
function stockCount(pieces, paired) {
  const free = [];
  for (const piece of pieces) {
    const size = paired && piece === 96 ? 3840 : Math.round(piece * 40) + 5;
    const slot = free.findIndex(space => space >= size);
    if (slot < 0) free.push(7680 - size);
    else free[slot] -= size;
  }
  return free.length;
}

export function shopBatch(rows, total) {
  const walls = rows.flatMap(row => [row.south, row.north]).filter(Boolean);
  const width = plantingZones[rows[0].zone].width;
  const starters = walls.filter(w => w.starter).length;
  const mids = walls.filter(w => w.mid).length;
  const tails = walls.filter(w => w.tail).map(w => w.tail * 12);
  const spliceCuts = Math.ceil((total.joints + 1) / 4) * 4;
  const pieces = [...Array(starters).fill(96), ...Array(mids).fill(120), ...tails,
    ...Array(total.caps).fill(width), ...Array(spliceCuts).fill(15.875)].sort((a, b) => b - a);
  const shop = stockCount(pieces, true);
  const nested = total.uncut + shop;
  return {
    starters, mids, tails: tails.length, width, spliceCuts, shop, nested,
    standardShop: stockCount(pieces, false), spare: total.budget - nested,
    balusters: Math.ceil(total.corners2x2 / 6)
  };
}
