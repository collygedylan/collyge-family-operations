import { processSteps, weeklyPlan } from './agronomy-production-catalog.js';

const road = '1,150 LF S 4725 Rd layflat flowerbed';
const drive = 'Asphalt driveway curve';
const house = 'Existing house corners';
const pool = '64×32 wood-wall pool hangout';

function landscape({ ph, site, water, train, watch, finish, feed, reviews, fill, ...plant }) {
  const lean = !reviews.length;
  return {
    ...plant, category: 'LANDSCAPE', zoneId: 'LANDSCAPE_HEADER',
    phMin: ph[0], phMax: ph[1], waterSpec: water,
    weeklyFertilityPlan: weeklyPlan({
      reviews, grade: lean ? '0-0-0 · no routine fertilizer' : '10-10-10 only with confirmed N, P and K need',
      spring: 'Sample this bed separately. Check new growth and account for nearby lawn fertilizer.',
      growth: feed, fill, recovery: 'Clear diseased debris, assess canopy density and hold late-season nitrogen.',
      micros: 'Check iron status on yellow new growth. Verify soil pH before acidifying or adding trace elements.',
      cutoff: '07-15', winter: plant.id === 'TROPICAL' ? 'Shelter pots indoors. Monitor moisture and mites.' : undefined
    }),
    processSteps: processSteps({
      prep: 'Locate utilities, test pH and check drainage. ' + site,
      plant: 'Set crown at nursery grade. Water in and keep mulch clear of the crown and trunk.',
      train, watch, finish
    }, ph, feed)
  };
}

export const landscapeCatalog = [
  landscape({
    id: 'HYDRANGEA', name: 'Panicle hydrangeas', locationArea: house, qty: 24, spacing: '5 ft centers',
    ph: [5.5, 6.5], monthsToEstablish: 18, bloomWindow: 'Jun–Sep',
    site: 'Avoid roof runoff and reflected afternoon heat.',
    water: 'Check twice weekly. Drip toward 1 in/week with rain. Probe beneath mulch in heat.',
    reviews: ['04-01'], feed: 'Check leaf color. Water in spring granular feed only if indicated.',
    fill: 'Maintain moisture while flower heads expand. Skip extra N.',
    train: 'Thin crossing stems in late winter before new wood forms.',
    watch: 'Look for leaf spots and spider mites.', finish: 'Cut dry heads and renew mulch after frost.'
  }),
  landscape({
    id: 'ROSES', name: 'Knock Out & Drift roses', locationArea: road, qty: 32, spacing: '3–4 ft by cultivar',
    ph: [6, 6.5], monthsToEstablish: 12, bloomWindow: 'Apr–Oct',
    site: 'Mark sunny drifts clear of layflat couplings.',
    water: 'Morning drip at soil level. Check twice weekly and target 1 in/week including rain.',
    reviews: ['04-01', '05-13', '06-24'], feed: 'Inspect new canes weekly. Review granular rose feed after each flush.',
    fill: 'Check bud quality and avoid high N after midsummer.', train: 'Thin weak canes in spring and remove spent clusters.',
    watch: 'Check for black spot and deformed shoot clusters.', finish: 'Remove infected leaves and mulch after frost.'
  }),
  landscape({
    id: 'POLLINATOR', name: 'Lavender & salvia border', locationArea: road, qty: 40, spacing: '2 ft centers',
    ph: [6.5, 7.5], monthsToEstablish: 12, bloomWindow: 'May–Sep',
    site: 'Use a sunny raised strip with fast drainage.',
    water: 'Separate from wet beds. Check weekly and drip only after the top 2 in dry.',
    reviews: [], feed: 'Keep the strip lean. Hold granular and drip fertilizer unless a test identifies a deficiency.',
    fill: 'Watch for floppy growth and avoid pushing foliage.', train: 'Deadhead salvia and shape lavender above woody stems.',
    watch: 'Check crowns for rot and protect visiting pollinators.', finish: 'Leave live wood and keep winter crowns dry.'
  }),
  landscape({
    id: 'GRASS', name: 'Little bluestem ornamental grasses', locationArea: drive, qty: 24, spacing: '30 in centers',
    ph: [5.5, 7], monthsToEstablish: 12, bloomWindow: 'Aug–Oct',
    site: 'Keep mature clumps outside the sight triangle.',
    water: 'Probe weekly in year one. Drip dry clumps deeply and reduce to drought support once rooted.',
    reviews: [], feed: 'Check for lodging weekly. Skip routine granular and drip fertilizer.',
    fill: 'Let seed heads develop without N.', train: 'Cut old stems back in late winter before green shoots emerge.',
    watch: 'Inspect the center for decline and rust.', finish: 'Retain winter seed heads where sight lines permit.'
  }),
  landscape({
    id: 'CRAPE', name: 'Crape myrtles', locationArea: drive, qty: 10, spacing: '12 ft centers',
    ph: [5.5, 6.5], monthsToEstablish: 24, bloomWindow: 'Jun–Sep',
    site: 'Allow mature spread away from paving and overhead lines.',
    water: 'Probe weekly and deep-drip dry root balls. Move emitters outward as roots spread.',
    reviews: ['04-15'], feed: 'Review spring granular need once. Check shoot extension weekly.',
    fill: 'Hold N when shoots outgrow flower production.', train: 'Remove suckers and crossing stems. Preserve natural leaders.',
    watch: 'Look for bark scale and sooty mold.', finish: 'Remove damaged wood and mulch the root zone for winter.'
  }),
  evergreen('SCREEN', 'Dwarf evergreen screen', house, 20, '4 ft centers'),
  landscape({
    id: 'HARDY', name: 'Hardy hibiscus', locationArea: pool, qty: 16, spacing: '4 ft centers',
    ph: [6, 7], monthsToEstablish: 12, bloomWindow: 'Jul–Sep',
    site: 'Choose a sunny bed outside pool splash.',
    water: 'Check daily in heat. Drip to maintain even moisture through bloom without standing water.',
    reviews: ['05-01', '06-15'], feed: 'Check emerging stems and review a granular split after emergence.',
    fill: 'Review K status before bud swell.', train: 'Cut old stems after dormancy and mark the late-emerging crowns.',
    watch: 'Inspect for sawfly larvae and Japanese beetles.', finish: 'Remove spent pods and mulch dormant crowns.'
  }),
  landscape({
    id: 'TROPICAL', name: 'Tropical hibiscus pots', locationArea: pool, qty: 12, spacing: '3 ft centers',
    ph: [6, 6.5], monthsToEstablish: 4, bloomWindow: 'May–Oct',
    site: 'Use mobile containers with open drainage holes.',
    water: 'Check daily. Drip to drainage when the top inch dries and empty saucers.',
    reviews: ['05-01', '06-01', '07-01'], feed: 'Check media salts and review soluble drip feed at label intervals.',
    fill: 'Check for bud drop and moisture stress before feeding.', train: 'Pinch tips early and remove crowded growth.',
    watch: 'Check leaf undersides for whitefly and mites.', finish: 'Inspect and move indoors before cold nights.'
  }),
  evergreen('ACCENT', 'Compact evergreen accents', pool, 12, '3 ft centers')
];

function evergreen(id, name, locationArea, qty, spacing) {
  return landscape({
    id, name, locationArea, qty, spacing, ph: [5.5, 6.5], monthsToEstablish: 24, bloomWindow: 'Year-round foliage',
    site: 'Allow air circulation and keep roots away from hardscape edges.',
    water: 'Check at 4 in weekly. Deep-drip dry beds before freeze-up when soil is workable.',
    reviews: ['04-01'], feed: 'Inspect tips weekly and review a single slow-release granular feed after testing.',
    fill: 'Watch shoot density and avoid stimulating late growth.', train: 'Lightly trim new growth and retain green foliage.',
    watch: 'Inspect for mites, scale and bagworms.', finish: 'Remove dead tips and check winter wind exposure.'
  });
}
