import { processSteps, weeklyPlan } from './agronomy-production-catalog.js';

const bedSpecs = {
  '27.LS-RD': [1350, 5, 2, 'S 4725 Rd', 'Follow the road southeast from the north end. Leave couplings accessible.'],
  '27.LS-DRV': [860, 4.5, 2, 'Curved gravel drive', 'Work from the well toward the house. Keep sight lines clear.'],
  '27.LS-HSE': [260, 6, 2, '472620 foundation and carport', 'Start at the NW corner. Keep doors and propane service access clear.'],
  '27.LS-HUB': [130, 4.5, 2, 'Well hub', 'Leave a clear path for well service.'],
  '27.LS-GH': [200, 5, 2, 'Greenhouse', 'Keep doors, vents and hose connections accessible.'],
  '27.LS-SHOP': [120, 5, 3, 'Wood shop', 'Leave loading and dust collection areas open.'],
  '27.LS-FNC': [410, 4, 3, 'Fence line', 'Keep gates and fence maintenance paths clear.'],
  '27.LS-POOL': [270, 5, 4, 'Pool terrace', 'Follow the rim toward the waterfall outside the splash line.']
};

const bedCare = {
  mulchWoodType: 'Dark Shredded Bark', mulchDepthIn: 3, mulchMode: 'bed', mulchRingDiamFt: 0,
  trunkGapIn: 3, mulchMachineMethod: 'Mulch Blower Truck', polyLateralSize: '17mm PC Inline Drip',
  emitterSpec: 'PC Inline Drip on top of mulch', trellisRequired: false, trellisSpec: ''
};

function landscape(blockCode, [id, name, size, maxGoalQty, inRowSpacingFt, tierPlacement, canPropagate, cropGroup, guide]) {
  const { ph, site, water, train, watch, finish, feed, reviews, fill, ...details } = guides[guide];
  const [bedLengthFt, bedWidthFt, phaseStage, locationArea, layout] = bedSpecs[blockCode];
  const phaseLabel = { 2: '2027 Landscape', 3: 'Shop & Fence Landscape', 4: 'Pool Landscape' }[phaseStage];
  const [wholesaleContSize, wholesaleItemSpec = ''] = size.split(' ');
  const spacing = inRowSpacingFt + ' ft centers';
  const plantingMonth = { GRASS: 'Apr – May', HARDY: 'May', DRIFT: 'Apr', YUCCA: 'Apr – May', TREE: 'Apr – May' }[guide] ?? 'Mar – Apr';
  return {
    ...details, ...bedCare, id, itemCode: id, counterId: id, name, qty: maxGoalQty, maxGoalQty, cultivars: [name],
    wholesaleContSize, wholesaleItemSpec, cropGroup, plantingMonth, canPropagate, tierPlacement,
    bedLengthFt, bedWidthFt, rowWidthFt: bedWidthFt, inRowSpacingFt, mulchStripWidthFt: bedWidthFt, spacing,
    plantingType: 'LANDSCAPE', phaseStage, phaseLabel, laborMode: 'BED_CARE',
    harvestMonths: [], harvestWindow: 'N/A', staggerWave: null, coldStorageWeeks: 0,
    blockCode, locationArea, rowLayout: `${bedLengthFt} LF × ${bedWidthFt} ft · ${tierPlacement} · ${spacing}. ${layout}`,
    whereToPlant: locationArea + '. ' + site, mowerDeck: 'Hand access in beds',
    wave: phaseLabel, category: 'LANDSCAPE', zoneId: 'LANDSCAPE_HEADER',
    phMin: ph[0], phMax: ph[1], waterSpec: bedCare.emitterSpec + '. ' + water,
    weeklyFertilityPlan: weeklyPlan({
      reviews, grade: reviews.length ? '10-10-10 only with confirmed N, P and K need' : '0-0-0 · no routine fertilizer',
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
  YUCCA: {
    ph: [6, 7.5], monthsToEstablish: 18, bloomWindow: 'Late spring–summer',
    site: 'Mark the sunny, free-draining front edge between grass drifts.',
    water: 'Check moisture weekly and allow the surface to dry. Keep water out of crowns.',
    reviews: [], feed: 'Review growth weekly. Skip routine feed unless a soil test indicates need.',
    fill: 'Watch for weak flowering stems and standing water.', train: 'Remove spent stalks and dead basal leaves.',
    watch: 'Inspect crowns for rot.', finish: 'Keep winter debris away from rosettes.'
  },
  TREE: {
    ph: [5.5, 6.5], monthsToEstablish: 24, bloomWindow: 'Spring–summer',
    site: 'Allow for mature spread away from lines and paving.',
    water: 'Probe weekly and deep-drip dry root balls. Move emitters outward as roots spread.',
    reviews: ['04-15'], feed: 'Review spring granular need once. Check shoot extension weekly.',
    fill: 'Hold N when shoots outgrow flower production.', train: 'Remove suckers and crossing stems. Preserve natural leaders.',
    watch: 'Inspect bark and leaves for pests.', finish: 'Remove damaged wood and mulch the root zone for winter.'
  },
  DRIFT: {
    ph: [6, 7], monthsToEstablish: 12, bloomWindow: 'Jun–Sep',
    site: 'Group perennials in drifts with room for mature spread.',
    water: 'Check new roots twice weekly and drip dry soil. Avoid wet crowns.',
    reviews: [], feed: 'Check stem strength weekly. Hold feed unless a test indicates need.',
    fill: 'Keep moisture even at bud set.', train: 'Deadhead part of each drift for repeat color.',
    watch: 'Look for distorted flower heads and leaf spots.', finish: 'Leave healthy seed heads and remove diseased stems.'
  },
  SHRUB: {
    ph: [5.5, 6.5], monthsToEstablish: 24, bloomWindow: 'Spring',
    site: 'Check light requirements and leave space for mature branches.',
    water: 'Check weekly beneath mulch. Drip to even moisture with good drainage.',
    reviews: ['04-15'], feed: 'Assess leaf color after flowering. Feed only on a soil-test recommendation.',
    fill: 'Monitor bud quality after cold weather.', train: 'Thin crowded stems after bloom.',
    watch: 'Inspect yellow foliage for root stress.', finish: 'Refresh mulch clear of stems before winter.'
  },
  ROSES: {
    ph: [6, 6.5], monthsToEstablish: 12, bloomWindow: 'Apr–Oct',
    site: 'Group in sunny pockets outside the walking path.',
    water: 'Morning drip at soil level. Check twice weekly and target 1 in/week including rain.',
    reviews: ['04-01', '05-13', '06-24'], feed: 'Inspect new canes weekly. Review granular rose feed after each flush.',
    fill: 'Check bud quality and avoid high N after midsummer.', train: 'Thin weak canes in spring and remove spent clusters.',
    watch: 'Check for black spot and deformed shoot clusters.', finish: 'Remove infected leaves and mulch after frost.'
  },
  HYDRANGEA: {
    ph: [5.5, 6.5], monthsToEstablish: 18, bloomWindow: 'Jun–Sep',
    site: 'Choose a cooler position away from runoff and reflected heat.',
    water: 'Check twice weekly. Drip toward 1 in/week with rain. Probe beneath mulch in heat.',
    reviews: ['04-01'], feed: 'Check leaf color. Water in spring granular feed only if indicated.',
    fill: 'Maintain moisture while flower heads expand. Skip extra N.',
    train: 'Remove dead stems after leaf-out and preserve live flower buds.',
    watch: 'Look for leaf spots and spider mites.', finish: 'Cut dry heads and renew mulch after frost.'
  },
  HARDY: {
    ph: [6, 7], monthsToEstablish: 12, bloomWindow: 'Jul–Sep',
    site: 'Group on the sunny terrace edge outside pool splash.',
    water: 'Check daily in heat. Drip to maintain even moisture through bloom without standing water.',
    reviews: ['05-01', '06-15'], feed: 'Check emerging stems and review a granular split after emergence.',
    fill: 'Review K status before bud swell.', train: 'Cut old stems after dormancy and mark the late-emerging crowns.',
    watch: 'Inspect for sawfly larvae and Japanese beetles.', finish: 'Remove spent pods and mulch dormant crowns.'
  },
  SAGE: {
    ph: [6.5, 7.5], monthsToEstablish: 12, bloomWindow: 'May–Sep',
    site: 'Use sunny, fast-draining pockets with good airflow.',
    water: 'Separate from wet beds. Check weekly and drip only after the top 2 in dry.',
    reviews: [], feed: 'Keep the strip lean. Hold granular and drip fertilizer unless a test identifies a deficiency.',
    fill: 'Watch for floppy growth and avoid pushing foliage.', train: 'Remove spent flowers and thin old stems in spring.',
    watch: 'Check crowns for rot and protect visiting pollinators.', finish: 'Leave live wood and keep winter crowns dry.'
  },
  SHADE: {
    ph: [5.5, 7], monthsToEstablish: 12, bloomWindow: 'Summer',
    site: 'Choose a shaded position with good drainage.',
    water: 'Check root moisture twice weekly during establishment.',
    reviews: [], feed: 'Review growth weekly. Feed only if a soil test indicates need.',
    fill: 'Maintain even moisture.', train: 'Remove spent flower stems.',
    watch: 'Check leaves for damage.', finish: 'Clear damaged foliage after frost.'
  },
  GRASS: {
    site: 'Repeat sunny clumps clear of sight lines.', ph: [5.5, 7], monthsToEstablish: 12, bloomWindow: 'Aug–Oct',
    water: 'Probe weekly in year one. Drip dry clumps deeply and reduce to drought support once rooted.',
    reviews: [], feed: 'Check for lodging weekly. Skip routine granular and drip fertilizer.',
    fill: 'Let seed heads develop without N.', train: 'Cut old stems back in late winter before green shoots emerge.',
    watch: 'Inspect the center for decline and rust.', finish: 'Retain winter seed heads where sight lines permit.'
  },
  EVERGREEN: {
    site: 'Allow for mature spread and utility clearances.', ph: [5.5, 6.5], monthsToEstablish: 24, bloomWindow: 'Year-round foliage',
    water: 'Check at 4 in weekly. Deep-drip dry beds before freeze-up when soil is workable.',
    reviews: ['04-01'], feed: 'Inspect tips weekly and review a single slow-release granular feed after testing.',
    fill: 'Watch shoot density and avoid stimulating late growth.', train: 'Lightly trim new growth and retain green foliage.',
    watch: 'Inspect for mites, scale and bagworms.', finish: 'Remove dead tips and check winter wind exposure.'
  }
};

function bed(blockCode, entries) {
  return entries.map(entry => landscape(blockCode, entry));
}

// Code, supplier name and pack, goal, spacing, tier, propagation, crop group and care guide.
export const landscapeCatalog = [
  ...bed('27.LS-RD', [
    ['YAUPON', 'Dwarf Yaupon Holly', '#3 12-15"', 110, 4, 'Back', false, 'Holly', 'EVERGREEN'],
    ['SUNSHINE', 'Sunshine Ligustrum', '3DP 12-15"', 65, 4, 'Middle', false, 'Ligustrum', 'SHRUB'],
    ['POCOMOKE', 'Pocomoke Crapemyrtle', '#3 12-15"', 70, 4, 'Middle', true, 'Crapemyrtle', 'TREE'],
    ['NORTHWIND', 'Northwind Switch Grass', '#1', 95, 3, 'Back', true, 'Grass', 'GRASS'],
    ['SHENANDOAH', 'Shenandoah Switch Grass', '#1', 95, 3, 'Middle', true, 'Grass', 'GRASS'],
    ['GRASS', 'Standing Ovation Little Bluestem', '#1', 130, 2.5, 'Middle', true, 'Grass', 'GRASS'],
    ['YUCCA', 'Red Yucca', '#1 8-10"', 95, 3, 'Front', true, 'Yucca', 'YUCCA']
  ]),
  ...bed('27.LS-DRV', [
    ['VITEX', 'Shoal Creek Chaste Tree', '#3 15-18"', 6, 10, 'Back', false, 'Chaste Tree', 'TREE'],
    ['KALEIDOSCOPE', 'Kaleidoscope Abelia', '2DP 8-10"', 58, 3.5, 'Back', false, 'Abelia', 'SHRUB'],
    ['MUHLY', 'Rosy Muhly Grass', '#1', 86, 3, 'Middle', true, 'Grass', 'GRASS'],
    ['HAMELN', 'Hameln Dwarf Fountain Grass', '#1', 92, 2.5, 'Middle', true, 'Grass', 'GRASS'],
    ['MAGNUS', 'Magnus Purple Coneflower', '1GP', 108, 2, 'Middle', true, 'Coneflower', 'DRIFT'],
    ['GOLDSTURM', 'Goldsturm Black-Eyed Susan', '1GP', 108, 2, 'Middle', true, 'Black-Eyed Susan', 'DRIFT'],
    ['WALKERS_LOW', "Walker's Low Catmint", '1GP', 92, 2, 'Front', true, 'Catmint', 'SAGE'],
    ['STELLA', 'Stella de Oro Daylily', '1GP', 110, 1.5, 'Front', true, 'Daylily', 'DRIFT']
  ]),
  ...bed('27.LS-HSE', [
    ['SCREEN', 'Nellie R. Stevens Holly', '#7 42-48"', 6, 6, 'Back', false, 'Holly', 'EVERGREEN'],
    ['LIMELIGHT_PRIME', 'Limelight Prime® Hydrangea', '3DP 15-18"', 8, 5, 'Back', false, 'Hydrangea', 'HYDRANGEA'],
    ['HYDRANGEA', 'Endless Summer® The Original Hydrangea', '3DP 15-18"', 20, 4, 'Back', false, 'Hydrangea', 'HYDRANGEA'],
    ['CHERRY_BLAST', 'Cherry Blast Loropetalum', '#3', 18, 4, 'Middle', false, 'Loropetalum', 'SHRUB'],
    ['KNOCK_OUT', 'Double Knock Out® Rose', '3DP', 14, 3.5, 'Middle', false, 'Rose', 'ROSES'],
    ['GREEN_VELVET', 'Green Velvet Boxwood', '#3 10-12"', 34, 2.5, 'Middle', true, 'Boxwood', 'EVERGREEN'],
    ['CORAL_DRIFT', 'Coral Drift® Rose', '3DP', 20, 2.5, 'Front', false, 'Rose', 'ROSES'],
    ['FIREPOWER', 'Firepower Dwarf Nandina', '#2 8-10"', 22, 2.5, 'Front', true, 'Nandina', 'EVERGREEN'],
    ['BIG_BLUE', 'Big Blue Liriope', '#1', 88, 1.25, 'Front', true, 'Liriope', 'SHADE']
  ]),
  ...bed('27.LS-HUB', [
    ['BURFORD', 'Dwarf Burford Holly', '#3 15-18"', 12, 4, 'Back', false, 'Holly', 'EVERGREEN'],
    ['BLOOMERANG', 'Bloomerang® Dark Purple Lilac', '3DP 12-15"', 8, 4, 'Back', false, 'Lilac', 'SHRUB'],
    ['HENRYS_GARNET', "Henry's Garnet Sweetspire", '#3 15-18"', 14, 3.5, 'Middle', true, 'Sweetspire', 'SHRUB'],
    ['COLOR_GUARD', 'Color Guard Yucca', '#3', 10, 3, 'Middle', true, 'Yucca', 'YUCCA'],
    ['HAPPY_RETURNS', 'Happy Returns Daylily', '1GP', 42, 1.5, 'Front', true, 'Daylily', 'DRIFT']
  ]),
  ...bed('27.LS-GH', [
    ['OKLAHOMA', 'Oklahoma Redbud', "#7 5-6'", 2, 12, 'Back', false, 'Redbud', 'TREE'],
    ['BOBO', 'Bobo® Hydrangea', '3DP 12-15"', 16, 3.5, 'Middle', false, 'Hydrangea', 'HYDRANGEA'],
    ['MISS_MOLLY', 'Miss Molly Butterfly Bush', '3DP 15-18"', 10, 4, 'Back', false, 'Butterfly Bush', 'SHRUB'],
    ['PHENOMENAL', 'Phenomenal™ Lavender', '1GP', 28, 2, 'Front', false, 'Lavender', 'SAGE'],
    ['MOONSHINE', 'Moonshine Yarrow', '1GP', 24, 2, 'Middle', true, 'Yarrow', 'DRIFT'],
    ['ZAGREB', 'Zagreb Coreopsis', '1GP', 30, 1.75, 'Front', true, 'Coreopsis', 'DRIFT'],
    ['JACOB_CLINE', 'Jacob Cline Beebalm', '1GP', 16, 2.5, 'Back', true, 'Beebalm', 'DRIFT']
  ]),
  ...bed('27.LS-SHOP', [
    ['SUMMER_WINE', 'Summer Wine® Ninebark', '3DP 15-18"', 6, 5, 'Back', false, 'Ninebark', 'SHRUB'],
    ['LITTLE_DEVIL', 'Little Devil™ Ninebark', '3DP 12-15"', 10, 3.5, 'Middle', false, 'Ninebark', 'SHRUB'],
    ['WINE_ROSES', 'Wine & Roses® Weigela', '3DP 15-18"', 8, 4, 'Back', false, 'Weigela', 'SHRUB'],
    ['GOLDFLAME', 'Goldflame Spirea', '#2 12-15"', 14, 3, 'Middle', true, 'Spirea', 'SHRUB'],
    ['RUBY_STAR', 'Ruby Star Coneflower', '1GP', 20, 2, 'Front', true, 'Coneflower', 'DRIFT'],
    ['BLUE_RUG', 'Blue Rug Juniper', '#2 12-15"', 14, 3, 'Front', true, 'Juniper', 'EVERGREEN']
  ]),
  ...bed('27.LS-FNC', [
    ['KOREAN_SPICE', 'Korean Spice Viburnum', '#3 12-15"', 20, 5, 'Back', false, 'Viburnum', 'SHRUB'],
    ['LITTLE_LIME', 'Little Lime® Hydrangea', '3DP 12-15"', 28, 4, 'Back', false, 'Hydrangea', 'HYDRANGEA'],
    ['ADAGIO', 'Adagio Maiden Grass', '#2', 32, 3.5, 'Middle', true, 'Grass', 'GRASS'],
    ['WHITE_DRIFT', 'White Drift® Rose', '3DP', 38, 2.5, 'Front', false, 'Rose', 'ROSES'],
    ['HUSKER_RED', 'Husker Red Penstemon', '1GP', 52, 2, 'Middle', true, 'Penstemon', 'DRIFT']
  ]),
  ...bed('27.LS-POOL', [
    ['STEEDS', 'Steeds Japanese Holly', '#3 24-30"', 14, 4, 'Back', false, 'Holly', 'EVERGREEN'],
    ['RIM_GRASS', 'Karl Foerster Feather Reed Grass', '#3', 26, 3, 'Back', true, 'Grass', 'GRASS'],
    ['HARDY', 'Luna™ Red Hardy Hibiscus', '#3', 16, 3.5, 'Middle', false, 'Hibiscus', 'HARDY'],
    ['PUGSTER', 'Pugster Blue® Butterfly Bush', '2DP 10-12"', 20, 3, 'Middle', false, 'Butterfly Bush', 'SHRUB'],
    ['LITTLE_SPIRE', 'Little Spire Russian Sage', '1GP', 28, 2.5, 'Middle', true, 'Russian Sage', 'SAGE'],
    ['MAY_NIGHT', 'May Night Salvia', '1GP', 36, 2, 'Front', true, 'Salvia', 'SAGE'],
    ['AUTUMN_JOY', 'Autumn Joy Sedum', '1GP', 30, 2, 'Front', true, 'Sedum', 'SAGE'],
    ['PATRIOT_HOSTA', 'Patriot Hosta', '#1', 24, 2, 'Front', true, 'Hosta', 'SHADE']
  ])
];
