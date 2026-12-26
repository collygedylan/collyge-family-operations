const initialTasks = [
  ['ZONE_1B', 'Prepare blueberry berms and establish berries, vines and figs'],
  ['GH_30X84', 'Set up the gravel pad, two mist benches and 60 handled citrus pots'],
  ['ZONE_2', 'Establish five alternating Romeo and Juliet rows'],
  ['ZONE_3A', 'Lay out the semi-dwarf orchard with 16′ alleys'],
  ['LANDSCAPE_HEADER', 'Install the landscape header and plant 190 ornamentals']
];

const recurringTasks = [
  ['ZONE_1A', 'Plant 250 Christmas trees'],
  ['ZONE_3B', 'Plant 550 Christmas trees'],
  ['LANDSCAPE_HEADER', 'Test all 12 irrigation zones in sequence'],
  ['ZONE_1B', 'Check blueberry berm pH and plan berry picking'],
  ['ZONE_2', 'Inspect cherry rows and plan picking'],
  ['ZONE_3A', 'Inspect orchard trees and plan harvest'],
  ['GH_30X84', 'Move citrus indoors for November–March above 38°F']
];

function tasksForYear(year) {
  const tasks = year === 2027 ? [...recurringTasks, ...initialTasks] : recurringTasks;
  return tasks.map(([zone_id, title], index) => ({
    id: 'PLAN_' + year + '_' + (index + 1),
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
