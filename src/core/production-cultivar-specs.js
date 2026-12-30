import { allocationTotal, fieldRows, plantingZones } from './planting-zones.js';

export const productionPhases = {
  0: 'Fast Cash Ignition',
  1: '2027 Wave 1'
};

const chips = 'Arborist Hardwood Chips';
const caneMix = chips + '/Pine Bark';
const solid = '1/2" Solid Poly';
const inline = '17mm PC Inline Drip';
const caneDrip = '1 line · 0.9 GPH @ 12" on top of mulch';
const mow = { laborMode: 'MOW_DOWN' };
const primocane = { ...mow, primocane: true };

function field(rowWidthFt, inRowSpacingFt, mulch, polyLateralSize, emitterSpec, trellisSpec = '') {
  return {
    rowWidthFt, inRowSpacingFt, spacing: `${inRowSpacingFt} ft in row · ${rowWidthFt} ft alleys`,
    mulchStripWidthFt: 0, mulchRingDiamFt: 0, trunkGapIn: 2, ...mulch,
    polyLateralSize, emitterSpec, trellisRequired: Boolean(trellisSpec), trellisSpec
  };
}

function strip(spacing, mulchDepthIn, mulchWoodType, poly, emitters, trellis) {
  return field(10, spacing, {
    mulchDepthIn, mulchWoodType, mulchMode: 'strip', mulchStripWidthFt: 3, mulchMachineMethod: 'Side-discharge mulch spreader'
  }, poly, emitters, trellis);
}

const grape = strip(8, 3, chips, solid, '2×1 GPH PC Drippers/vine', 'High-Wire Cordon · 2-Wire at 42" & 66"');
const muscadine = strip(16, 3, chips, solid, grape.emitterSpec, 'Heavy Single High-Wire at 66"');

const defaults = {
  CITRUS: field(6, 4, {
    isPottedContainerCrop: true, finalContainerLabel: '25-Gal (#25) Pot', finalPotGallons: 25,
    pottingMediaPerPotCuFt: 3.34, pottingMediaType: 'Well-Drained Citrus Bark/Peat/Perlite Potting Mix',
    mulchWoodType: 'None — Potted in 25-Gal Containers', mulchDepthIn: 0, mulchMode: 'pot', trunkGapIn: 0,
    mulchMachineMethod: 'None'
  }, solid, '1/4" spaghetti -> 2 GPH PC Drip Stake in 25-gal pot'),
  BLUE: {
    ...field(10, 4, {
      mulchWoodType: '100% Pine Bark Fines/Mini-Nuggets', mulchDepthIn: 5, mulchMode: 'berm',
      mulchStripWidthFt: 4, mulchMachineMethod: 'Mulch blower hose'
    }, inline, '2 lines/berm · 0.6 GPH @ 12" on top of mulch'),
    hedgeSpec: '3–4′ × 4.5–5′ U-Pick Hedge'
  },
  BLACK: strip(4, 3.5, caneMix, inline, caneDrip, '3-Wire I/T-Trellis 5.5′ at 24", 42", 60"'),
  RASP: strip(3, 3, caneMix, inline, caneDrip, '2-Wire T-Bar Catch Trellis · 24" cross-arm at 36–42" · unhook for Jan mow-down'),
  GRAPE: grape,
  ELDER: strip(6, 3, chips, inline, 'PC Inline Drip'),
  FIG: strip(6, 4.5, chips, solid, 'PC Drippers'),
  CHERRY: {
    ...strip(6, 3.5, chips, solid, '2×1 GPH Drippers'), hedgeSpec: '6–7′ Hedge'
  },
  HONEY: strip(4, 3, chips, inline, 'PC Inline Drip'),
  CHOKE: strip(4, 3, chips, inline, 'PC Inline Drip')
};

function fieldSpec(base, part) {
  if (!part.rows) return base;
  const { centers, width } = plantingZones[part.zone];
  const inRowSpacingFt = part.rows[0].spacing;
  return {
    ...base, rowWidthFt: centers, inRowSpacingFt, mulchStripWidthFt: width / 12,
    spacing: `${inRowSpacingFt} ft in row · ${centers} ft centers · ${width}″ beds`
  };
}

function block(guideId, blockCode, cropGroup, phaseStage, plantingMonth, entries) {
  const varieties = entries.map(([id, name, wholesaleContSize, allocations, canPropagate, wave, months, traits]) => {
    const maxGoalQty = allocationTotal(allocations);
    const base = fieldSpec({ ...defaults[guideId], ...traits }, allocations[0]);
    const spec = { ...base, allocations, wholesaleContSize, wholesaleItemSpec: '', maxGoalQty, canPropagate };
    return [id, name, maxGoalQty, wave, months, spec];
  });
  return { guideId, blockCode, cropGroup, phaseStage, plantingMonth, varieties };
}

export const productionSpecs = [
  block('CITRUS', '27.CIT-GH', 'Citrus', 0, 'Mar – Apr', [
    ['LEMON', 'Meyer Lemon Bush', '2DP', [{ zone: 'PAD', fullGoal: 80 }], true, 'LATE', [11, 12, 1, 2]],
    ['LIME', 'Mexican Lime Bush', '2DP', [{ zone: 'PAD', fullGoal: 60 }], true, 'EARLY', [8, 9, 10, 11, 12]],
    ['CALAMONDIN', 'Calamondin Bush', '2DP', [{ zone: 'PAD', fullGoal: 50 }], true, 'MID', [10, 11, 12]]
  ]),
  block('BLUE', '27.BR-BLU', 'Blueberry', 1, 'Feb – Mar', [
    ['BLUE_DUKE', 'Duke Blueberry', '3DP', [fieldRows('B1', 1, [31, 31], 4), fieldRows('B3C', 26, [31, 30], 4)], true, 'EARLY', [5, 6]],
    ['BLUE_PATRIOT', 'Patriot Blueberry', '3DP', [fieldRows('B1', 9, [33, 33], 4), fieldRows('B3C', 34, [22, 21], 4)], true, 'EARLY', [5, 6]],
    ['BLUE_BLUECROP', 'Bluecrop Blueberry', '3DP', [fieldRows('B1', 3, [31, 32], 4), fieldRows('B3C', 28, [29, 28], 4)], true, 'MID', [6, 7]],
    ['BLUE_CHIPPEWA', 'Chippewa Blueberry', '3DP', [fieldRows('B1', 7, [32, 33], 4), fieldRows('B3C', 32, [25, 24], 4)], true, 'MID', [6, 7]],
    ['BLUE_CHANDLER', 'Chandler Blueberry', '3DP', [fieldRows('B1', 5, [32, 32], 4), fieldRows('B3C', 30, [27, 26], 4)], true, 'LATE', [7, 8]]
  ]),
  block('BLACK', '27.BR-BLK', 'Blackberry', 1, 'Feb – Mar', [
    ['BLACK_SWEET_ARK', 'Sweet-Ark® Ponca Blackberry', '3DP', [fieldRows('B3A', 3, [67, 70], 3)], false, 'EARLY', [5, 6]],
    ['BLACK_NATCHEZ', 'Natchez Blackberry', '3DP', [fieldRows('B3A', 5, [69, 67], 3)], false, 'EARLY', [5, 6]],
    ['BLACK_ARAPAHO', 'Arapaho Blackberry', '3DP', [fieldRows('B3A', 13, [58, 57], 3)], true, 'EARLY', [5, 6]],
    ['BLACK_OUACHITA', 'Ouachita Blackberry', '3DP', [fieldRows('B3A', 7, [66, 65], 3)], true, 'MID', [6, 7]],
    ['BLACK_APACHE', 'Apache Blackberry', '3DP', [fieldRows('B3A', 11, [61, 59], 3)], true, 'LATE', [7, 8]],
    ['BLACK_PRIME_45', 'Prime-Ark® 45 Blackberry', '3DP', [fieldRows('B3A', 9, [63, 62], 3)], false, 'LATE', [8, 9, 10], primocane],
    ['BLACK_PRIME_ARK', 'Prime-Ark® Freedom Blackberry', '3DP', [fieldRows('B3A', 1, [29, 53], 3)], false, 'LATE', [8, 9, 10], primocane]
  ]),
  block('RASP', '27.BR-RSP', 'Raspberry', 1, 'Feb – Mar', [
    ['RASP_JEWEL', 'Jewel Black Raspberry', '3DP', [fieldRows('B3D', 40, [21, 20, 18, 17], 3)], true, 'EARLY', [6, 7]],
    ['RASP_HERITAGE', 'Heritage Raspberry', '3DP', [fieldRows('B3D', 36, [27, 26, 24, 22], 3)], true, 'MID', [8, 9], mow],
    ['RASP_FALL_GOLD', 'Fall Gold Raspberry', '3DP', [fieldRows('B3D', 44, [15, 13, 11, 10], 3)], true, 'LATE', [9, 10], mow]
  ]),
  block('GRAPE', '27.BR-GRP', 'Grape', 1, 'Mar', [
    ['GRAPE_RELIANCE', 'Reliance Pink Seedless Grape', '2DP', [fieldRows('B3B', 19, [19, 18], 8)], true, 'EARLY', [7, 8]],
    ['GRAPE_JUPITER', 'Jupiter Grape', '2DP', [fieldRows('B3B', 17, [20, 19], 8)], true, 'EARLY', [7, 8]],
    ['GRAPE_NIAGARA', 'Niagara Grape', '2DP', [fieldRows('B3B', 23, [17], 8)], true, 'MID', [8, 9]],
    ['GRAPE_FREDONIA', 'Fredonia Grape', '2DP', [fieldRows('B3B', 24, [16], 8)], true, 'MID', [8, 9]],
    ['GRAPE_MARS', 'Mars Grape', '2DP', [fieldRows('B3B', 21, [18], 8)], true, 'MID', [8]],
    ['GRAPE_NEPTUNE', 'Neptune Grape', '2DP', [fieldRows('B3B', 25, [16], 8)], true, 'MID', [8, 9]],
    ['GRAPE_CONCORD', 'Concord Seedless Grape', '2DP', [fieldRows('B3B', 22, [17], 8)], true, 'MID', [8, 9]],
    ['GRAPE_MIGHTY_FINE', 'Mighty Fine™ Muscadine Grape Staked', '2DP', [fieldRows('B3B', 15, [10], 16)], false, 'LATE', [9, 10], muscadine],
    ['GRAPE_ALTUS', 'Altus™ Muscadine Grape Staked', '2DP', [fieldRows('B3B', 16, [10], 16)], false, 'LATE', [9, 10], muscadine]
  ]),
  block('ELDER', '27.BR-ELD', 'Elderberry', 1, 'Mar', [
    ['ELDER_MORDEN', 'Morden Golden Glow Elderberry', '3DP', [fieldRows('B2', 15, [17, 17], 5)], false, 'MID', [8]],
    ['ELDER_BLACK_TOWER', 'Black Tower Elderberry', '3DP', [fieldRows('B2', 17, [17, 17], 5)], false, 'LATE', [8, 9]]
  ]),
  block('FIG', '27.BR-FIG', 'Fig', 1, 'Apr', [
    ['FIG_FIGGY', 'Little Miss Figgy™ Dwarf Fig', '3DP', [fieldRows('B2', 14, [14], 6)], false, 'MID', [8, 9]],
    ['FIG_CELESTE', 'Celeste Fig', '3DP', [fieldRows('B2', 13, [14], 6)], true, 'EARLY', [7, 8]],
    ['FIG_CHICAGO', 'Chicago Hardy Fig', '3DP', [fieldRows('B2', 11, [15], 6)], true, 'MID', [8, 9, 10]],
    ['FIG_BROWN_TURKEY', 'Brown Turkey Fig', '3DP', [fieldRows('B2', 12, [15], 6)], true, 'LATE', [9, 10]]
  ]),
  block('HONEY', '27.BR-HON', 'Honeyberry', 1, 'Mar', [
    ['HONEY_AURORA', 'Aurora Honeyberry', '3DP', [fieldRows('B2', 19, [22], 4)], false, 'EARLY', [5, 6]],
    ['HONEY_BOREAL', 'Boreal Blizzard Honeyberry', '3DP', [fieldRows('B2', 20, [22], 4)], false, 'EARLY', [5, 6]],
    ['HONEY_POLAR', 'Polar Jewel Honeyberry', '3DP', [fieldRows('B2', 21, [22], 4)], false, 'EARLY', [5, 6]]
  ]),
  block('CHOKE', '27.BR-CHK', 'Chokeberry', 1, 'Mar', [
    ['CHOKE_VIKING', 'Viking Black Chokeberry', '#3', [fieldRows('B2', 22, [23], 4)], false, 'LATE', [8, 9]],
    ['CHOKE_AUTUMN', 'Autumn Magic Black Chokeberry', '#3', [fieldRows('B2', 23, [23], 4)], false, 'LATE', [8, 9]],
    ['CHOKE_BRILLIANT', 'Brilliant Red Chokeberry', '#3', [fieldRows('B2', 24, [12], 4)], false, 'LATE', [8, 9]]
  ]),
  block('CHERRY', '27.CH-Z2', 'Bush Cherry', 1, 'Mar', [
    ['JULIET', 'Juliet™ Dwarf Cherry', '3DP', [fieldRows('B2', 1, [9, 12, 15, 16, 16, 16, 16, 15, 15, 15], 6)], false, 'MID', [6, 7]]
  ]),
];
