function holiday(phaseStage, rows) {
  return rows.map(([id, name, qtyNeeded, unit, specNote]) => Object.freeze({
    id, system: 'HOLIDAYS', phaseStage, name, qtyNeeded, unit, specNote, estUnitCost: null
  }));
}

export const holidayDecor = Object.freeze([
  ...holiday('Christmas', [
    ['c9', '12V solar C9 bulbs', 2150, 'bulbs', '1,015 road fence on both sides of gate · 575 drive · 480 roofs · 80 spares'],
    ['rail-clips', 'Fence rail clips', 1100, 'clips', 'For 2×6 rails'],
    ['roof-clips', 'Magnetic clips', 500, 'clips', 'Metal roofs'],
    ['nylon', 'Nylon light stakes', 600, 'stakes', 'Driveway edges'],
    ['gate-wreath', 'Solar gate wreaths', 2, 'wreaths', '36″ · one per gate leaf'],
    ['peak-wreath', 'Peak wreaths', 3, 'wreaths', '48″ · roof peaks'],
    ['post-wreath', 'Post wreaths with red bows', 49, 'wreaths', '24″ · every fourth post'],
    ['wraps', '12V post wraps', 12, 'wraps', 'Accent posts']
  ]),
  ...holiday('New Year’s', [
    ['banners', 'New Year banners', 2, 'banners', 'Dual gate'],
    ['lanterns', 'Rechargeable lanterns', 6, 'lights', 'Fire pit']
  ]),
  ...holiday('Valentine’s', [
    ['heart-wreath', 'Heart wreaths', 2, 'wreaths', '28″ · gate pair'],
    ['hearts', 'Cedar heart stakes', 14, 'stakes', 'Wood Shop · driveway']
  ]),
  ...holiday('St. Patrick’s', [
    ['shamrocks', 'Shamrock wreaths', 2, 'wreaths', 'Dual gate'],
    ['canvas', 'Canvas flags', 8, 'flags', 'Driveway and gate'],
    ['green-flood', 'Green floods', 4, 'lights', '12V · oaks']
  ]),
  ...holiday('Easter / Spring Stand', [
    ['spring', 'Spring wreaths', 2, 'wreaths', 'Gate pair'],
    ['bunnies', 'Painted eggs and bunnies', 24, 'pieces', 'Wood Shop · 30″'],
    ['barrels', 'Cedar barrel planters', 6, 'planters', 'Wood Shop · spring stand']
  ]),
  ...holiday('Patriotic · Memorial Day / July 4th / Labor Day', [
    ['brackets', 'Cast-aluminum flag brackets', 52, 'brackets', '45° post mounts'],
    ['us-flags', 'US flags with spinning poles', 50, 'sets', '3′ × 5′'],
    ['ok-flags', 'Oklahoma flags with spinning poles', 2, 'sets', 'Gate pair'],
    ['fans', 'Pleated bunting fans', 16, 'fans', '3′ × 6′']
  ]),
  ...holiday('Halloween', [
    ['jack', 'Post jack-o’-lanterns', 49, 'lights', 'Every fourth post'],
    ['pumpkins-gate', 'Gate pumpkin lanterns', 2, 'lights', 'One per leaf'],
    ['tall', 'Giant skeleton', 1, 'piece', '12 ft'],
    ['skeletons', 'Skeletons', 6, 'pieces', '5 ft'],
    ['fogger', 'Waterfall fogger', 1, 'unit', 'Pool terrace'],
    ['luminaries', 'Stair luminaries', 24, 'lights', 'Lumber staircase'],
    ['purple-flood', 'Purple / orange tree floods', 6, 'lights', '12V · trees']
  ]),
  ...holiday('Fall Harvest / Thanksgiving', [
    ['straw', 'Straw bales', 26, 'bales', 'Harvest displays'],
    ['stalks', 'Cornstalk bundles', 30, 'bundles', 'Fence and drive'],
    ['mums', 'Farm mums', 45, 'plants', 'Harvest displays'],
    ['pumpkins', 'Pumpkins', 60, 'pieces', 'Harvest displays'],
    ['leaners', 'Reversible cedar leaners', 2, 'signs', 'Front porch'],
    ['totes', 'Labeled storage totes', 18, 'totes', '27 gal · Wood Shop']
  ])
]);
