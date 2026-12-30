import { lengths } from './farm-survey.js';

function zone(name, color, valves, centers, width, length) {
  return { name, color, valves, centers, width, length };
}

export const plantingZones = {
  B1: zone('Block 1 · Starter Blueberries', '#74a7ff', [3], 9.5, 30),
  B2: zone('Block 2 · Bush Cherries & Bush Fruits', '#ff91a6', [12], 10, 30),
  B3A: zone('Block 3A · Blackberries', '#c29aff', [6, 7], 9, 24),
  B3B: zone('Block 3B · Grapes & Muscadines', '#a6d65d', [8], 9, 24),
  B3C: zone('Block 3C · Expansion Blueberries', '#56dbfa', [10], 9.5, 30),
  B3D: zone('Block 3D · Raspberries', '#ff87de', [11], 9, 24),
  PAD: zone('Citrus Bush Pad', '#ffb65c', [1, 2, 4]),
  N: zone('North Roadside Bed', '#ffea74', [5, 9], null, null, 679),
  SE: zone('SE Roadside Bed', '#62e6bb', [14, 15, 16], null, null, 913),
  DRV: zone('Curved Driveway Bed', '#ffa780', [13], null, null, 364)
};

export function allocationTotal(parts) {
  return parts.reduce((total, part) => total + part.fullGoal, 0);
}

export function fieldRows(zone, start, counts, spacing) {
  const rows = counts.map((qty, index) => ({
    id: zone.slice(0, 2) + '-R' + String(start + index).padStart(2, '0'), qty, spacing,
    length: lengths[zone.slice(0, 2)][start + index - 1]
  }));
  return { zone, rows, fullGoal: counts.reduce((total, n) => total + n, 0) };
}

export function bedParts(tier, counts) {
  return ['N', 'SE', 'DRV'].map((zone, index) => ({ zone, tier, spacing: 4.5 - tier, fullGoal: counts[index] }));
}
