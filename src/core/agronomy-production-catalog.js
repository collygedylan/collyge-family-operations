// Westville planning windows. Each date is a review point, subject to crop stage and soil or tissue results.
export function weeklyPlan({ reviews, grade, spring, growth, fill, recovery, micros, cutoff = '07-01', winter }) {
  return [
    { id: 'spring', stage: 'Early Spring Budbreak', task: spring },
    {
      id: 'active', stage: 'Active Weekly Feed', task: growth, npk: grade, reviewDates: reviews,
      acidifierMicros: micros + ' Check sulfur or acidifier needs against test results before treatment.'
    },
    { id: 'fill', stage: 'Fruit Set / Fill or Bloom', task: fill },
    { id: 'recovery', stage: 'Post-Harvest Recovery', task: recovery },
    { id: 'cutoff', stage: 'OK Zone 7a Nitrogen Cutoff', date: cutoff, task: 'Hold routine nitrogen from this date through winter.' },
    { id: 'winter', stage: 'Winter Care', task: winter ?? 'Pause routine feed. Check drainage, protect lines and arrange testing.' }
  ];
}

export function processSteps({ prep, plant, train, watch, finish }, ph, feed) {
  return [
    ['Soil & Auger Prep', prep],
    ['Planting & Mulch', plant],
    ['Weekly Fertility & Soil pH', `Target pH ${ph[0].toFixed(1)}–${ph[1].toFixed(1)}. ${feed} Log product and rate if applied.`],
    ['Trellis / Prune / Shear', train],
    ['IPM & Disease Watch', watch + ' Confirm the cause before treatment. Follow label and harvest restrictions.'],
    ['Harvest & Winterization', finish]
  ].map(([stage, task]) => ({ stage, task }));
}

function crop({ first, full, window, harvestMonths, ph, plan, steps, ...details }) {
  return {
    category: 'PRODUCTION', mowerDeck: '42″ between clear rows', ...details,
    phMin: ph[0], phMax: ph[1], monthsToFirstHarvest: first, monthsToFullYield: full,
    harvestMonths, harvestWindow: window, weeklyFertilityPlan: weeklyPlan(plan), processSteps: processSteps(steps, ph, plan.growth)
  };
}

const granular = 'Check vigor and moisture. If due, spread the approved granular split away from stems and water it in.';
const standard = '10-10-10 only if all three nutrients are low';
const mineral = 'Check water alkalinity and leaf iron. Use sulfur or trace nutrients only on a lab recommendation.';
const drip = 'Check twice weekly. Drip at soil level toward 1 in/week including rain. Skip saturated soil.';
const prep = 'Test each row, check drainage and mark utilities. Roughen smooth walls after augering.';
const plant = 'Set at nursery depth, water in and keep a 2 in mulch ring off stems.';

const locations = {
  BLUE: ['27.BR-BLU', 'Start at the NW corner of the tilled wedge west of the greenhouse. Mark the first 12″ pine-bark and peat berm.'],
  BLACK: ['27.BR-BLK', 'Start at the west end of the trellis lane just south of the blueberry berms in the tilled wedge.'],
  RASP: ['27.BR-RSP', 'Stake the west end of the next cane lane south of the blackberries. Separate summer and fall rows.'],
  GRAPE: ['27.BR-GRP', 'Set the west brace of the vine lane south of the raspberry rows, west of the greenhouse.'],
  ELDER: ['27.BR-ELD', 'Start at the west end of the lower tilled lane below the vines. Leave a picking aisle.'],
  FIG: ['27.BR-FIG', 'Begin at the SW corner of the lower tilled wedge, on the sheltered edge south of elderberries.'],
  LEMON: ['27.CIT-GH', 'Start at the NW gravel-pad corner beside the greenhouse. Mark the west pair of pot lanes.'],
  LIME: ['27.CIT-GH', 'Start at the north end of the gravel-pad lanes east of the lemons.'],
  SATSUMA: ['27.CIT-GH', 'Start at the north end of the next gravel-pad lane east of the limes.'],
  ORANGE: ['27.CIT-GH', 'Start at the NE corner of the greenhouse pad, in the east pot lane beside satsumas.'],
  ROMEO: ['27.CH-Z2', 'Start at the NW corner inside the curved drive. Mark the first position in each row for Romeo.'],
  JULIET: ['27.CH-Z2', 'Enter at the NW corner inside the drive. Stake the second position in each row for Juliet.'],
  APPLE: ['28.OR-APL', 'Start at the NW orchard corner nearest the 472648 exclusion, within the west end of the southeast pasture.'],
  PEACH: ['28.OR-PCH', 'Stake the north end of the orchard lanes immediately east of the apples.'],
  PEAR: ['28.OR-PER', 'Stake the north end of the next orchard lanes east of peaches, west of the conifers.'],
  MIXED: ['28.OR-STN', 'Start at the NE orchard corner just west of 28.CT-SE1. Separate plum and persimmon lanes.']
};

const rowLayouts = {
  ZONE_1B: 'Run WSW–ENE along the tilled rows, leaving 10.5′ alleys.',
  GH_30X84: 'Run north to south. Keep the well and both mist benches accessible.',
  ZONE_2: 'Run five NNE–SSW rows of 36 alternating plants, skirting the wood shop.',
  ZONE_3A: 'Run NNE–SSW with 16′ alleys. Stay east of the exclusion.'
};

function place(plant) {
  if (plant.blockCode) return plant;
  const [blockCode, whereToPlant] = locations[plant.id];
  const mowerDeck = plant.zoneId === 'ZONE_1B' ? 'BigDog 72″ / 60″' : plant.mowerDeck;
  return { ...plant, blockCode, whereToPlant, rowLayout: rowLayouts[plant.zoneId], mowerDeck };
}

function trees(id, blockCode, qty, whereToPlant) {
  const north = blockCode.includes('-NW');
  const zoneId = north ? 'ZONE_1A' : 'ZONE_3B';
  const cultivars = north ? ['Leyland Cypress', 'Carolina Sapphire Arizona Cypress'] : ['Virginia Pine', 'Leyland Cypress', 'Arizona Cypress'];
  const rowLayout = north ? 'Run ENE–WSW across the open wedge.' : 'Run NNE–SSW, shortening rows at the pasture edge.';
  return crop({
    id, zoneId, qty, cultivars, blockCode, whereToPlant, rowLayout, name: north ? 'North Christmas trees' : 'Southeast Christmas trees',
    spacing: '6 ft in row · 8 ft alleys', mowerDeck: '60″ years 1–2 · 42″ years 3–5',
    ph: [5.5, 6.5], first: 60, full: 60, window: 'Dec · five-year conveyor', harvestMonths: [12],
    waterSpec: 'Drip each root ball. Probe weekly and deep-water dry rows, especially through the first two summers.',
    plan: {
      reviews: ['03-15', '05-01'], grade: '46-0-0 only for confirmed N need', cutoff: '06-15',
      spring: 'Sample soil by cohort. Check needle color before the first flush.',
      growth: granular, fill: 'Check leader growth and needle density. Avoid pushing soft tips.',
      recovery: 'Map cut stumps, plan replacement stock and sample weak rows separately.',
      micros: 'Check needle analysis for Mg and Fe before correcting color or acidifying.'
    },
    steps: {
      prep: prep + ' Stake annual cohorts and the 8 ft alleys.',
      plant: 'Spread roots without bending. Set the collar at grade, water in and mulch clear of bark.',
      train: 'Retain one leader. Shape new growth by species and keep a wide base.',
      watch: 'Inspect for bagworms, mites and cypress cankers.',
      finish: 'Tag marketable trees and cut in December. Count gaps, drain lines and schedule spring infill.'
    }
  });
}

const berries = [
  crop({
    id: 'BLUE', zoneId: 'ZONE_1B', name: 'Blueberries', qty: 400,
    cultivars: ['Duke', 'Blueray', 'Legacy', 'Premier', 'Powderblue'], spacing: '5 ft in row · 10.5 ft alleys',
    ph: [4.5, 5.2], first: 24, full: 36, window: 'May–Jul · full pick 24–36 mo', harvestMonths: [5, 6, 7],
    waterSpec: 'Twin drip lines on berm. Check shallow roots daily in heat. Split 1–2 in/week including rain.',
    plan: {
      reviews: ['03-15', '05-01', '06-01'], grade: '21-0-0 ammonium sulfate if pH and N test allow',
      spring: 'Check the berm separately before bloom. Reserve a small ammonium split if needed.',
      growth: 'Check shallow root moisture and salt buildup. Water in a light granular split only when due.',
      fill: 'After fruit set, check berry size and the remaining N budget before the next split.',
      recovery: 'Replenish pine bark and check irrigation alkalinity before next season.',
      micros: 'High pH can limit iron. Confirm berm pH before sulfur. Hold acidifying feed below 4.5.'
    },
    steps: {
      prep: 'Build a 12 in high pine-bark and peat berm. Blend elemental sulfur only at the soil-test rate.',
      plant: 'Loosen the root ball, set shallow and maintain bark mulch off crowns.',
      train: 'Remove early flowers during establishment and renew older canes in dormancy.',
      watch: 'Check berries for spotted wing drosophila and wet patches for root decline.',
      finish: 'Pick fully blue clusters in repeat passes, cool promptly and renew winter mulch.'
    }
  }),
  bramble('BLACK', 'Thornless blackberries', 570, ['Natchez', 'Ouachita', 'Sweet-Ark Ponca', 'Prime-Ark Freedom'],
    'Jun–Jul · fall primocane', '4 ft in row · 10.5 ft alleys', 'Tie new canes to wires. Keep Freedom primocanes for fall fruit.'),
  bramble('RASP', 'Raspberries', 300, ['Jewel', 'Heritage', 'Anne'],
    'Jun & Aug–Oct', '3 ft in row · 10.5 ft alleys', 'Separate summer Jewel canes from fall Heritage and Anne. Thin crowded shoots.'),
  crop({
    id: 'GRAPE', zoneId: 'ZONE_1B', name: 'Grapes', qty: 138, cultivars: ['Jupiter', 'Reliance', 'Mars', 'Concord'],
    spacing: '8 ft in row · 10.5 ft alleys', ph: [6, 6.5], first: 24, full: 36, window: 'Aug–Sep · full crop 24–36 mo', harvestMonths: [8, 9],
    waterSpec: 'Drip along trellis. Check weekly at 6 in depth and avoid abrupt moisture swings at ripening.',
    plan: {
      reviews: ['05-01', '06-01'], grade: standard, spring: 'Check vine vigor and reserve N until bloom.',
      growth: granular, fill: 'At color change collect leaf samples for potassium and N review.',
      recovery: 'Keep leaves healthy after picking and review yield per vine.', micros: mineral
    },
    steps: {
      prep: prep + ' Set end braces before planting.', plant,
      train: 'Train one trunk to the wire. Tie cordons and prune dormant fruiting wood by cultivar.',
      watch: 'Inspect clusters for black rot and leaves for mildew.',
      finish: 'Taste and clip ripe clusters. Remove mummified fruit and repair trellis tension.'
    }
  }),
  crop({
    id: 'ELDER', zoneId: 'ZONE_1B', name: 'Elderberries', qty: 60, cultivars: ['Wyldewood'],
    spacing: '6 ft in row · 10.5 ft alleys', ph: [5.5, 6.5], first: 18, full: 24, window: 'Jul–Aug', harvestMonths: [7, 8], waterSpec: drip,
    plan: {
      reviews: ['03-15', '05-01'], grade: standard, spring: 'Assess live cane count before budbreak.',
      growth: granular, fill: 'Check moisture below each fruiting stool and review K status.',
      recovery: 'Record cluster yield and flag weak stools for sampling.', micros: mineral
    },
    steps: {
      prep, plant, train: 'Thin suckers and renew old wood while dormant.',
      watch: 'Inspect cane tips for borers and clusters for bird damage.',
      finish: 'Clip ripe purple clusters for processing. Remove dead canes and mulch roots.'
    }
  }),
  crop({
    id: 'FIG', zoneId: 'ZONE_1B', name: 'Figs', qty: 40, cultivars: ['Chicago Hardy'],
    spacing: '10 ft in row · 10.5 ft alleys', ph: [6, 6.5], first: 12, full: 24, window: 'Aug–Oct', harvestMonths: [8, 9, 10], waterSpec: drip,
    plan: {
      reviews: ['04-15'], grade: standard, spring: 'Assess winter dieback before feeding.',
      growth: 'Check shoot length weekly. Skip granular N on vigorous bushes.',
      fill: 'Maintain even moisture and hold N during ripening.', recovery: 'Let shoots harden before frost.',
      micros: mineral, cutoff: '06-01'
    },
    steps: {
      prep: prep + ' Choose a sheltered site.', plant, train: 'Keep low replacement stems and remove frost-killed wood.',
      watch: 'Check for rust, sour fruit and damaged skins.',
      finish: 'Pick soft, drooping fruit. Mulch the crown deeply after dormancy.'
    }
  })
];

function bramble(id, name, qty, cultivars, window, spacing, train) {
  return crop({
    id, name, qty, cultivars, window: window + ' · first crop 12–18 mo', spacing, zoneId: 'ZONE_1B',
    harvestMonths: id === 'BLACK' ? [6, 7, 9, 10] : [6, 8, 9, 10],
    ph: [5.5, 6.5], first: 12, full: 24, waterSpec: drip,
    plan: {
      reviews: ['04-01', '05-13'], grade: standard, spring: 'Confirm budbreak before the first split.',
      growth: granular, fill: 'Check new cane vigor six weeks after budbreak before a second split.',
      recovery: 'Sample mature primocane leaves after the summer crop and protect fall fruit.', micros: mineral
    },
    steps: {
      prep: prep + ' Install trellis posts.', plant, train,
      watch: 'Look for cane lesions, mites and spotted wing drosophila.',
      finish: 'Pick cool, dry berries. Remove spent floricanes and secure new canes before winter.'
    }
  });
}

function citrus(id, cultivar, qty) {
  return crop({
    id, name: cultivar, cultivars: [cultivar], qty, zoneId: 'GH_30X84', mowerDeck: 'Hand access only',
    spacing: '20-gal handled pots · 5 ft centers', ph: [6, 6.5], first: 12, full: 24, window: 'Nov–Feb', harvestMonths: [11, 12, 1, 2],
    waterSpec: 'Check each pot daily. When the upper inch dries, drip to free drainage. Empty saucers.',
    plan: {
      reviews: ['04-01', '05-01', '06-01', '07-01', '08-01'], grade: '9-3-6 citrus blend with trace elements',
      spring: 'Check root growth and media salts before restarting feed.',
      growth: 'Check drainage weekly. Apply soluble citrus feed through drip only at label intervals.',
      fill: 'Check leaf color and K supply as fruit sizes. Avoid salt accumulation.',
      recovery: 'Reduce irrigation in low light and pause growth feed until a new flush.',
      micros: 'Test media and source-water alkalinity for chlorosis. Check Fe, Mn and Zn before supplementing.',
      cutoff: '08-15', winter: 'Keep indoors above 38°F Nov–Mar. Check maturity, moisture and salts in each pot.'
    },
    steps: {
      prep: 'Clean 20-gal handled pots, verify drain holes and test fresh porous citrus media.',
      plant: 'Set the flare above the mix. Keep mulch away from graft and trunk.',
      train: 'Remove rootstock shoots and open crowded branches lightly.',
      watch: 'Inspect leaf undersides for mites and scale before moving indoors.',
      finish: 'Taste before clipping. Shelter indoors above 38°F Nov–Mar and protect tender flushes from cold.'
    }
  });
}

function orchard(id, name, qty, train, watch, finish) {
  const cherry = ['ROMEO', 'JULIET'].includes(id);
  const peach = id === 'PEACH';
  return crop({
    id, name: cherry ? name + ' dwarf bush cherries' : 'Semi-dwarf ' + name, qty,
    cultivars: id === 'MIXED' ? ['Plums', 'Fuyu Persimmons'] : [name],
    zoneId: cherry ? 'ZONE_2' : 'ZONE_3A', spacing: cherry ? '6 ft in row · 12 ft alleys' : '15 ft in row · 16 ft alleys',
    mowerDeck: '60″ in open alleys · 42″ near canopy', ph: [6, cherry ? 7 : 6.8],
    first: cherry ? 24 : 36, full: cherry ? 36 : 48, window: cherry ? 'Jun–Jul' : 'Jun–Oct · staggered orchard',
    harvestMonths: cherry ? [6, 7] : [6, 7, 8, 9, 10],
    waterSpec: 'Drip on both sides of root zone. Check weekly at 6 in, water deeply when dry and expand the ring yearly.',
    plan: {
      reviews: peach ? ['03-15', '05-01'] : ['03-15'], grade: standard, cutoff: '06-01',
      spring: id === 'PEAR' ? 'Limit N on vigorous pears. Check shoot growth and fire blight history.'
        : 'Review last season’s shoot length and soil results before spring feed.',
      growth: granular, fill: peach ? 'Confirm fruit set after frost before releasing the second split.'
        : 'Check fruit load and sample leaves in July. Hold extra N on vigorous shoots.',
      recovery: 'Record yield, remove drops and use leaf results to budget next spring’s feed.', micros: mineral
    },
    steps: {
      prep: prep + ' Confirm pollination partners and frost drainage.',
      plant: cherry ? plant : 'Keep grafts above grade. Water in, guard trunks and leave mulch clear of bark.',
      train, watch, finish: finish + ' Remove dropped fruit and inspect guards before frost.'
    }
  });
}

export const productionCatalog = [
  trees('CT_NW1', '27.CT-NW1', 800, 'Stake the NW corner of the open upper wedge west of S 4725 Rd, below the north tip. Mark 500 Leyland and 300 Carolina Sapphire.'),
  trees('CT_NW2', '28.CT-NW2', 450, 'Start at the NW tip of the north wedge and finish at the shared edge of 27.CT-NW1.'),
  ...berries,
  citrus('LEMON', 'Meyer Lemon', 24), citrus('LIME', 'Lime', 16),
  citrus('SATSUMA', 'Owari Satsuma', 12), citrus('ORANGE', 'Blood Orange', 8),
  ...['Romeo', 'Juliet'].map(name => orchard(name.toUpperCase(), name, 90,
    'Renew older stems after harvest and open the bush center.', 'Watch for leaf spot, birds and brown rot.',
    'Pick deeply colored cherries and cool immediately.')),
  orchard('APPLE', 'Apples', 140, 'Train a central leader and thin clusters.', 'Check for scab and codling moth.',
    'Twist ripe apples free and sort bruised fruit.'),
  orchard('PEAR', 'Pears', 70, 'Maintain wide branch angles and a leader.', 'Inspect shoot tips for fire blight.',
    'Pick mature, firm pears by cultivar.'),
  orchard('PEACH', 'Peaches', 110, 'Train an open center and thin after set.', 'Scout for borers and brown rot.',
    'Pick in passes as the ground color changes.'),
  orchard('MIXED', 'plums & Fuyu persimmons', 35, 'Open stone fruit centers and retain Fuyu scaffolds.',
    'Check stone fruit for brown rot and Fuyu branches for scale.', 'Sort by species and harvest Fuyu when fully orange.'),
  trees('CT_SE1', '28.CT-SE1', 350, 'Stake the NW corner of the southeast conifer pasture at the east end of the orchard.'),
  trees('CT_SE2', '29.CT-SE2', 800, 'Start at the NW stake of the second southeast strip, shared with the NE corner of 28.CT-SE1.'),
  trees('CT_SE3', '30.CT-SE3', 800, 'Start at the NW corner of the third southeast strip, immediately east of 29.CT-SE2.'),
  trees('CT_SE4', '31.CT-SE4', 800, 'Start at the NW corner of the final east taper, along the boundary with 30.CT-SE3.')
].map(place);
