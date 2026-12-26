import { processSteps, weeklyPlan } from './agronomy-production-catalog.js';

const beds = {
  '27.LS-RD': ['1,150 LF S 4725 Rd layflat bed', 'Stake the north end. Follow the road southeast in repeated groups, leaving couplings accessible.'],
  '27.LS-DRV': ['Curved gravel drive and well-house rim', 'Begin at the well-house end. Follow the curve toward the house clear of vehicle sight lines.'],
  '27.LS-HSE': ['472620 white farmhouse, French doors and carport', 'Begin at the NW foundation corner. Follow the wall toward the carport, keeping door swings and service access clear.'],
  '27.LS-POOL': ['64 × 32 sunken terrace and buff sandstone wall', 'Start at the NW terrace corner. Follow the rim toward the waterfall outside the splash line.']
};

function landscape({ blockCode, ph, site, water, train, watch, finish, feed, reviews, fill, ...plant }) {
  const [locationArea, rowLayout] = beds[blockCode];
  const lean = !reviews.length;
  return {
    ...plant, blockCode, locationArea, rowLayout, whereToPlant: locationArea + '. ' + site, mowerDeck: 'Hand access in beds',
    wave: '2027 Fast Wave 1', category: 'LANDSCAPE', zoneId: 'LANDSCAPE_HEADER',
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

export const landscapeCatalog = [
  evergreen('YAUPON', 'Dwarf Yaupon Holly', '27.LS-RD', 20, '5 ft centers', 'Place the back row on the property side of the layflat.'),
  landscape({
    id: 'GRASS', name: 'Little Bluestem', blockCode: '27.LS-RD', qty: 18, spacing: '30 in centers',
    ph: [5.5, 7], monthsToEstablish: 12, bloomWindow: 'Aug–Oct',
    site: 'Repeat short clumps between the holly groups, clear of sight lines.',
    water: 'Probe weekly in year one. Drip dry clumps deeply and reduce to drought support once rooted.',
    reviews: [], feed: 'Check for lodging weekly. Skip routine granular and drip fertilizer.',
    fill: 'Let seed heads develop without N.', train: 'Cut old stems back in late winter before green shoots emerge.',
    watch: 'Inspect the center for decline and rust.', finish: 'Retain winter seed heads where sight lines permit.'
  }),
  landscape({
    id: 'YUCCA', name: 'Red Yucca', blockCode: '27.LS-RD', qty: 18, spacing: '4 ft centers',
    ph: [6, 7.5], monthsToEstablish: 18, bloomWindow: 'Late spring–summer',
    site: 'Mark the sunny, free-draining front edge between grass drifts.',
    water: 'Check moisture weekly and allow the surface to dry. Keep water out of crowns.',
    reviews: [], feed: 'Review growth weekly. Skip routine feed unless a soil test indicates need.',
    fill: 'Watch for weak flowering stems and standing water.', train: 'Remove spent stalks and dead basal leaves.',
    watch: 'Inspect crowns for rot.', finish: 'Keep winter debris away from rosettes.'
  }),
  landscape({
    id: 'CRAPE', name: 'Dwarf Crape Myrtle / Vitex', blockCode: '27.LS-DRV', qty: 12, spacing: '12 ft centers',
    ph: [5.5, 6.5], monthsToEstablish: 24, bloomWindow: 'Jun–Sep',
    site: 'Mark the outer curve, allowing mature spread away from lines and paving.',
    water: 'Probe weekly and deep-drip dry root balls. Move emitters outward as roots spread.',
    reviews: ['04-15'], feed: 'Review spring granular need once. Check shoot extension weekly.',
    fill: 'Hold N when shoots outgrow flower production.', train: 'Remove suckers and crossing stems. Preserve natural leaders.',
    watch: 'Look for bark scale and sooty mold.', finish: 'Remove damaged wood and mulch the root zone for winter.'
  }),
  landscape({
    id: 'MUHLY', name: 'Gulf Muhly (Muhlenbergia capillaris)', blockCode: '27.LS-DRV', qty: 14, spacing: '3 ft centers',
    ph: [5.5, 7], monthsToEstablish: 12, bloomWindow: 'Aug–Oct',
    site: 'Place sunny pink muhly clumps along the inner rim with free drainage.',
    water: 'Probe weekly in year one. Drip dry clumps deeply and reduce to drought support once rooted.',
    reviews: [], feed: 'Check for lodging weekly. Skip routine granular and drip fertilizer.',
    fill: 'Let seed heads develop without N.', train: 'Cut old stems back in late winter before green shoots emerge.',
    watch: 'Inspect the center for decline and rust.', finish: 'Retain winter seed heads where sight lines permit.'
  }),
  landscape({
    id: 'DRIFT', name: 'Coneflower & Black-Eyed Susan', blockCode: '27.LS-DRV', qty: 28, spacing: '2 ft centers',
    ph: [6, 7], monthsToEstablish: 12, bloomWindow: 'Jun–Sep',
    site: 'Alternate low flower drifts between grasses on the sunny approach to the well.',
    water: 'Check new roots twice weekly and drip dry soil. Avoid wet crowns.',
    reviews: [], feed: 'Check stem strength weekly. Hold feed unless a test indicates need.',
    fill: 'Keep moisture even at bud set.', train: 'Deadhead part of each drift for repeat color.',
    watch: 'Look for distorted flower heads and leaf spots.', finish: 'Leave healthy seed heads and remove diseased stems.'
  }),
  landscape({
    id: 'FRINGE', name: 'Burgundy Loropetalum', blockCode: '27.LS-HSE', qty: 14, spacing: '5 ft centers for compact cultivars',
    ph: [5.5, 6.5], monthsToEstablish: 24, bloomWindow: 'Spring',
    site: 'Use a sheltered foundation run with afternoon shade. Verify cultivar hardiness and mature spread.',
    water: 'Check weekly beneath mulch. Drip to even moisture with good drainage.',
    reviews: ['04-15'], feed: 'Assess leaf color after flowering. Feed only on a soil-test recommendation.',
    fill: 'Monitor bud quality after cold weather.', train: 'Thin crowded stems after bloom.',
    watch: 'Inspect yellow foliage for root stress.', finish: 'Refresh mulch clear of stems before winter.'
  }),
  landscape({
    id: 'ROSES', name: 'Knock Out & Drift roses', blockCode: '27.LS-HSE', qty: 12, spacing: '3–4 ft by cultivar',
    ph: [6, 6.5], monthsToEstablish: 12, bloomWindow: 'Apr–Oct',
    site: 'Group in sunny pockets flanking the French doors, outside the walking path.',
    water: 'Morning drip at soil level. Check twice weekly and target 1 in/week including rain.',
    reviews: ['04-01', '05-13', '06-24'], feed: 'Inspect new canes weekly. Review granular rose feed after each flush.',
    fill: 'Check bud quality and avoid high N after midsummer.', train: 'Thin weak canes in spring and remove spent clusters.',
    watch: 'Check for black spot and deformed shoot clusters.', finish: 'Remove infected leaves and mulch after frost.'
  }),
  evergreen('SCREEN', 'Evergreen Screen Hollies', '27.LS-HSE', 8, '4 ft centers', 'Screen the carport side of the propane area only after required access and clearances are confirmed.'),
  landscape({
    id: 'HYDRANGEA', name: 'Panicle hydrangeas', blockCode: '27.LS-HSE', qty: 6, spacing: '5 ft centers',
    ph: [5.5, 6.5], monthsToEstablish: 18, bloomWindow: 'Jun–Sep',
    site: 'Place at the cooler house return away from roof runoff and reflected heat.',
    water: 'Check twice weekly. Drip toward 1 in/week with rain. Probe beneath mulch in heat.',
    reviews: ['04-01'], feed: 'Check leaf color. Water in spring granular feed only if indicated.',
    fill: 'Maintain moisture while flower heads expand. Skip extra N.',
    train: 'Thin crossing stems in late winter before new wood forms.',
    watch: 'Look for leaf spots and spider mites.', finish: 'Cut dry heads and renew mulch after frost.'
  }),
  landscape({
    id: 'HARDY', name: 'Hardy hibiscus', blockCode: '27.LS-POOL', qty: 10, spacing: '4 ft centers',
    ph: [6, 7], monthsToEstablish: 12, bloomWindow: 'Jul–Sep',
    site: 'Group on the sunny terrace edge outside pool splash.',
    water: 'Check daily in heat. Drip to maintain even moisture through bloom without standing water.',
    reviews: ['05-01', '06-15'], feed: 'Check emerging stems and review a granular split after emergence.',
    fill: 'Review K status before bud swell.', train: 'Cut old stems after dormancy and mark the late-emerging crowns.',
    watch: 'Inspect for sawfly larvae and Japanese beetles.', finish: 'Remove spent pods and mulch dormant crowns.'
  }),
  landscape({
    id: 'SAGE', name: 'Salvia / Russian Sage', blockCode: '27.LS-POOL', qty: 12, spacing: '3 ft centers',
    ph: [6.5, 7.5], monthsToEstablish: 12, bloomWindow: 'May–Sep',
    site: 'Use sunny, fast-draining pockets above the sandstone wall.',
    water: 'Separate from wet beds. Check weekly and drip only after the top 2 in dry.',
    reviews: [], feed: 'Keep the strip lean. Hold granular and drip fertilizer unless a test identifies a deficiency.',
    fill: 'Watch for floppy growth and avoid pushing foliage.', train: 'Deadhead salvia and thin old stems in spring.',
    watch: 'Check crowns for rot and protect visiting pollinators.', finish: 'Leave live wood and keep winter crowns dry.'
  }),
  landscape({
    id: 'RIM_GRASS', name: 'Ornamental Grasses', blockCode: '27.LS-POOL', qty: 10, spacing: '30 in centers',
    ph: [5.5, 7], monthsToEstablish: 12, bloomWindow: 'Aug–Oct',
    site: 'Repeat compact clumps around the terrace return, away from pool equipment.',
    water: 'Probe weekly in year one. Drip dry clumps deeply and reduce to drought support once rooted.',
    reviews: [], feed: 'Check for lodging weekly. Skip routine granular and drip fertilizer.',
    fill: 'Let seed heads develop without N.', train: 'Cut old stems back in late winter before green shoots emerge.',
    watch: 'Inspect the center for decline and rust.', finish: 'Retain winter seed heads where sight lines permit.'
  }),
  evergreen('ACCENT', 'Waterfall Evergreen Accents', '27.LS-POOL', 8, '3 ft centers', 'Frame the two ends of the waterfall rim. Leave pump access open.')
];

function evergreen(id, name, blockCode, qty, spacing, site) {
  return landscape({
    id, name, blockCode, qty, spacing, ph: [5.5, 6.5], monthsToEstablish: 24, bloomWindow: 'Year-round foliage',
    site,
    water: 'Check at 4 in weekly. Deep-drip dry beds before freeze-up when soil is workable.',
    reviews: ['04-01'], feed: 'Inspect tips weekly and review a single slow-release granular feed after testing.',
    fill: 'Watch shoot density and avoid stimulating late growth.', train: 'Lightly trim new growth and retain green foliage.',
    watch: 'Inspect for mites, scale and bagworms.', finish: 'Remove dead tips and check winter wind exposure.'
  });
}
