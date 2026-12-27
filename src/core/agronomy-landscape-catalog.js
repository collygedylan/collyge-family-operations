import { processSteps, weeklyPlan } from './agronomy-production-catalog.js';

const beds = {
  '27.LS-RD': ['1,150 LF S 4725 Rd layflat bed', 'Stake the north end. Follow the road southeast in repeated groups, leaving couplings accessible.'],
  '27.LS-DRV': ['Curved gravel drive and well-house rim', 'Begin at the well-house end. Follow the curve toward the house clear of vehicle sight lines.'],
  '27.LS-HSE': ['472620 white farmhouse, French doors and carport', 'Begin at the NW foundation corner. Follow the wall toward the carport, keeping door swings and service access clear.'],
  '27.LS-POOL': ['64 × 32 sunken terrace and buff sandstone wall', 'Start at the NW terrace corner. Follow the rim toward the waterfall outside the splash line.']
};

function landscape(blockCode, [id, name, qty, plantingMonth, cropGroup, counterId = id]) {
  const { ph, site, water, train, watch, finish, feed, reviews, fill, ...details } = guides[counterId];
  const pool = blockCode === '27.LS-POOL';
  const phaseLabel = pool ? 'Pool Landscape' : '2027 Landscape';
  const [locationArea, rowLayout] = beds[blockCode];
  const lean = !reviews.length;
  return {
    ...details, id, itemCode: id, counterId, name, qty, cultivars: [name], cropGroup, plantingMonth,
    plantingType: 'LANDSCAPE', phaseStage: pool ? 4 : 2, phaseLabel, laborMode: 'BED_CARE',
    harvestMonths: [], harvestWindow: 'N/A', staggerWave: null, coldStorageWeeks: 0,
    blockCode, locationArea, rowLayout, whereToPlant: locationArea + '. ' + site, mowerDeck: 'Hand access in beds',
    wave: phaseLabel, category: 'LANDSCAPE', zoneId: 'LANDSCAPE_HEADER',
    phMin: ph[0], phMax: ph[1], waterSpec: water,
    weeklyFertilityPlan: weeklyPlan({
      reviews, grade: lean ? '0-0-0 · no routine fertilizer' : '10-10-10 only with confirmed N, P and K need',
      spring: 'Sample this bed separately. Check new growth and account for nearby lawn fertilizer.',
      growth: feed, fill, recovery: 'Clear diseased debris, assess canopy density and hold late-season nitrogen.',
      micros: 'Check iron status on yellow new growth. Verify soil pH before acidifying or adding trace elements.',
      cutoff: '07-15'
    }),
    processSteps: processSteps({
      prep: 'Locate utilities, test pH and check drainage. ' + site,
      plant: 'Set crown at nursery grade. Water in and keep mulch clear of the crown and trunk.',
      train, watch, finish
    }, ph, feed)
  };
}

const guides = {
  YAUPON: evergreen('5 ft centers', 'Place the back row on the property side of the layflat.'),
  GRASS: grass('30 in centers', 'Repeat short clumps between the holly groups, clear of sight lines.'),
  YUCCA: {
    spacing: '4 ft centers',
    ph: [6, 7.5], monthsToEstablish: 18, bloomWindow: 'Late spring–summer',
    site: 'Mark the sunny, free-draining front edge between grass drifts.',
    water: 'Check moisture weekly and allow the surface to dry. Keep water out of crowns.',
    reviews: [], feed: 'Review growth weekly. Skip routine feed unless a soil test indicates need.',
    fill: 'Watch for weak flowering stems and standing water.', train: 'Remove spent stalks and dead basal leaves.',
    watch: 'Inspect crowns for rot.', finish: 'Keep winter debris away from rosettes.'
  },
  CRAPE: {
    spacing: '12 ft centers',
    ph: [5.5, 6.5], monthsToEstablish: 24, bloomWindow: 'Jun–Sep',
    site: 'Mark the outer curve, allowing mature spread away from lines and paving.',
    water: 'Probe weekly and deep-drip dry root balls. Move emitters outward as roots spread.',
    reviews: ['04-15'], feed: 'Review spring granular need once. Check shoot extension weekly.',
    fill: 'Hold N when shoots outgrow flower production.', train: 'Remove suckers and crossing stems. Preserve natural leaders.',
    watch: 'Look for bark scale and sooty mold.', finish: 'Remove damaged wood and mulch the root zone for winter.'
  },
  MUHLY: grass('3 ft centers', 'Place sunny pink muhly clumps along the inner rim with free drainage.'),
  DRIFT: {
    spacing: '2 ft centers',
    ph: [6, 7], monthsToEstablish: 12, bloomWindow: 'Jun–Sep',
    site: 'Alternate low flower drifts between grasses on the sunny approach to the well.',
    water: 'Check new roots twice weekly and drip dry soil. Avoid wet crowns.',
    reviews: [], feed: 'Check stem strength weekly. Hold feed unless a test indicates need.',
    fill: 'Keep moisture even at bud set.', train: 'Deadhead part of each drift for repeat color.',
    watch: 'Look for distorted flower heads and leaf spots.', finish: 'Leave healthy seed heads and remove diseased stems.'
  },
  FRINGE: {
    spacing: '5 ft centers for compact cultivars',
    ph: [5.5, 6.5], monthsToEstablish: 24, bloomWindow: 'Spring',
    site: 'Use a sheltered foundation run with afternoon shade. Verify cultivar hardiness and mature spread.',
    water: 'Check weekly beneath mulch. Drip to even moisture with good drainage.',
    reviews: ['04-15'], feed: 'Assess leaf color after flowering. Feed only on a soil-test recommendation.',
    fill: 'Monitor bud quality after cold weather.', train: 'Thin crowded stems after bloom.',
    watch: 'Inspect yellow foliage for root stress.', finish: 'Refresh mulch clear of stems before winter.'
  },
  ROSES: {
    spacing: '3–4 ft by cultivar',
    ph: [6, 6.5], monthsToEstablish: 12, bloomWindow: 'Apr–Oct',
    site: 'Group in sunny pockets flanking the French doors, outside the walking path.',
    water: 'Morning drip at soil level. Check twice weekly and target 1 in/week including rain.',
    reviews: ['04-01', '05-13', '06-24'], feed: 'Inspect new canes weekly. Review granular rose feed after each flush.',
    fill: 'Check bud quality and avoid high N after midsummer.', train: 'Thin weak canes in spring and remove spent clusters.',
    watch: 'Check for black spot and deformed shoot clusters.', finish: 'Remove infected leaves and mulch after frost.'
  },
  SCREEN: evergreen('4 ft centers', 'Screen the carport side of the propane area only after required access and clearances are confirmed.'),
  HYDRANGEA: {
    spacing: '5 ft centers',
    ph: [5.5, 6.5], monthsToEstablish: 18, bloomWindow: 'Jun–Sep',
    site: 'Place at the cooler house return away from roof runoff and reflected heat.',
    water: 'Check twice weekly. Drip toward 1 in/week with rain. Probe beneath mulch in heat.',
    reviews: ['04-01'], feed: 'Check leaf color. Water in spring granular feed only if indicated.',
    fill: 'Maintain moisture while flower heads expand. Skip extra N.',
    train: 'Remove dead stems after leaf-out and preserve live flower buds.',
    watch: 'Look for leaf spots and spider mites.', finish: 'Cut dry heads and renew mulch after frost.'
  },
  HARDY: {
    spacing: '4 ft centers',
    ph: [6, 7], monthsToEstablish: 12, bloomWindow: 'Jul–Sep',
    site: 'Group on the sunny terrace edge outside pool splash.',
    water: 'Check daily in heat. Drip to maintain even moisture through bloom without standing water.',
    reviews: ['05-01', '06-15'], feed: 'Check emerging stems and review a granular split after emergence.',
    fill: 'Review K status before bud swell.', train: 'Cut old stems after dormancy and mark the late-emerging crowns.',
    watch: 'Inspect for sawfly larvae and Japanese beetles.', finish: 'Remove spent pods and mulch dormant crowns.'
  },
  SAGE: {
    spacing: '3 ft centers',
    ph: [6.5, 7.5], monthsToEstablish: 12, bloomWindow: 'May–Sep',
    site: 'Use sunny, fast-draining pockets above the sandstone wall.',
    water: 'Separate from wet beds. Check weekly and drip only after the top 2 in dry.',
    reviews: [], feed: 'Keep the strip lean. Hold granular and drip fertilizer unless a test identifies a deficiency.',
    fill: 'Watch for floppy growth and avoid pushing foliage.', train: 'Remove spent flowers and thin old stems in spring.',
    watch: 'Check crowns for rot and protect visiting pollinators.', finish: 'Leave live wood and keep winter crowns dry.'
  },
  RIM_GRASS: grass('30 in centers', 'Repeat compact clumps around the terrace return, away from pool equipment.'),
  ACCENT: evergreen('3 ft centers', 'Frame the two ends of the waterfall rim. Leave pump access open.')
};

function grass(spacing, site) {
  return {
    spacing,
    ph: [5.5, 7], monthsToEstablish: 12, bloomWindow: 'Aug–Oct',
    site,
    water: 'Probe weekly in year one. Drip dry clumps deeply and reduce to drought support once rooted.',
    reviews: [], feed: 'Check for lodging weekly. Skip routine granular and drip fertilizer.',
    fill: 'Let seed heads develop without N.', train: 'Cut old stems back in late winter before green shoots emerge.',
    watch: 'Inspect the center for decline and rust.', finish: 'Retain winter seed heads where sight lines permit.'
  };
}

function evergreen(spacing, site) {
  return {
    spacing, ph: [5.5, 6.5], monthsToEstablish: 24, bloomWindow: 'Year-round foliage',
    site,
    water: 'Check at 4 in weekly. Deep-drip dry beds before freeze-up when soil is workable.',
    reviews: ['04-01'], feed: 'Inspect tips weekly and review a single slow-release granular feed after testing.',
    fill: 'Watch shoot density and avoid stimulating late growth.', train: 'Lightly trim new growth and retain green foliage.',
    watch: 'Inspect for mites, scale and bagworms.', finish: 'Remove dead tips and check winter wind exposure.'
  };
}

function bed(blockCode, entries) {
  return entries.map(entry => landscape(blockCode, entry));
}

export const landscapeCatalog = [
  ...bed('27.LS-RD', [
    ['YAUPON', "Dwarf Yaupon Holly 'Nana'", 20, 'Mar – Apr', 'Holly'],
    ['GRASS', 'Standing Ovation Little Bluestem', 18, 'Apr – May', 'Grass'],
    ['YUCCA', 'Red Yucca', 18, 'Apr – May', 'Yucca']
  ]),
  ...bed('27.LS-DRV', [
    ['CONEFLOWER', 'PowWow Wild Berry Purple Coneflower', 14, 'Apr', 'Coneflower', 'DRIFT'],
    ['GOLDSTURM', 'Goldsturm Black-Eyed Susan', 14, 'Apr', 'Black-Eyed Susan', 'DRIFT'],
    ['MUHLY', 'Pink Gulf Muhly Grass', 14, 'Apr – May', 'Grass'],
    ['POCOMOKE', 'Pocomoke Dwarf Crape Myrtle', 8, 'Apr – May', 'Crape Myrtle', 'CRAPE'],
    ['VITEX', 'Shoal Creek Chaste Tree / Vitex', 4, 'Apr – May', 'Vitex', 'CRAPE']
  ]),
  ...bed('27.LS-HSE', [
    ['FRINGE', 'Crimson Fire Burgundy Loropetalum', 14, 'Mar – Apr', 'Loropetalum'],
    ['KNOCK_OUT', 'Double Red Knock Out Rose', 6, 'Mar – Apr', 'Rose', 'ROSES'],
    ['CORAL_DRIFT', 'Coral Drift Groundcover Rose', 6, 'Mar – Apr', 'Rose', 'ROSES'],
    ['SCREEN', 'Nellie R. Stevens Holly', 8, 'Mar – Apr', 'Holly'],
    ['HYDRANGEA', 'Endless Summer Mophead Hydrangea', 6, 'Apr', 'Hydrangea']
  ]),
  ...bed('27.LS-POOL', [
    ['RIM_GRASS', 'Karl Foerster Feather Reed Grass', 10, 'Apr', 'Grass'],
    ['ACCENT', 'Soft Touch Japanese Holly', 8, 'Apr', 'Holly'],
    ['MAY_NIGHT', 'May Night Meadow Salvia', 6, 'Apr', 'Salvia', 'SAGE'],
    ['LITTLE_SPIRE', 'Little Spire Russian Sage', 6, 'Apr – May', 'Russian Sage', 'SAGE'],
    ['HARDY', 'Luna Red Hardy Hibiscus', 10, 'May', 'Hibiscus']
  ])
];
