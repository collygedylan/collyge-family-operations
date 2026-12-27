// Each entry is [item code, cultivar, target, wave, harvest months, optional traits].
export const productionPhases = {
  0: 'Fast Cash Ignition',
  1: '2027 Wave 1',
  3: '2028 SE Orchard & W2',
  4: '2029–2031 Conifers'
};

function conifers(guideId, blockCode, phaseStage, [murray, sapphire, pine]) {
  return {
    guideId, blockCode, phaseStage, plantingMonth: 'Nov', cropGroup: 'Conifer',
    varieties: [
      [guideId + '_MURRAY', 'Murray Leyland Cypress', murray, 'CONIFER', [12]],
      [guideId + '_SAPPHIRE', 'Carolina Sapphire Cypress', sapphire, 'CONIFER', [12]],
      [guideId + '_PINE', 'Virginia Pine', pine, 'CONIFER', [12]]
    ]
  };
}

const fullWave = [400, 240, 160];

export const productionSpecs = [
  {
    guideId: 'CITRUS', blockCode: '27.CIT-GH', cropGroup: 'Citrus', phaseStage: 0, plantingMonth: 'Mar – Apr',
    varieties: [
      ['LEMON', 'Improved Meyer Lemon', 24, 'LATE', [11, 12, 1, 2]],
      ['LIME', 'Bearss Persian Lime', 16, 'EARLY', [8, 9, 10, 11, 12]],
      ['SATSUMA', 'Owari Satsuma Mandarin', 12, 'MID', [10, 11, 12]],
      ['ORANGE', 'Moro Blood Orange', 8, 'LATE', [1, 2, 3]]
    ]
  },
  {
    guideId: 'BLACK', blockCode: '27.BR-BLK', cropGroup: 'Blackberry', phaseStage: 1, plantingMonth: 'Feb – Mar',
    varieties: [
      ['BLACK_SWEET_ARK', 'Sweet-Ark Ponca Blackberry', 90, 'EARLY', [5, 6]],
      ['BLACK_NATCHEZ', 'Natchez Blackberry', 50, 'EARLY', [5, 6]],
      ['BLACK_CADDO', 'Caddo Blackberry', 85, 'MID', [6, 7]],
      ['BLACK_OSAGE', 'Osage Blackberry', 65, 'MID', [6, 7]],
      ['BLACK_OUACHITA', 'Ouachita Blackberry', 90, 'MID', [6, 7]],
      ['BLACK_TRIPLE', 'Triple Crown Blackberry', 50, 'MID', [7, 8]],
      ['BLACK_CHESTER', 'Chester Blackberry', 50, 'LATE', [7, 8]],
      ['BLACK_PRIME_ARK', 'Prime-Ark Freedom Blackberry', 90, 'LATE', [8, 9, 10], { laborMode: 'MOW_DOWN', primocane: true }]
    ]
  },
  {
    guideId: 'BLUE', blockCode: '27.BR-BLU', cropGroup: 'Blueberry', phaseStage: 1, plantingMonth: 'Feb – Mar',
    varieties: [
      ['BLUE_DUKE', 'Duke Blueberry', 55, 'EARLY', [5, 6]],
      ['BLUE_PATRIOT', 'Patriot Blueberry', 35, 'EARLY', [5, 6]],
      ['BLUE_LEGACY', 'Legacy Blueberry', 60, 'MID', [6, 7]],
      ['BLUE_OZARKBLUE', 'Ozarkblue Blueberry', 70, 'MID', [6, 7]],
      ['BLUE_BRIGHTWELL', 'Brightwell Blueberry', 55, 'MID', [6, 7]],
      ['BLUE_PREMIER', 'Premier Blueberry', 45, 'MID', [6, 7]],
      ['BLUE_POWDERBLUE', 'Powderblue Blueberry', 40, 'LATE', [7, 8]],
      ['BLUE_OCHLOCKONEE', 'Ochlockonee Blueberry', 40, 'LATE', [7, 8]]
    ]
  },
  {
    guideId: 'RASP', blockCode: '27.BR-RSP', cropGroup: 'Raspberry', phaseStage: 1, plantingMonth: 'Feb – Mar',
    varieties: [
      ['RASP_JEWEL', 'Jewel Black Raspberry', 55, 'EARLY', [6, 7]],
      ['RASP_PRELUDE', 'Prelude Red Raspberry', 55, 'EARLY', [6, 7]],
      ['RASP_CAROLINE', 'Caroline Red Raspberry', 50, 'MID', [8, 9], { laborMode: 'MOW_DOWN' }],
      ['RASP_HERITAGE', 'Heritage Red Raspberry', 50, 'MID', [8, 9], { laborMode: 'MOW_DOWN' }],
      ['RASP_JOAN', 'Joan J Thornless Raspberry', 50, 'LATE', [9, 10], { laborMode: 'MOW_DOWN' }],
      ['RASP_ANNE', 'Anne Golden Raspberry', 40, 'LATE', [9, 10], { laborMode: 'MOW_DOWN' }]
    ]
  },
  {
    guideId: 'GRAPE', blockCode: '27.BR-GRP', cropGroup: 'Grape', phaseStage: 1, plantingMonth: 'Mar',
    varieties: [
      ['GRAPE_FAITH', 'Faith Seedless Grape', 15, 'EARLY', [7, 8]],
      ['GRAPE_JUPITER', 'Jupiter Seedless Grape', 15, 'EARLY', [7, 8]],
      ['GRAPE_MARS', 'Mars Seedless Grape', 14, 'MID', [8]],
      ['GRAPE_JOY', 'Joy Seedless Grape', 14, 'MID', [8]],
      ['GRAPE_COMPASSION', 'Compassion Seedless Grape', 22, 'MID', [8, 9], { coldStorageWeeks: 4 }],
      ['GRAPE_GRATITUDE', 'Gratitude Seedless Grape', 18, 'MID', [8, 9], { coldStorageWeeks: 4 }],
      ['GRAPE_LANE', 'Lane Black Muscadine', 20, 'LATE', [9, 10], { selfFertile: true }],
      ['GRAPE_CARLOS', 'Carlos Bronze Muscadine', 20, 'LATE', [9, 10], { selfFertile: true }]
    ]
  },
  {
    guideId: 'ELDER', blockCode: '27.BR-ELD', cropGroup: 'Elderberry', phaseStage: 1, plantingMonth: 'Mar',
    varieties: [
      ['ELDER_RANCH', 'Ranch Elderberry', 20, 'EARLY', [7]],
      ['ELDER_BOB', 'Bob Gordon Elderberry', 22, 'MID', [8]],
      ['ELDER_WYLDEWOOD', 'Wyldewood Elderberry', 18, 'LATE', [8, 9]]
    ]
  },
  {
    guideId: 'CHERRY', blockCode: '27.CH-Z2', cropGroup: 'Bush Cherry', phaseStage: 1, plantingMonth: 'Mar',
    varieties: [
      ['CARMINE', 'Carmine Jewel Bush Cherry', 50, 'EARLY', [6]],
      ['JULIET', 'Juliet Bush Cherry', 45, 'MID', [6, 7]],
      ['ROMEO', 'Romeo Bush Cherry', 45, 'MID', [6, 7]],
      ['CRIMSON', 'Crimson Passion Bush Cherry', 40, 'LATE', [7]]
    ]
  },
  {
    guideId: 'FIG', blockCode: '27.BR-FIG', cropGroup: 'Fig', phaseStage: 1, plantingMonth: 'Apr',
    varieties: [
      ['FIG_CELESTE', 'Celeste Fig', 14, 'EARLY', [7, 8]],
      ['FIG_CHICAGO', 'Chicago Hardy Fig', 16, 'MID', [8, 9, 10]],
      ['FIG_OLYMPIAN', 'Olympian Fig', 10, 'LATE', [9, 10]]
    ]
  },
  conifers('CT_NW1', '27.CT-NW1', 1, fullWave),
  {
    guideId: 'APPLE', blockCode: '28.OR-APL', cropGroup: 'Apple', phaseStage: 3, plantingMonth: 'Feb – Mar',
    varieties: [
      ['APPLE_PRISTINE', 'Pristine Apple', 12, 'EARLY', [7, 8]],
      ['APPLE_WILLIAMS', "Williams' Pride Apple", 12, 'EARLY', [7, 8]],
      ['APPLE_GALA', 'Gala Apple', 20, 'MID', [8]],
      ['APPLE_PIXIE', 'Pixie Crunch Apple', 14, 'MID', [8, 9]],
      ['APPLE_LIBERTY', 'Liberty Apple', 24, 'MID', [9], { rustTolerant: true }],
      ['APPLE_FREEDOM', 'Freedom Apple', 18, 'MID', [9]],
      ['APPLE_ARKANSAS', 'Arkansas Black Apple', 24, 'LATE', [10, 11, 12], { coldStorageWeeks: null }],
      ['APPLE_ENTERPRISE', 'Enterprise Apple', 16, 'LATE', [10, 11]]
    ]
  },
  {
    guideId: 'PEACH', blockCode: '28.OR-PCH', cropGroup: 'Peach', phaseStage: 3, plantingMonth: 'Feb – Mar',
    varieties: [
      ['PEACH_SENTINEL', 'Sentinel Peach', 12, 'EARLY', [6]],
      ['PEACH_SURECROP', 'Surecrop Peach', 10, 'EARLY', [6, 7]],
      ['PEACH_REDHAVEN', 'Redhaven Peach', 16, 'MID', [7]],
      ['PEACH_RANGER', 'Ranger Peach', 12, 'MID', [7]],
      ['PEACH_CONTENDER', 'Contender Peach', 14, 'MID', [7]],
      ['PEACH_NECTAR', 'Nectar White Peach', 8, 'MID', [7]],
      ['PEACH_CRESTHAVEN', 'Cresthaven Peach', 10, 'MID', [8]],
      ['PEACH_OUACHITA', 'Ouachita Gold Peach', 12, 'LATE', [8]],
      ['PEACH_AUTUMNGLO', 'Autumnglo Peach', 8, 'LATE', [8]],
      ['PEACH_STARK', 'Stark Encore Peach', 8, 'LATE', [8, 9]]
    ]
  },
  {
    guideId: 'PEAR', blockCode: '28.OR-PER', cropGroup: 'Pear', phaseStage: 3, plantingMonth: 'Feb – Mar',
    varieties: [
      ['PEAR_MOONGLOW', 'Moonglow Pear', 12, 'EARLY', [8]],
      ['PEAR_HARROW', 'Harrow Delight Pear', 8, 'EARLY', [8]],
      ['PEAR_MAXINE', 'Maxine Pear', 14, 'MID', [8, 9]],
      ['PEAR_SHINKO', 'Shinko Asian Pear', 12, 'MID', [8, 9]],
      ['PEAR_MAGNESS', 'Magness Pear', 16, 'LATE', [9, 10]],
      ['PEAR_KIEFFER', 'Kieffer Pear', 8, 'LATE', [10]]
    ]
  },
  {
    guideId: 'MIXED', blockCode: '28.OR-STN', cropGroup: 'Plum', phaseStage: 3, plantingMonth: 'Feb – Mar',
    varieties: [
      ['MIXED_METHLEY', 'Methley Plum', 10, 'EARLY', [6]],
      ['MIXED_OZARK', 'Ozark Premier Plum', 8, 'MID', [7, 8]],
      ['MIXED_STANLEY', 'Stanley European Plum', 9, 'LATE', [8, 9], { selfFertile: true }],
      ['MIXED_REDCHIEF', 'Redchief Nectarine', 4, 'MID', [7, 8], { cropGroup: 'Nectarine' }],
      ['MIXED_SUNGLO', 'Sunglo Nectarine', 4, 'LATE', [8], { cropGroup: 'Nectarine' }]
    ]
  },
  conifers('CT_NW2', '28.CT-NW2', 3, [225, 135, 90]),
  conifers('CT_SE1', '28.CT-SE1', 3, [175, 105, 70]),
  conifers('CT_SE2', '29.CT-SE2', 4, fullWave),
  conifers('CT_SE3', '30.CT-SE3', 4, fullWave),
  conifers('CT_SE4', '31.CT-SE4', 4, fullWave)
];
