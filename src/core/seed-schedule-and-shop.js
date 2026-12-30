const initialTasks = [
  [9, 'GH_30X84', 'Set up the gravel pad, mist benches and 190 citrus pots']
];

const recurringTasks = [
  [3, 'LANDSCAPE_HEADER', 'Test all 16 irrigation zones in sequence'],
  [5, 'ZONE_2', 'Inspect cherry rows and plan picking'],
  [7, 'GH_30X84', 'Move citrus indoors for November–March above 38°F']
];

function tasksForYear(year) {
  const tasks = year === 2027 ? [...recurringTasks, ...initialTasks] : recurringTasks;
  return tasks.map(([number, zone_id, title]) => ({
    id: 'PLAN_' + year + '_' + number,
    title: year + ' · ' + title,
    zone_id,
    status: 'Planned',
    notes: 'Westville ' + year + ' plan'
  }));
}

export const schedule = [2027, 2028, 2029, 2030, 2031].flatMap(tasksForYear);

const materials = [
  ['POT_1', '#1 pots', 'pots'],
  ['POT_3', '#3 pots', 'pots'],
  ['POT_20', '20-gal handled citrus pots', 'pots', 60],
  ['CLAMSHELL', 'Clamshells', 'packs'],
  ['HALF_BUSHEL', 'Half-bushel boxes', 'boxes'],
  ['CARTON', 'Shipping cartons', 'cartons'],
  ['CEDAR', 'Cedar lumber', 'boards'],
  ['FASTENERS', 'Fasteners', 'boxes']
];

// Never treat a replenishment target as stock on hand.
export const supplies = materials.map(([id, label, unit, par = null]) => ({
  id, name: label + (par === null ? ' · Par unset' : ' · Par ' + par), unit, par
}));

export const shop = [
  ['CEDAR-PLANTER-FP24', 'Cedar planter'],
  ['CORNHOLE-REG-PRO', 'Regulation cornhole set'],
  ['CEDAR-HERB-TIER3', 'Three-tier cedar herb planter'],
  ['CEDAR-BIRD-OZARK', 'Ozark cedar birdhouse'],
  ['XMAS-WREATH-STAND', 'Christmas wreath stand']
].map(([id, name]) => ({ id, name, published: false }));
