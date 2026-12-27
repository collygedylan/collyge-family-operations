export const productionPhases = {
  0: 'Fast Cash Ignition',
  1: '2027 Wave 1',
  3: '2028 SE Orchard & W2',
  4: '2029–2031 Conifers'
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

function ring(mulchWoodType, mulchDepthIn) {
  return { mulchWoodType, mulchDepthIn, mulchMode: 'ring', mulchRingDiamFt: 5, trunkGapIn: 4, mulchMachineMethod: 'Mulch blower hose' };
}

function orchardRow(spacing) {
  return field(16, spacing, ring('Hardwood Chips', 3.5), '1/2"–3/4" Solid Poly', '10–12 GPH Low-Angle Micro-Sprayer Stake');
}

const orchard = orchardRow(14);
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
  FIG: field(12, 10, ring(chips, 4.5), solid, '10 GPH Low-Angle Micro-Sprayer Stake'),
  CHERRY: {
    ...strip(6, 3.5, chips, solid, '2×1 GPH Drippers'), hedgeSpec: '6–7′ Hedge'
  },
  APPLE: orchardRow(12),
  PEACH: orchard, PEAR: orchard, MIXED: orchard,
  CONIFER: field(8, 6, {
    mulchWoodType: 'Pine Bark/Mixed Chips', mulchDepthIn: 3, mulchMode: 'ring', mulchStripWidthFt: 3,
    mulchRingDiamFt: 3.5, trunkGapIn: 3, mulchMachineMethod: 'Blow rings or side-discharge strips'
  }, solid, '1 GPH PC Dripper/tree')
};

// Preserve the production guide's six-slot tuple. The legacy quantity is the full goal.
function block(guideId, blockCode, cropGroup, phaseStage, plantingMonth, entries) {
  const base = defaults[cropGroup === 'Conifer' ? 'CONIFER' : guideId];
  const varieties = entries.map(([id, name, size, maxGoalQty, canPropagate, wave, months, traits]) => {
    const [wholesaleContSize, wholesaleItemSpec = ''] = size.split(' ');
    const spec = { ...base, ...traits, wholesaleContSize, wholesaleItemSpec, maxGoalQty, canPropagate };
    return [id, name, maxGoalQty, wave, months, spec];
  });
  return { guideId, blockCode, cropGroup, phaseStage, plantingMonth, varieties };
}

function conifers(id, code, phase, total) {
  return block(id, code, 'Conifer', phase, 'Nov', [
    [id + '_MURRAY', 'Murray Leyland Cypress', '#3', total * .5, false, 'CONIFER', [12]],
    [id + '_BLUE_ICE', 'Blue Ice Arizona Cypress', '#3', total * .3, false, 'CONIFER', [12]],
    [id + '_GREEN_GIANT', 'Green Giant Arborvitae', '#3 30-36"', total * .2, false, 'CONIFER', [12]]
  ]);
}

export const productionSpecs = [
  block('CITRUS', '27.CIT-GH', 'Citrus', 0, 'Mar – Apr', [
    ['LEMON', 'Meyer Lemon Bush', '2DP', 30, true, 'LATE', [11, 12, 1, 2]],
    ['LIME', 'Mexican Lime Bush', '2DP', 20, true, 'EARLY', [8, 9, 10, 11, 12]],
    ['CALAMONDIN', 'Calamondin Bush', '2DP', 10, true, 'MID', [10, 11, 12]]
  ]),
  block('BLUE', '27.BR-BLU', 'Blueberry', 1, 'Feb – Mar', [
    ['BLUE_DUKE', 'Duke Blueberry', '3DP 15-18"', 100, true, 'EARLY', [5, 6]],
    ['BLUE_PATRIOT', 'Patriot Blueberry', '3DP', 80, true, 'EARLY', [5, 6]],
    ['BLUE_BLUECROP', 'Bluecrop Blueberry', '3DP', 100, true, 'MID', [6, 7]],
    ['BLUE_CHIPPEWA', 'Chippewa Blueberry', '3DP', 60, true, 'MID', [6, 7]],
    ['BLUE_CHANDLER', 'Chandler Blueberry', '3DP', 60, true, 'LATE', [7, 8]]
  ]),
  block('BLACK', '27.BR-BLK', 'Blackberry', 1, 'Feb – Mar', [
    ['BLACK_SWEET_ARK', 'Sweet-Ark® Ponca Blackberry', '8DP 6-8"', 100, false, 'EARLY', [5, 6]],
    ['BLACK_NATCHEZ', 'Natchez Blackberry', '8DP 6-8"', 75, false, 'EARLY', [5, 6]],
    ['BLACK_ARAPAHO', 'Arapaho Blackberry', '8DP 6-8"', 75, true, 'EARLY', [5, 6]],
    ['BLACK_OUACHITA', 'Ouachita Blackberry', '8DP 6-8"', 100, true, 'MID', [6, 7]],
    ['BLACK_APACHE', 'Apache Blackberry', '8DP 6-8"', 70, true, 'LATE', [7, 8]],
    ['BLACK_PRIME_45', 'Prime-Ark® 45 Blackberry', '8DP 6-8"', 75, false, 'LATE', [8, 9, 10], primocane],
    ['BLACK_PRIME_ARK', 'Prime-Ark® Freedom Blackberry', '8DP 6-8"', 75, false, 'LATE', [8, 9, 10], primocane]
  ]),
  block('RASP', '27.BR-RSP', 'Raspberry', 1, 'Feb – Mar', [
    ['RASP_JEWEL', 'Jewel Black Raspberry', '8DP 6-8"', 100, true, 'EARLY', [6, 7]],
    ['RASP_HERITAGE', 'Heritage Raspberry', '8DP', 120, true, 'MID', [8, 9], mow],
    ['RASP_FALL_GOLD', 'Fall Gold Raspberry', '8DP', 80, true, 'LATE', [9, 10], mow]
  ]),
  block('GRAPE', '27.BR-GRP', 'Grape', 1, 'Mar', [
    ['GRAPE_RELIANCE', 'Reliance Pink Seedless Grape', '2DP', 20, true, 'EARLY', [7, 8]],
    ['GRAPE_JUPITER', 'Jupiter Grape', '2DP', 22, true, 'EARLY', [7, 8]],
    ['GRAPE_MARS', 'Mars Grape', '2DP', 20, true, 'MID', [8]],
    ['GRAPE_NEPTUNE', 'Neptune Grape', '2DP', 20, true, 'MID', [8, 9]],
    ['GRAPE_CONCORD', 'Concord Seedless Grape', '2DP', 16, true, 'MID', [8, 9]],
    ['GRAPE_MIGHTY_FINE', 'Mighty Fine™ Muscadine Grape Staked', '2DP', 20, false, 'LATE', [9, 10], muscadine],
    ['GRAPE_ALTUS', 'Altus™ Muscadine Grape Staked', '2DP', 20, false, 'LATE', [9, 10], muscadine]
  ]),
  block('ELDER', '27.BR-ELD', 'Elderberry', 1, 'Mar', [
    ['ELDER_AMETHYST', 'American Amethyst™ Elderberry', '3DP', 25, false, 'EARLY', [7]],
    ['ELDER_VIOLA', 'American Viola™ Elderberry', '3DP', 25, false, 'MID', [8]],
    ['ELDER_BLACK_TOWER', 'Black Tower Elderberry', '3DP 15-18"', 10, false, 'LATE', [8, 9]]
  ]),
  block('FIG', '27.BR-FIG', 'Fig', 1, 'Apr', [
    ['FIG_CELESTE', 'Celeste Fig', '3DP 12-15"', 15, true, 'EARLY', [7, 8]],
    ['FIG_CHICAGO', 'Chicago Hardy Fig', '3DP', 15, true, 'MID', [8, 9, 10]],
    ['FIG_BROWN_TURKEY', 'Brown Turkey Fig', '3DP 15-18"', 15, true, 'LATE', [9, 10]]
  ]),
  block('CHERRY', '27.CH-Z2', 'Bush Cherry', 1, 'Mar', [
    ['JULIET', 'Juliet™ Dwarf Cherry', '3DP', 180, false, 'MID', [6, 7]]
  ]),
  conifers('CT_NW1', '27.CT-NW1', 1, 800),
  block('APPLE', '28.OR-APL', 'Apple', 3, 'Feb – Mar', [
    ['APPLE_GINGER', 'Ginger Gold Apple', '5DP', 14, false, 'EARLY', [7, 8]],
    ['APPLE_MOLLIES', "Mollie's Delicious Apple", '5DP', 14, false, 'EARLY', [7, 8]],
    ['APPLE_GALA', 'Gala Apple', '5DP', 20, false, 'MID', [8]],
    ['APPLE_HONEYCRISP', 'Honeycrisp™ Apple', '5DP', 16, false, 'MID', [8, 9]],
    ['APPLE_YELLOW', 'Yellow Delicious Apple', '5DP', 16, false, 'MID', [9]],
    ['APPLE_FUJI', 'Fuji Apple', '5DP', 18, false, 'LATE', [10]],
    ['APPLE_WINESAP', 'Winesap Apple', '3DP', 12, false, 'LATE', [10]],
    ['APPLE_PINK_LADY', 'Pink Lady® Apple', '5DP', 12, false, 'LATE', [10, 11]],
    ['APPLE_ARKANSAS', 'Arkansas Black Apple', '5DP', 18, false, 'LATE', [10, 11, 12], { coldStorageWeeks: null }]
  ]),
  block('PEACH', '28.OR-PCH', 'Peach', 3, 'Feb – Mar', [
    ['PEACH_HARVESTER', 'Harvester Peach', '5DP', 12, false, 'EARLY', [6, 7]],
    ['PEACH_RELIANCE', 'Reliance Peach', '5DP', 10, false, 'EARLY', [7]],
    ['PEACH_REDHAVEN', 'Red Haven Peach', '5DP', 16, false, 'MID', [7]],
    ['PEACH_RANGER', 'Ranger Peach', '5DP', 10, false, 'MID', [7]],
    ['PEACH_CONTENDER', 'Contender Peach', '5DP', 14, false, 'MID', [7]],
    ['PEACH_WHITE_LADY', 'White Lady Peach', '5DP', 10, false, 'MID', [7]],
    ['PEACH_LORING', 'Loring Peach', '5DP', 10, false, 'MID', [7, 8]],
    ['PEACH_BELLE', 'Belle of Georgia Peach', '5DP', 10, false, 'LATE', [8]],
    ['PEACH_ELBERTA', 'Elberta Peach', '5DP', 10, false, 'LATE', [8]],
    ['PEACH_REDSKIN', 'Redskin Peach', '5DP', 8, false, 'LATE', [8]]
  ]),
  block('PEAR', '28.OR-PER', 'Pear', 3, 'Feb – Mar', [
    ['PEAR_MOONGLOW', 'Moonglow Pear', '5DP', 18, false, 'EARLY', [8]],
    ['PEAR_MAXINE', 'Maxine Pear', '5DP', 18, false, 'MID', [8, 9]],
    ['PEAR_CENTURY', '20th Century Asian Pear', '5DP', 16, false, 'MID', [8, 9]],
    ['PEAR_WARREN', 'Warren Pear', '#5', 18, false, 'LATE', [9, 10]]
  ]),
  block('MIXED', '28.OR-STN', 'Plum', 3, 'Feb – Mar', [
    ['MIXED_METHLEY', 'Methley Plum', '5DP', 8, false, 'EARLY', [6]],
    ['MIXED_SANTA_ROSA', 'Santa Rosa Plum', '5DP', 8, false, 'MID', [6, 7]],
    ['MIXED_TOKA', 'Toka Plum', '#7', 5, false, 'LATE', [8]],
    ['MIXED_FLAVOR_GRENADE', 'Flavor Grenade Pluot', '5DP', 4, false, 'LATE', [8, 9], { cropGroup: 'Pluot' }],
    ['MIXED_AMOORE', 'Amoore Sweet Nectarine', '5DP', 5, false, 'MID', [7, 8], { cropGroup: 'Nectarine' }],
    ['MIXED_RED_GOLD', 'Red Gold Nectarine', '5DP', 5, false, 'LATE', [8], { cropGroup: 'Nectarine' }]
  ]),
  conifers('CT_NW2', '28.CT-NW2', 3, 450),
  conifers('CT_SE1', '28.CT-SE1', 3, 350),
  conifers('CT_SE2', '29.CT-SE2', 4, 800),
  conifers('CT_SE3', '30.CT-SE3', 4, 800),
  conifers('CT_SE4', '31.CT-SE4', 4, 800)
];
