import { allocationTotal, bedParts, plantingZones } from './planting-zones.js';
import { processSteps, weeklyPlan } from './agronomy-production-catalog.js';

const bedCare = {
  mulchWoodType: 'Dark Shredded Bark', mulchDepthIn: 3, mulchMode: 'bed', mulchRingDiamFt: 0,
  trunkGapIn: 3, mulchMachineMethod: 'Mulch Blower Truck', polyLateralSize: 'Bed lateral',
  emitterSpec: 'Orbit 12-ft shrub risers · 30 PSI', trellisRequired: false, trellisSpec: ''
};

function landscape(id, name, wholesaleContSize, tier, counts, guide) {
  const allocations = bedParts(tier, counts);
  const maxGoalQty = allocationTotal(allocations);
  const tierPlacement = ['Back', 'Middle', 'Front'][tier - 1];
  const cropGroup = guides[guide].family;
  const { ph, site, water, train, watch, finish, feed, reviews, fill, ...details } = guides[guide];
  const bedLengthFt = allocations.reduce((sum, part) => sum + plantingZones[part.zone].length, 0);
  const bedWidthFt = 4.5;
  const locationArea = allocations.map(part => part.zone + ' × ' + part.fullGoal).join(' · ');
  const phaseLabel = '2027 Landscape';
  const spacing = 'Tier ' + tier + ' · ' + tierPlacement;
  const plantingMonth = ['GRASS', 'HARDY'].includes(guide) ? 'Apr – May' : 'Mar – Apr';
  return {
    allocations, blockCode: '27.LS-RD', phaseStage: 2, canPropagate: true, wholesaleItemSpec: '',
    ...details, ...bedCare, id, itemCode: id, counterId: id, name, qty: maxGoalQty, maxGoalQty, cultivars: [name],
    wholesaleContSize, cropGroup, plantingMonth, tierPlacement,
    bedLengthFt, bedWidthFt, rowWidthFt: bedWidthFt, inRowSpacingFt: allocations[0].spacing, mulchStripWidthFt: bedWidthFt, spacing,
    plantingType: 'LANDSCAPE', phaseLabel, laborMode: 'BED_CARE',
    harvestMonths: [], harvestWindow: 'N/A', staggerWave: null, coldStorageWeeks: 0,
    locationArea, rowLayout: spacing + ' · ' + locationArea,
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
  SHRUB: {
    family: 'Shrubs',
    ph: [5.5, 6.5], monthsToEstablish: 24, bloomWindow: 'Spring',
    site: 'Check light requirements and leave space for mature branches.',
    water: 'Check weekly beneath mulch. Drip to even moisture with good drainage.',
    reviews: ['04-15'], feed: 'Assess leaf color after flowering. Feed only on a soil-test recommendation.',
    fill: 'Monitor bud quality after cold weather.', train: 'Thin crowded stems after bloom.',
    watch: 'Inspect yellow foliage for root stress.', finish: 'Refresh mulch clear of stems before winter.'
  },
  ROSES: {
    family: 'Roses',
    ph: [6, 6.5], monthsToEstablish: 12, bloomWindow: 'Apr–Oct',
    site: 'Group in sunny pockets outside the walking path.',
    water: 'Morning drip at soil level. Check twice weekly and target 1 in/week including rain.',
    reviews: ['04-01', '05-13', '06-24'], feed: 'Inspect new canes weekly. Review granular rose feed after each flush.',
    fill: 'Check bud quality and avoid high N after midsummer.', train: 'Thin weak canes in spring and remove spent clusters.',
    watch: 'Check for black spot and deformed shoot clusters.', finish: 'Remove infected leaves and mulch after frost.'
  },
  HYDRANGEA: {
    family: 'Hydrangeas',
    ph: [5.5, 6.5], monthsToEstablish: 18, bloomWindow: 'Jun–Sep',
    site: 'Choose a cooler position away from runoff and reflected heat.',
    water: 'Check twice weekly. Drip toward 1 in/week with rain. Probe beneath mulch in heat.',
    reviews: ['04-01'], feed: 'Check leaf color. Water in spring granular feed only if indicated.',
    fill: 'Maintain moisture while flower heads expand. Skip extra N.',
    train: 'Remove dead stems after leaf-out and preserve live flower buds.',
    watch: 'Look for leaf spots and spider mites.', finish: 'Cut dry heads and renew mulch after frost.'
  },
  HARDY: {
    family: 'Perennials', ph: [6, 7], monthsToEstablish: 12, bloomWindow: 'Spring–fall',
    site: 'Check cultivar light needs and drainage.', water: 'Check crowns and soil moisture weekly.',
    reviews: [], feed: 'Review soil results before feeding.', fill: 'Monitor bloom and moisture.',
    train: 'Thin crowded crowns.', watch: 'Inspect for leaf damage.', finish: 'Remove spent blooms.'
  },
  SAGE: {
    family: 'Herbs',
    ph: [6.5, 7.5], monthsToEstablish: 12, bloomWindow: 'May–Sep',
    site: 'Use sunny, fast-draining pockets with good airflow.',
    water: 'Separate from wet beds. Check weekly and drip only after the top 2 in dry.',
    reviews: [], feed: 'Keep the strip lean. Hold granular and drip fertilizer unless a test identifies a deficiency.',
    fill: 'Watch for floppy growth and avoid pushing foliage.', train: 'Remove spent flowers and thin old stems in spring.',
    watch: 'Check crowns for rot and protect visiting pollinators.', finish: 'Leave live wood and keep winter crowns dry.'
  },
  GRASS: {
    family: 'Grasses',
    site: 'Repeat sunny clumps clear of sight lines.', ph: [5.5, 7], monthsToEstablish: 12, bloomWindow: 'Aug–Oct',
    water: 'Probe weekly in year one. Drip dry clumps deeply and reduce to drought support once rooted.',
    reviews: [], feed: 'Check for lodging weekly. Skip routine granular and drip fertilizer.',
    fill: 'Let seed heads develop without N.', train: 'Cut old stems back in late winter before green shoots emerge.',
    watch: 'Inspect the center for decline and rust.', finish: 'Retain winter seed heads where sight lines permit.'
  },
  EVERGREEN: {
    family: 'Evergreens',
    site: 'Allow for mature spread and utility clearances.', ph: [5.5, 6.5], monthsToEstablish: 24, bloomWindow: 'Year-round foliage',
    water: 'Check at 4 in weekly. Deep-drip dry beds before freeze-up when soil is workable.',
    reviews: ['04-01'], feed: 'Inspect tips weekly and review a single slow-release granular feed after testing.',
    fill: 'Watch shoot density and avoid stimulating late growth.', train: 'Lightly trim new growth and retain green foliage.',
    watch: 'Inspect for mites, scale and bagworms.', finish: 'Remove dead tips and check winter wind exposure.'
  }
};

export const landscapeCatalog = [
  landscape('LS_PEGGY_MARTIN_CLIMBING_ROSE', "Peggy Martin Climbing Rose", '#3', 1, [13, 17, 7], 'ROSES'),
  landscape('LS_YELLOW_LADY_BANKS_ROSE', "Yellow Lady Banks Rose", '#3', 1, [13, 17, 7], 'ROSES'),
  landscape('LS_WHITE_LADY_BANKS_CLIMBING_ROSE', "White Lady Banks Climbing Rose", '#3', 1, [12, 17, 7], 'ROSES'),
  landscape('LS_BLAZE_IMPROVED_CLIMBING_ROSE', "Blaze Improved Climbing Rose", '#3', 1, [12, 17, 7], 'ROSES'),
  landscape('LS_DON_JUAN_CLIMBING_ROSE', "Don Juan Climbing Rose", '#5', 1, [12, 16, 7], 'ROSES'),
  landscape('LS_JOSEPHS_COAT', "Joseph's Coat Climbing Rose", '#2', 1, [12, 16, 7], 'ROSES'),
  landscape('LS_HETZ_MIDGET_ARBORVITAE', "Hetz Midget Arborvitae", '#3', 1, [12, 16, 7], 'EVERGREEN'),
  landscape('BURFORD', "Dwarf Burford Holly", '#3', 1, [12, 16, 7], 'EVERGREEN'),
  landscape('LS_MANHATTAN_EUONYMUS', "Manhattan Euonymus", '#3', 1, [12, 16, 6], 'EVERGREEN'),
  landscape('LS_GULF_STREAM_NANDINA', "Gulf Stream Nandina", '#3', 1, [12, 16, 6], 'SHRUB'),
  landscape('FIREPOWER', "Firepower Dwarf Nandina", '#3', 1, [12, 16, 6], 'SHRUB'),
  landscape('LS_ALICE_OAKLEAF_HYDRANGEA', "Alice Oakleaf Hydrangea", '#3', 1, [12, 16, 6], 'HYDRANGEA'),
  landscape('LS_EASTERN_SNOWBALL_VIBURNUM', "Eastern Snowball Viburnum", '#3', 1, [12, 16, 6], 'SHRUB'),
  landscape('LS_LYNWOOD_GOLD_FORSYTHIA', "Lynwood Gold Forsythia", '#3', 1, [12, 16, 6], 'SHRUB'),
  landscape('POCOMOKE', "Pocomoke Crapemyrtle", '#3', 1, [12, 16, 6], 'SHRUB'),
  landscape('LS_MISS_KIM_LILAC', "Miss Kim Lilac", '#3', 1, [12, 16, 6], 'SHRUB'),
  landscape('LS_GRANDMA_S_YELLOW_ROSE', "Grandma's Yellow Rose", '#2', 2, [12, 16, 7], 'ROSES'),
  landscape('LS_PURPLE_PAVEMENT_SHRUB_ROSE', "Purple Pavement Shrub Rose", '#3', 2, [12, 16, 6], 'ROSES'),
  landscape('LS_PEACE_HYBRID_TEA_ROSE', "Peace Hybrid Tea Rose", '#2', 2, [12, 16, 6], 'ROSES'),
  landscape('LS_CHRYSLER_IMPERIAL_HYBRID_TEA_ROSE', "Chrysler Imperial Hybrid Tea Rose", '#3', 2, [12, 16, 6], 'ROSES'),
  landscape('LS_JOHN_F_KENNEDY_HYBRID_TEA_ROSE', "John F. Kennedy Hybrid Tea Rose", '#3', 2, [12, 16, 6], 'ROSES'),
  landscape('LS_LOVE_HYBRID_TEA_ROSE', "Love Hybrid Tea Rose", '#3', 2, [12, 15, 6], 'ROSES'),
  landscape('LS_MISS_ALL_AMERICAN_BEAUTY_HYBRID_TEA_ROSE', "Miss All-American Beauty Hybrid Tea Rose", '#2', 2, [12, 15, 6], 'ROSES'),
  landscape('LS_OREGOLD_HYBRID_TEA_ROSE', "Oregold Hybrid Tea Rose", '#2', 2, [11, 15, 6], 'ROSES'),
  landscape('LS_TROPICANA_HYBRID_TEA_ROSE', "Tropicana Hybrid Tea Rose", '#2', 2, [11, 15, 6], 'ROSES'),
  landscape('GREEN_VELVET', "Green Velvet Boxwood", '#3', 2, [11, 15, 6], 'EVERGREEN'),
  landscape('LS_WINTERGREEN_BOXWOOD', "Wintergreen Boxwood", '#3', 2, [11, 15, 6], 'EVERGREEN'),
  landscape('LS_SEA_GREEN_JUNIPER', "Sea Green Juniper", '#3', 2, [11, 15, 6], 'EVERGREEN'),
  landscape('LS_GOLD_MOP_FALSECYPRESS', "Gold Mop Falsecypress", '#3', 2, [11, 15, 6], 'EVERGREEN'),
  landscape('LS_ROSE_CREEK_ABELIA', "Rose Creek Abelia", '#3', 2, [11, 15, 6], 'SHRUB'),
  landscape('LS_ANNABELLE_HYDRANGEA', "Annabelle Hydrangea", '#3', 2, [11, 15, 6], 'HYDRANGEA'),
  landscape('LS_RED_PRINCE_WEIGELA', "Red Prince Weigela", '#3', 2, [11, 15, 6], 'SHRUB'),
  landscape('LS_GOLDMOUND_SPIREA', "Goldmound Spirea", '#3', 2, [11, 15, 6], 'SHRUB'),
  landscape('LS_LITTLE_PRINCESS_SPIREA', "Little Princess Spirea", '#3', 2, [11, 15, 6], 'SHRUB'),
  landscape('LS_BLACK_KNIGHT_BUTTERFLY_BUSH', "Black Knight Butterfly Bush", '#3', 2, [11, 15, 6], 'SHRUB'),
  landscape('RIM_GRASS', "Karl Foerster Feather Reed Grass", '#3', 2, [11, 15, 6], 'GRASS'),
  landscape('SHENANDOAH', "Shenandoah Switch Grass", '#3', 2, [11, 15, 6], 'GRASS'),
  landscape('ADAGIO', "Adagio Maiden Grass", '#3', 2, [11, 15, 6], 'GRASS'),
  landscape('MUHLY', "Rosy Muhly Grass", '#3', 2, [11, 15, 6], 'GRASS'),
  landscape('HAMELN', "Hameln Dwarf Fountain Grass", '#3', 2, [11, 15, 6], 'GRASS'),
  landscape('BIG_BLUE', "Big Blue Liriope", '#1', 3, [19, 26, 11], 'GRASS'),
  landscape('LS_VARIEGATED_LIRIOPE', "Variegated Liriope", '#1', 3, [19, 26, 11], 'GRASS'),
  landscape('LS_ELIJAH_BLUE_FESCUE', "Elijah Blue Fescue", '#1', 3, [19, 26, 10], 'GRASS'),
  landscape('LS_BLUE_STAR_JUNIPER', "Blue Star Juniper", '#3', 3, [19, 26, 10], 'EVERGREEN'),
  landscape('LS_TUSCAN_BLUE_ROSEMARY', "Tuscan Blue Rosemary", '#2', 3, [19, 26, 10], 'SAGE'),
  landscape('LS_HUNTINGTON_CARPET_ROSEMARY', "Huntington Carpet Rosemary", '#2', 3, [19, 26, 10], 'SAGE'),
  landscape('LS_MUNSTEAD_LAVENDER', "Munstead Lavender", '1GP', 3, [19, 26, 10], 'SAGE'),
  landscape('LITTLE_SPIRE', "Russian Sage", '#3', 3, [19, 26, 10], 'SAGE'),
  landscape('MAGNUS', "Magnus Purple Coneflower", '1GP', 3, [19, 25, 10], 'HARDY'),
  landscape('RUBY_STAR', "Ruby Star Coneflower", '1GP', 3, [19, 25, 10], 'HARDY'),
  landscape('MAY_NIGHT', "May Night Salvia", '#2', 3, [19, 25, 10], 'SAGE'),
  landscape('LS_WALKER_S_LOW_CATMINT', "Walker's Low Catmint", '#3', 3, [19, 25, 10], 'SAGE'),
  landscape('GOLDSTURM', "Goldsturm Black-Eyed Susan", '1GP', 3, [19, 25, 10], 'HARDY'),
  landscape('LS_BECKY_SHASTA_DAISY', "Becky Shasta Daisy", '1GP', 3, [19, 25, 10], 'HARDY'),
  landscape('LS_MOONBEAM_COREOPSIS', "Moonbeam Coreopsis", '1GP', 3, [19, 25, 10], 'HARDY'),
  landscape('LS_PAPRIKA_YARROW', "Paprika Yarrow", '1GP', 3, [19, 25, 10], 'HARDY'),
  landscape('AUTUMN_JOY', "Autumn Joy Sedum", '#2', 3, [19, 25, 10], 'HARDY'),
  landscape('LS_DRAGON_S_BLOOD_SEDUM', "Dragon's Blood Sedum", 'QT', 3, [19, 25, 10], 'HARDY'),
  landscape('STELLA', "Stella de Oro Daylily", '1GP', 3, [19, 25, 10], 'HARDY'),
  landscape('HAPPY_RETURNS', "Happy Returns Daylily", '1GP', 3, [19, 25, 10], 'HARDY'),
  landscape('LS_PARDON_ME_DAYLILY', "Pardon Me Daylily", '1GP', 3, [18, 25, 10], 'HARDY'),
  landscape('LS_HOMESTEAD_PURPLE_VERBENA', "Homestead Purple Verbena", '1GP', 3, [18, 25, 10], 'HARDY'),
  landscape('LS_BATH_S_PINK_DIANTHUS', "Bath's Pink Dianthus", '1GP', 3, [18, 25, 10], 'HARDY'),
  landscape('LS_CREEPING_PINK_PHLOX', "Creeping Pink Phlox", '#1', 3, [18, 25, 10], 'HARDY')
];
